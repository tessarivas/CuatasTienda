// Gastos y compras de la tienda (Expense). Nombres visibles y reglas que
// comparten la pantalla de Gastos, el Corte de Caja y el servidor.

export type ExpenseCategory = "Mercancia" | "Insumos" | "Mobiliario" | "Servicios" | "Otro";
export type ExpenseSource = "Caja" | "Ahorros" | "Banco";

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Mercancia",
  "Insumos",
  "Mobiliario",
  "Servicios",
  "Otro",
];
export const EXPENSE_SOURCES: ExpenseSource[] = ["Caja", "Ahorros", "Banco"];

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  Mercancia: "Mercancía",
  Insumos: "Insumos",
  Mobiliario: "Mobiliario",
  Servicios: "Servicios y renta",
  Otro: "Otro",
};

// Ejemplos que se muestran en cada categoría del formulario.
export const CATEGORY_HINT: Record<ExpenseCategory, string> = {
  Mercancia: "Coca, sabritas, dulces: lo que se vuelve a vender",
  Insumos: "Hojas para copias, tinta, bolsas, papel de baño",
  Mobiliario: "Sillas, anaqueles, impresora, equipo",
  Servicios: "Luz, agua, internet, renta",
  Otro: "Lo que no entre en las demás",
};

// Ayuda ("i") de cada categoría: qué va ahí y si toca el inventario. La
// categoría es sólo para el reporte; las piezas suben únicamente en los
// renglones marcados "Entra al inventario".
export const CATEGORY_HELP: Record<ExpenseCategory, string> = {
  Mercancia:
    "Lo que compran para revender en la tienda. Marca \"Entra al inventario\" en cada artículo y elige el producto: sus piezas se suman solas.",
  Insumos:
    "Lo que se gasta al trabajar: hojas para las copias, tinta, bolsas, papel de baño, limpieza. No se vende, así que no entra al inventario.",
  Mobiliario:
    "Cosas que se quedan en la tienda y duran: sillas, anaqueles, una impresora. No entra al inventario.",
  Servicios:
    "Pagos recurrentes: luz, agua, internet, teléfono, renta. Normalmente sin artículos, sólo el total.",
  Otro: "Cualquier otro gasto (comida, gasolina, un pago a alguien que ayudó). Usa las notas para explicar qué fue.",
};

export const SOURCE_LABEL: Record<ExpenseSource, string> = {
  Caja: "Caja del día",
  Ahorros: "Ahorros",
  Banco: "Tarjeta o transferencia",
};

export const SOURCE_HINT: Record<ExpenseSource, string> = {
  Caja: "Sale del efectivo de la caja: el corte de hoy espera menos.",
  Ahorros: "Dinero guardado aparte: no toca el corte.",
  Banco: "Pagado desde el banco: no toca el efectivo.",
};

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === "string" && (EXPENSE_CATEGORIES as string[]).includes(value);
}

export function isExpenseSource(value: unknown): value is ExpenseSource {
  return typeof value === "string" && (EXPENSE_SOURCES as string[]).includes(value);
}

// "Caja del día" sólo para un gasto de hoy: el corte se arma por ventana de
// tiempo (la hora en que se registra el gasto), así que uno "de caja" con
// fecha pasada caería en el corte de hoy y lo descuadraría.
export function sourceAllowedFor(source: ExpenseSource, date: string, today: string) {
  return source !== "Caja" || date === today;
}
