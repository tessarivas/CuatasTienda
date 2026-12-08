import { type ExpenseCategory, type ExpenseSource } from "@/lib/expenses";

// Un gasto como lo devuelve /api/expenses (Decimal llega como string).
export type ApiExpense = {
  id: number;
  date: string; // medianoche UTC del día de la tienda
  vendor: string | null;
  invoiceFolio: string | null;
  category: ExpenseCategory;
  source: ExpenseSource;
  total: string;
  notes: string | null;
  receiptUrl: string | null;
  createdAt: string;
  cancelledAt: string | null;
  User: { name: string } | null;
  ExpenseItem: {
    id: number;
    description: string;
    quantity: number;
    packSize: number; // piezas por paquete (1 = piezas sueltas)
    unitCost: string | null; // costo por pieza o por paquete
    productId: number | null;
    Product: { title: string; code: string | null } | null;
  }[];
};

// "2026-12-08T00:00:00.000Z" (columna @db.Date) → "08 dic 2026". Se lee en
// UTC: es el día guardado, no un instante.
export const formatExpenseDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

// Cantidad de un renglón en palabras: "24x", "2 paquetes de 12".
export const itemQuantityLabel = (i: { quantity: number; packSize: number }) =>
  i.packSize > 1
    ? `${i.quantity} ${i.quantity === 1 ? "paquete" : "paquetes"} de ${i.packSize}`
    : i.quantity > 1
      ? `${i.quantity}x`
      : "";

// Lo que se compró, en una línea: "24x Coca 600 ml, 1 paquete de 12 Soda".
export const expenseSummary = (e: Pick<ApiExpense, "ExpenseItem" | "notes">) =>
  e.ExpenseItem.length > 0
    ? e.ExpenseItem.map((i) => [itemQuantityLabel(i), i.description].filter(Boolean).join(" ")).join(", ")
    : (e.notes ?? "");

// Piezas que este gasto subió al inventario (paquetes × piezas por paquete).
export const inventoryPieces = (e: Pick<ApiExpense, "ExpenseItem">) =>
  e.ExpenseItem.reduce((sum, i) => sum + (i.productId ? i.quantity * i.packSize : 0), 0);
