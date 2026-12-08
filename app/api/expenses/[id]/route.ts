import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { EXPENSE_SELECT } from "@/lib/expenses-select";
import { parseExpenseBody } from "@/lib/expenses-parse";
import { storeDateString } from "@/lib/store-time";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// "YYYY-MM-DD" → valor para la columna @db.Date (medianoche UTC de ese día).
const toDbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

// GET /api/expenses/[id] — un gasto (para la página de editar).
export async function GET(_req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }
  const expense = await prisma.expense.findUnique({ where: { id }, select: EXPENSE_SELECT });
  if (!expense) {
    return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
  }
  return NextResponse.json(expense);
}

// PATCH /api/expenses/[id] — mismo cuerpo que POST /api/expenses.
// Corrige un gasto sin tocar el inventario: datos de la compra, categoría,
// notas, total y los artículos "sólo gasto" (se reemplazan). Lo que ya entró
// al inventario no se cambia aquí (se manda igual y se ignora): si eso está
// mal, se anula el gasto y se registra de nuevo, así el stock queda con su
// rastro. Reglas de la caja (el corte va por la hora en que se registró):
//   - Un gasto de "Caja del día" sigue siendo de caja y conserva su fecha.
//   - Uno de ahorros o banco no puede pasar a "Caja del día".
//   - Si era de caja y su corte ya se cerró, el corte se corrige con la
//     diferencia del total (como "Corregir").
// Uno anulado ya no se edita (409).
export async function PATCH(req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const parsed = parseExpenseBody(body as Parameters<typeof parseExpenseBody>[0], { editing: true });
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.expense.findUnique({
        where: { id },
        select: { source: true, date: true, total: true, createdAt: true, cancelledAt: true },
      });
      if (!current) return { error: "Gasto no encontrado" as const, status: 404 };
      if (current.cancelledAt) {
        return { error: "Este gasto está anulado; ya no se edita." as const, status: 409 };
      }
      const currentDay = current.date.toISOString().slice(0, 10);
      if (current.source === "Caja") {
        if (parsed.source !== "Caja") {
          return {
            error: "Un gasto pagado con la caja del día no cambia de forma de pago. Anúlalo y regístralo de nuevo." as const,
            status: 409,
          };
        }
        if (parsed.date !== currentDay) {
          return {
            error: "Un gasto pagado con la caja del día conserva su fecha (cuenta en ese corte)." as const,
            status: 409,
          };
        }
      } else if (parsed.source === "Caja") {
        return {
          error: "Un gasto de ahorros o banco no puede pasar a la caja del día." as const,
          status: 409,
        };
      }
      if (parsed.date > storeDateString()) {
        return { error: "No se puede poner una fecha futura" as const, status: 400 };
      }

      // Sólo se reemplazan los artículos "sólo gasto"; los de inventario se
      // quedan como están.
      await tx.expenseItem.deleteMany({ where: { expenseId: id, productId: null } });
      const newItems = parsed.items.filter((i) => i.productId === null);
      if (newItems.length > 0) {
        await tx.expenseItem.createMany({
          data: newItems.map((i) => ({
            expenseId: id,
            description: i.description!,
            quantity: i.quantity,
            packSize: i.packSize,
            unitCost: i.unitCost,
          })),
        });
      }

      const updated = await tx.expense.update({
        where: { id },
        data: {
          date: toDbDate(parsed.date),
          vendor: parsed.vendor,
          invoiceFolio: parsed.invoiceFolio,
          category: parsed.category,
          source: parsed.source,
          total: parsed.total,
          notes: parsed.notes,
        },
        select: EXPENSE_SELECT,
      });

      // De caja y con el corte ya cerrado: el corte absorbe la diferencia.
      if (current.source === "Caja" && !parsed.total.equals(current.total)) {
        const closing = await tx.cashClosing.findFirst({
          where: { periodStart: { lte: current.createdAt }, periodEnd: { gt: current.createdAt } },
        });
        if (closing) {
          const cashExpenses = closing.cashExpenses.minus(current.total).plus(parsed.total);
          const expectedCash = closing.openingCash.plus(closing.cashSales).minus(cashExpenses);
          await tx.cashClosing.update({
            where: { id: closing.id },
            data: { cashExpenses, expectedCash, difference: closing.countedCash.minus(expectedCash) },
          });
        }
      }

      return { error: null, expense: updated };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.expense);
  } catch (err) {
    console.error("PATCH gasto falló", err);
    return NextResponse.json({ error: "No se pudo guardar el gasto" }, { status: 500 });
  }
}
