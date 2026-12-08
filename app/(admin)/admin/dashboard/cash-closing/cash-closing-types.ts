import { type ExpenseCategory } from "@/lib/expenses";

export type Method = "Efectivo" | "Tarjeta" | "Transferencia";

// Forma de GET /api/cash-closing. Decimal llega como string.
export type DayData = {
  date: string;
  isToday: boolean;
  // Inicio de la ventana de cobros (cierre anterior o inicio del día) y fin
  // (hora del cierre; null en el corte abierto). null/null = día pasado sin
  // corte: sus cobros quedaron en el siguiente corte.
  periodStart: string | null;
  periodEnd: string | null;
  // Cobros hechos después de este cierre: entran al corte siguiente.
  lateCount: number;
  sales: {
    id: number;
    folio: string | null;
    date: string;
    total: string;
    paymentMethod: Method;
    receiptUrl: string | null;
  }[];
  payments: {
    id: number;
    date: string;
    amount: string;
    method: Method;
    // Devolucion = saldo que se le regresó al cliente (resta, sin comprobante).
    kind: "Abono" | "Devolucion";
    receiptUrl: string | null;
    Client: { id: number; name: string };
  }[];
  // Anticipos y pagos de pedidos de servicio (Devolucion = se regresó).
  orderPayments: {
    id: number;
    date: string;
    amount: string;
    method: Method;
    kind: "Abono" | "Devolucion";
    receiptUrl: string | null;
    ServiceOrder: { folio: string; customerName: string };
  }[];
  // Gastos pagados con el efectivo de la caja en esta ventana.
  expenses: {
    id: number;
    date: string;
    vendor: string | null;
    category: ExpenseCategory;
    total: string;
    description: string | null;
  }[];
  // Ventas y pagos de pedidos repartidos por negocio: los "Cuatas …" y el
  // resto del colectivo junto. Suma = lo cobrado en ventas y pedidos.
  byBusiness: { key: string; name: string; total: string; count: number }[];
  summary: { cashSales: string; cashPayments: string; bankTotal: string; cashExpenses: string };
  closing: {
    openingCash: string;
    countedCash: string;
    difference: string;
    notes: string | null;
    closedAt: string;
    updatedAt: string;
    User: { name: string };
  } | null;
};

// Un cobro con tarjeta o transferencia: venta de caja, abono o pedido.
export type BankCharge = {
  key: string;
  kind: "venta" | "abono" | "pedido";
  id: number;
  label: string;
  method: Method;
  amount: number;
  receiptUrl: string | null;
};

// Un renglón de abonos/devoluciones: + lo que entró, − lo que se regresó.
export type LedgerLine = {
  key: string;
  label: string;
  method: Method;
  date: string;
  amount: number;
};

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    hour: "numeric",
    minute: "2-digit",
  });
