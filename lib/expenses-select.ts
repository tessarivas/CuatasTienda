import { Prisma } from "@/generated/prisma/client";

// Forma de un gasto para la pantalla de Gastos: la devuelven GET/POST
// /api/expenses y la anulación, para que una sola vista sirva para todo.
// Aparte de lib/expenses.ts porque ésta usa los tipos de Prisma (servidor).
export const EXPENSE_SELECT = {
  id: true,
  date: true,
  vendor: true,
  invoiceFolio: true,
  category: true,
  source: true,
  total: true,
  notes: true,
  receiptUrl: true,
  createdAt: true,
  cancelledAt: true,
  User: { select: { name: true } },
  ExpenseItem: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      description: true,
      quantity: true,
      packSize: true,
      unitCost: true,
      productId: true,
      Product: { select: { title: true, code: true } },
    },
  },
} satisfies Prisma.ExpenseSelect;
