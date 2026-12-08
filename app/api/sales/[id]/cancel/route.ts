import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import {
  requireUser,
  isUnsyncedUserError,
  unsyncedUserResponse,
} from "@/lib/auth/require-user";
import { SALE_ROW_SELECT } from "@/lib/sales/select";
import { isCancellableSale, planCancellation } from "@/lib/sales/cancel";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// POST /api/sales/[id]/cancel — { items: [{ saleItemId, quantity }] }
// Cancela piezas de una venta de caja, casi siempre porque se cobró por
// error. Con todas las piezas es cancelar la venta completa.
//
// Decidido con la tienda:
//   - Sólo ventas de caja del mes en curso o el anterior (lib/sales/cancel.ts).
//   - Las piezas vuelven al inventario como si no se hubieran vendido
//     (quantity +, soldCount −, "Vendido" → "Disponible").
//   - El dinero se le regresa al cliente en ese momento; no aparece como
//     devolución en ningún lado: la venta simplemente baja. Cancelada
//     completa, el Historial de Ventas la muestra como "Cancelada" (sin
//     sumarla) y del corte y el inicio desaparece.
//   - Los descuentos bajan en proporción (planCancellation).
//
// La venta se ajusta a lo que de verdad se vendió (SaleItem.quantity,
// discount, Sale.total), así el corte de caja, el corte del proveedor y los
// más vendidos quedan bien sin filtros extra. Lo que se quitó queda en
// SaleCancellation(+Item). Sin piezas, la venta queda con cancelledAt (total
// 0) y conserva su folio.
//
// Si la venta cayó en un corte de caja ya cerrado, ese corte se corrige igual
// que con "Corregir": baja lo cobrado (efectivo o banco) y se recalcula el
// esperado y la diferencia. El corte abierto no se toca: se calcula al vuelo.
export async function POST(req: Request, { params }: Ctx) {
  const { user: sessionUser, response } = await requireUser();
  if (response) return response;

  const { id: rawId } = await params;
  const saleId = parseId(rawId);
  if (saleId === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const items = (body as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json(
      { error: "Elige al menos una pieza para cancelar" },
      { status: 400 }
    );
  }
  const cancel = new Map<number, number>();
  for (const raw of items) {
    const it = raw as { saleItemId?: unknown; quantity?: unknown };
    const saleItemId = Number(it.saleItemId);
    const quantity = Number(it.quantity);
    if (
      !Number.isInteger(saleItemId) ||
      saleItemId <= 0 ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      cancel.has(saleItemId)
    ) {
      return NextResponse.json(
        { error: "Pieza inválida en la cancelación" },
        { status: 400 }
      );
    }
    cancel.set(saleItemId, quantity);
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Candado sobre la venta: dos cancelaciones al mismo tiempo leerían las
      // mismas piezas y ambas regresarían dinero.
      await tx.$queryRaw`SELECT id FROM "Sale" WHERE id = ${saleId} FOR UPDATE`;

      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        select: {
          id: true,
          date: true,
          total: true,
          discount: true,
          paymentMethod: true,
          cancelledAt: true,
          ServiceOrder: { select: { id: true } },
          SaleItem: {
            select: {
              id: true,
              productId: true,
              quantity: true,
              finalPrice: true,
              discount: true,
              Product: { select: { type: true, status: true } },
            },
          },
        },
      });
      if (!sale) {
        return { error: "Venta no encontrada" as const, status: 404 };
      }
      if (sale.cancelledAt) {
        return { error: "Esta venta ya está cancelada" as const, status: 409 };
      }
      if (!isCancellableSale(sale)) {
        return {
          error:
            "Sólo se pueden cancelar ventas de caja del mes en curso o del anterior." as const,
          status: 409,
        };
      }
      for (const [saleItemId, quantity] of cancel) {
        const line = sale.SaleItem.find((l) => l.id === saleItemId);
        if (!line) {
          return { error: "Ese producto no es de esta venta" as const, status: 400 };
        }
        if (quantity > line.quantity) {
          return {
            error: "No se pueden cancelar más piezas de las que se vendieron" as const,
            status: 400,
          };
        }
      }

      const plan = planCancellation(
        sale.SaleItem.map((l) => ({
          id: l.id,
          quantity: l.quantity,
          finalPrice: Number(l.finalPrice),
          discount: Number(l.discount),
        })),
        Number(sale.discount),
        cancel
      );
      const newTotal = new Prisma.Decimal(plan.total.toFixed(2));
      // Lo cobrado menos lo que queda: así cuadra con lo que se guardó
      // aunque una venta vieja tenga algún centavo de redondeo distinto.
      const refund = sale.total.minus(newTotal);
      const emptied = plan.lines.every((l) => l.quantity === 0);

      for (const line of plan.lines) {
        if (line.cancelled === 0) continue;
        const original = sale.SaleItem.find((l) => l.id === line.id)!;
        // Un renglón sin piezas se borra: lo que tenía queda en
        // SaleCancellationItem.
        if (line.quantity === 0) {
          await tx.saleItem.delete({ where: { id: line.id } });
        } else {
          await tx.saleItem.update({
            where: { id: line.id },
            data: {
              quantity: line.quantity,
              discount: new Prisma.Decimal(line.discount.toFixed(2)),
            },
          });
        }

        // Las piezas regresan al inventario. Los servicios no llevan stock;
        // sólo deja de contar la venta. Un producto retirado sigue retirado.
        if (original.Product.type === "SERVICE") {
          await tx.product.update({
            where: { id: original.productId },
            data: { soldCount: { decrement: line.cancelled } },
          });
        } else {
          await tx.product.update({
            where: { id: original.productId },
            data: {
              quantity: { increment: line.cancelled },
              soldCount: { decrement: line.cancelled },
              ...(original.Product.status === "Vendido" ? { status: "Disponible" } : {}),
            },
          });
        }
      }

      await tx.saleCancellation.create({
        data: {
          saleId,
          amount: refund,
          cancelledBy: sessionUser.id,
          Items: {
            create: plan.lines
              .filter((l) => l.cancelled > 0)
              .map((l) => {
                const original = sale.SaleItem.find((s) => s.id === l.id)!;
                return {
                  productId: original.productId,
                  quantity: l.cancelled,
                  finalPrice: original.finalPrice,
                  discount: new Prisma.Decimal(l.removedDiscount.toFixed(2)),
                };
              }),
          },
        },
      });

      const updated = await tx.sale.update({
        where: { id: saleId },
        data: {
          total: newTotal,
          discount: new Prisma.Decimal(plan.saleDiscount.toFixed(2)),
          ...(emptied ? { cancelledAt: new Date() } : {}),
        },
        select: SALE_ROW_SELECT,
      });

      // Corte ya cerrado que cubre la venta: se corrige como con "Corregir".
      const closing = await tx.cashClosing.findFirst({
        where: { periodStart: { lte: sale.date }, periodEnd: { gt: sale.date } },
      });
      if (closing) {
        if (sale.paymentMethod === "Efectivo") {
          const cashSales = closing.cashSales.minus(refund);
          const expectedCash = closing.openingCash
            .plus(cashSales)
            .minus(closing.cashExpenses);
          await tx.cashClosing.update({
            where: { id: closing.id },
            data: {
              cashSales,
              expectedCash,
              difference: closing.countedCash.minus(expectedCash),
            },
          });
        } else {
          await tx.cashClosing.update({
            where: { id: closing.id },
            data: { bankTotal: closing.bankTotal.minus(refund) },
          });
        }
      }

      return {
        error: null,
        sale: updated,
        refund: refund.toFixed(2),
        pieces: plan.pieces,
      };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      sale: result.sale,
      refund: result.refund,
      pieces: result.pieces,
    });
  } catch (err) {
    if (isUnsyncedUserError(err)) return unsyncedUserResponse();
    console.error("POST cancelar venta falló", err);
    return NextResponse.json(
      { error: "No se pudo cancelar la venta" },
      { status: 500 }
    );
  }
}
