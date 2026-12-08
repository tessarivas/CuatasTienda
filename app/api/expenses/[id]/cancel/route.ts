import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import {
  requireUser,
  isUnsyncedUserError,
  unsyncedUserResponse,
} from "@/lib/auth/require-user";
import { EXPENSE_SELECT } from "@/lib/expenses-select";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// POST /api/expenses/[id]/cancel
// Anula un gasto registrado por error. No se borra: queda con cancelledAt,
// deja de sumar en Gastos y en el corte, y la pantalla lo muestra tachado.
//   - Si metió piezas al inventario, se sacan con un StockMovement "Retiro"
//     por renglón. Si ya se vendieron o apartaron y no alcanzan, 409: anular
//     dejaría el inventario en negativo o quitaría piezas de un apartado.
//   - Si se pagó con la caja y su corte ya se cerró, el corte se corrige
//     como con "Corregir": el esperado sube lo que se había restado.
export async function POST(_req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const { user: sessionUser, response } = await requireUser();
  if (response) return response;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({
        where: { id },
        select: {
          id: true,
          source: true,
          total: true,
          createdAt: true,
          cancelledAt: true,
          ExpenseItem: {
            select: {
              id: true,
              quantity: true,
              packSize: true,
              productId: true,
              Product: { select: { title: true, quantity: true } },
            },
          },
        },
      });
      if (!expense) return { error: "Gasto no encontrado" as const, status: 404 };
      if (expense.cancelledAt) {
        return { error: "Este gasto ya estaba anulado" as const, status: 409 };
      }

      // Piezas a sacar por producto (varios renglones pueden ser del mismo).
      const toRemove = new Map<number, { title: string; pieces: number }>();
      for (const item of expense.ExpenseItem) {
        if (!item.productId || !item.Product) continue;
        const entry = toRemove.get(item.productId) ?? { title: item.Product.title, pieces: 0 };
        entry.pieces += item.quantity * item.packSize;
        toRemove.set(item.productId, entry);
      }

      for (const [productId, { title, pieces }] of toRemove) {
        const product = await tx.product.findUniqueOrThrow({
          where: { id: productId },
          select: { quantity: true },
        });
        const reserved = await tx.layawayItem.count({
          where: { productId, status: "Activo", Layaway: { status: "Activo" } },
        });
        const free = (product.quantity ?? 0) - reserved;
        if (free < pieces) {
          return {
            error: `Ya se vendieron o apartaron piezas de "${title}" (quedan ${Math.max(0, free)} libres de ${pieces}). Para corregirlo, retira la mercancía a mano desde el producto.`,
            status: 409,
          };
        }
      }

      for (const item of expense.ExpenseItem) {
        if (!item.productId) continue;
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            type: "Retiro",
            quantity: item.quantity * item.packSize,
            reason: "Compra anulada",
            createdBy: sessionUser.id,
            expenseItemId: item.id,
          },
        });
        await tx.product.update({
          where: { id: item.productId },
          data: { quantity: { decrement: item.quantity * item.packSize } },
        });
      }

      if (expense.source === "Caja") {
        const closing = await tx.cashClosing.findFirst({
          where: {
            periodStart: { lte: expense.createdAt },
            periodEnd: { gt: expense.createdAt },
          },
        });
        if (closing) {
          const cashExpenses = closing.cashExpenses.minus(expense.total);
          const expectedCash = closing.openingCash.plus(closing.cashSales).minus(cashExpenses);
          await tx.cashClosing.update({
            where: { id: closing.id },
            data: {
              cashExpenses,
              expectedCash,
              difference: closing.countedCash.minus(expectedCash),
            },
          });
        }
      }

      const updated = await tx.expense.update({
        where: { id },
        data: { cancelledAt: new Date() },
        select: EXPENSE_SELECT,
      });
      return { error: null, expense: updated };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.expense);
  } catch (err) {
    if (isUnsyncedUserError(err)) return unsyncedUserResponse();
    console.error("POST anular gasto falló", err);
    return NextResponse.json({ error: "No se pudo anular el gasto" }, { status: 500 });
  }
}
