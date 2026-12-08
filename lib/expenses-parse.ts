import { Prisma } from "@/generated/prisma/client";
import { storeDateString, storeDayRange } from "@/lib/store-time";
import {
  isExpenseCategory,
  isExpenseSource,
  sourceAllowedFor,
  SOURCE_LABEL,
  type ExpenseCategory,
  type ExpenseSource,
} from "@/lib/expenses";

// Validación manual (como el resto de las rutas) del cuerpo de un gasto, la
// misma para registrarlo (POST /api/expenses) y para editarlo (PATCH
// /api/expenses/[id]). Regresa los datos limpios o el mensaje en español.

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const MAX_MONEY = 100_000_000;
const MAX_PIECES = 1_000_000;
const MAX_ITEMS = 60;

const optionalText = (value: unknown, max: number) => {
  if (value === undefined || value === null) return { ok: true as const, value: null };
  if (typeof value !== "string") return { ok: false as const };
  const trimmed = value.trim();
  if (trimmed.length > max) return { ok: false as const };
  return { ok: true as const, value: trimmed || null };
};

const parseMoney = (value: unknown) => {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !MONEY_PATTERN.test(text.trim())) return null;
  const n = Number(text);
  return n <= MAX_MONEY ? new Prisma.Decimal(n.toFixed(2)) : null;
};

export type ExpenseItemInput = {
  description: string | null;
  quantity: number;
  packSize: number;
  unitCost: Prisma.Decimal | null;
  productId: number | null;
};

export type ExpenseInput = {
  date: string;
  category: ExpenseCategory;
  source: ExpenseSource;
  vendor: string | null;
  invoiceFolio: string | null;
  notes: string | null;
  total: Prisma.Decimal;
  items: ExpenseItemInput[];
};

export function parseExpenseBody(input: {
  date?: unknown;
  vendor?: unknown;
  invoiceFolio?: unknown;
  category?: unknown;
  source?: unknown;
  total?: unknown;
  notes?: unknown;
  items?: unknown;
}, opts: { editing?: boolean } = {}): { error: string } | ExpenseInput {
  const today = storeDateString();
  const date = typeof input.date === "string" ? input.date : "";
  if (!storeDayRange(date)) {
    return { error: "Fecha inválida" };
  }
  if (date > today) {
    return { error: "No se puede registrar un gasto con fecha futura" };
  }
  if (!isExpenseCategory(input.category)) {
    return { error: "Categoría inválida" };
  }
  if (!isExpenseSource(input.source)) {
    return { error: "Indica de dónde salió el dinero" };
  }
  // El corte se arma por la hora en que se registra el gasto: uno "de caja"
  // con fecha pasada caería en el corte de hoy y lo descuadraría.
  // Al editar, la regla de la caja la revisa la ruta (un gasto de caja de
  // otro día sí puede seguir siendo de caja, sólo no cambiar de fecha).
  if (!opts.editing && !sourceAllowedFor(input.source, date, today)) {
    return {
      error: `"${SOURCE_LABEL.Caja}" sólo se puede usar en gastos de hoy. Para otro día elige ahorros o tarjeta/transferencia.`,
    };
  }

  const vendor = optionalText(input.vendor, 150);
  const invoiceFolio = optionalText(input.invoiceFolio, 60);
  const notes = optionalText(input.notes, 1000);
  if (!vendor.ok || !invoiceFolio.ok || !notes.ok) {
    return { error: "Revisa el nombre, el folio o las notas (son muy largos o inválidos)" };
  }

  const total = parseMoney(input.total);
  if (!total || total.lte(0)) {
    return { error: "El total debe ser un monto mayor a cero" };
  }

  const rawItems = input.items === undefined || input.items === null ? [] : input.items;
  if (!Array.isArray(rawItems) || rawItems.length > MAX_ITEMS) {
    return { error: "Artículos inválidos" };
  }
  const items: {
    description: string | null;
    quantity: number;
    packSize: number;
    unitCost: Prisma.Decimal | null;
    productId: number | null;
  }[] = [];
  for (const raw of rawItems) {
    const item = (raw ?? {}) as {
      description?: unknown;
      quantity?: unknown;
      packSize?: unknown;
      unitCost?: unknown;
      productId?: unknown;
    };
    const description = optionalText(item.description, 200);
    if (!description.ok) {
      return { error: "Descripción de artículo inválida" };
    }
    const quantity = Number(item.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_PIECES) {
      return { error: "La cantidad de cada artículo debe ser un número entero mayor a cero" };
    }
    const packSize = Number(item.packSize ?? 1);
    if (!Number.isInteger(packSize) || packSize <= 0 || packSize * quantity > MAX_PIECES) {
      return { error: "Las piezas por paquete deben ser un número entero mayor a cero" };
    }
    let unitCost: Prisma.Decimal | null = null;
    if (item.unitCost !== undefined && item.unitCost !== null && item.unitCost !== "") {
      unitCost = parseMoney(item.unitCost);
      if (!unitCost) {
        return { error: "Costo por pieza inválido" };
      }
    }
    let productId: number | null = null;
    if (item.productId !== undefined && item.productId !== null && item.productId !== "") {
      productId = Number(item.productId);
      if (!Number.isInteger(productId) || productId <= 0) {
        return { error: "Producto inválido" };
      }
    }
    // Un renglón de inventario toma el nombre del producto si no trae otro.
    if (!description.value && productId === null) {
      return { error: "Cada artículo necesita una descripción" };
    }
    items.push({ description: description.value, quantity, packSize, unitCost, productId });
  }


  return {
    date,
    category: input.category as ExpenseCategory,
    source: input.source as ExpenseSource,
    vendor: vendor.value,
    invoiceFolio: invoiceFolio.value,
    notes: notes.value,
    total,
    items,
  };
}
