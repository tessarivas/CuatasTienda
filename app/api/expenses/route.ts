import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import {
  requireUser,
  isUnsyncedUserError,
  unsyncedUserResponse,
} from "@/lib/auth/require-user";
import { storeDateString, storeDayRange } from "@/lib/store-time";
import { parseExpenseBody } from "@/lib/expenses-parse";
import { EXPENSE_SELECT } from "@/lib/expenses-select";

// "YYYY-MM-DD" → valor para la columna @db.Date (medianoche UTC de ese día).
const toDbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

// GET /api/expenses?from=YYYY-MM-DD&to=YYYY-MM-DD
// Gastos del periodo por su fecha (días de la tienda, ambos inclusive), los
// anulados incluidos (la pantalla los muestra tachados y no los suma). Más
// recientes primero. Sin fechas: los del día de hoy.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const today = storeDateString();
  const from = searchParams.get("from") ?? today;
  const to = searchParams.get("to") ?? from;
  if (!storeDayRange(from) || !storeDayRange(to) || from > to) {
    return NextResponse.json({ error: "Rango de fechas inválido" }, { status: 400 });
  }

  try {
    const expenses = await prisma.expense.findMany({
      where: { date: { gte: toDbDate(from), lte: toDbDate(to) } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: EXPENSE_SELECT,
    });
    return NextResponse.json(expenses);
  } catch (err) {
    console.error("GET gastos falló", err);
    return NextResponse.json({ error: "No se pudieron cargar los gastos" }, { status: 500 });
  }
}

// POST /api/expenses
// {
//   date: "YYYY-MM-DD", vendor?, invoiceFolio?, category, source, total, notes?,
//   items?: [{ description, quantity, packSize?, unitCost?, productId? }]
// }
// Un gasto por factura o ticket. Los renglones con productId son mercancía
// que entra al inventario: en la misma transacción se suman sus piezas al
// producto y se escribe un StockMovement "Alta" ligado al renglón (igual que
// "Agregar unidades", ver /api/products/[id]/stock). Los demás renglones son
// sólo gasto (sillas, hojas, papel). `quantity` es lo que se compró, en
// piezas o en paquetes de `packSize` piezas (un 12 de soda = 1 × 12): al
// inventario entran quantity × packSize. `unitCost` es el costo de cada cosa
// comprada (pieza o paquete). `total` es lo que se pagó (lo que dice la
// factura); los costos son opcionales. createdBy sale de la
// sesión, nunca del body.
export async function POST(req: Request) {
  const { user: sessionUser, response } = await requireUser();
  if (response) return response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const input = body as {
    date?: unknown;
    vendor?: unknown;
    invoiceFolio?: unknown;
    category?: unknown;
    source?: unknown;
    total?: unknown;
    notes?: unknown;
    items?: unknown;
  };

  const parsed = parseExpenseBody(input);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const { date, category, source, vendor, invoiceFolio, notes, total, items } = parsed;

  // Texto del movimiento de inventario: "Compra a Coca-Cola (factura A123)".
  const movementReason = [
    "Compra",
    vendor ? `a ${vendor}` : null,
    invoiceFolio ? `(factura ${invoiceFolio})` : null,
  ]
    .filter(Boolean)
    .join(" ");

  try {
    const result = await prisma.$transaction(async (tx) => {
      const productIds = [...new Set(items.flatMap((i) => (i.productId ? [i.productId] : [])))];
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, title: true, status: true, type: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      for (const id of productIds) {
        const product = byId.get(id);
        if (!product) {
          return { error: "Uno de los productos ya no existe" as const, status: 404 };
        }
        if (product.type === "SERVICE") {
          return {
            error: `"${product.title}" es un servicio: no lleva inventario` as const,
            status: 400,
          };
        }
        if (product.status === "Retirado") {
          return {
            error: `"${product.title}" fue eliminado. Restáuralo antes de subirle piezas.` as const,
            status: 409,
          };
        }
      }

      const expense = await tx.expense.create({
        data: {
          date: toDbDate(date),
          vendor: vendor,
          invoiceFolio: invoiceFolio,
          category,
          source,
          total,
          notes: notes,
          createdBy: sessionUser.id,
        },
      });

      for (const item of items) {
        const product = item.productId ? byId.get(item.productId)! : null;
        const created = await tx.expenseItem.create({
          data: {
            expenseId: expense.id,
            description: item.description ?? product!.title,
            quantity: item.quantity,
            packSize: item.packSize,
            unitCost: item.unitCost,
            productId: item.productId,
          },
        });
        if (!product) continue;
        const pieces = item.quantity * item.packSize;

        await tx.stockMovement.create({
          data: {
            productId: product.id,
            type: "Alta",
            quantity: pieces,
            reason: movementReason,
            createdBy: sessionUser.id,
            expenseItemId: created.id,
          },
        });
        // Delta (no valor absoluto), como en /api/products/[id]/stock. Un
        // "Vendido" que recibe piezas vuelve a estar a la venta.
        const updated = await tx.product.update({
          where: { id: product.id },
          data: { quantity: { increment: pieces } },
          select: { status: true, quantity: true },
        });
        if (updated.status === "Vendido" && (updated.quantity ?? 0) > 0) {
          await tx.product.update({
            where: { id: product.id },
            data: { status: "Disponible" },
          });
        }
      }

      const full = await tx.expense.findUniqueOrThrow({
        where: { id: expense.id },
        select: EXPENSE_SELECT,
      });
      return { error: null, expense: full };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.expense, { status: 201 });
  } catch (err) {
    if (isUnsyncedUserError(err)) return unsyncedUserResponse();
    console.error("POST gasto falló", err);
    return NextResponse.json({ error: "No se pudo registrar el gasto" }, { status: 500 });
  }
}
