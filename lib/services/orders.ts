import { Prisma, PaymentMethod, OrderChannel } from "@/generated/prisma/client";
import { nextFolio } from "@/lib/sales/folio";
import { storeDayRange } from "@/lib/store-time";

// Lo que regresan las rutas de pedidos de servicio (/api/service-orders/*):
// el pedido con su proveedor, quién lo registró, sus servicios y, si ya se
// cobró, la venta que se generó.
export const ORDER_SELECT = {
  id: true,
  folio: true,
  customerName: true,
  customerPhone: true,
  status: true,
  createdAt: true,
  deliveredAt: true,
  cancelledAt: true,
  promisedDate: true,
  readyAt: true,
  channel: true,
  Supplier: { select: { id: true, name: true, businessName: true, orderMaterials: true } },
  User: { select: { name: true } },
  Sale: { select: { id: true, folio: true, date: true, paymentMethod: true, total: true } },
  ServiceOrderItem: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      productId: true,
      description: true,
      quantity: true,
      price: true,
      basePrice: true,
      notes: true,
      ServiceOrderItemMaterial: {
        select: {
          kind: true,
          garment: true,
          fabric: true,
          neck: true,
          sleeve: true,
          fit: true,
          material: true,
          size: true,
          color: true,
        },
      },
      Product: { select: { title: true } },
      ServiceOrderItemCharge: {
        orderBy: { id: "asc" },
        select: { id: true, description: true, amount: true },
      },
    },
  },
  ServiceOrderPayment: {
    orderBy: { date: "asc" },
    select: {
      id: true,
      amount: true,
      method: true,
      kind: true,
      date: true,
      User: { select: { name: true } },
    },
  },
} satisfies Prisma.ServiceOrderSelect;

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const MAX_ITEMS = 50;

export type OrderItemInput = {
  productId: number;
  description: string;
  quantity: number;
  // Precio final por pieza (base + ajustes), ya con .toFixed(2).
  price: string;
  basePrice: string | null;
  notes: string | null;
  // Material a pedir (ver lib/services/materials.ts); null = sin material.
  material: MaterialInput | null;
  // Ajustes por pieza: "+60.00" estampado, "-20.00" mayoreo.
  charges: { description: string; amount: string }[];
};

export type MaterialInput = {
  kind: "Prenda" | "Otro";
  garment: string | null;
  fabric: string | null;
  neck: string | null;
  sleeve: string | null;
  fit: string | null;
  material: string | null;
  size: string | null;
  color: string | null;
};

export const VALID_CHANNELS: ReadonlyArray<OrderChannel> = [
  OrderChannel.WhatsApp,
  OrderChannel.Facebook,
  OrderChannel.Instagram,
  OrderChannel.EnTienda,
];

// Lo que se guarda de cada servicio del pedido, con sus ajustes anidados
// (POST y PATCH lo usan igual). `withMaterials` = el negocio tiene encendido
// "Sus pedidos llevan material a pedir" (Supplier.orderMaterials); si no, el
// material no se guarda aunque llegue en el cuerpo.
export const itemCreateData = (items: OrderItemInput[], withMaterials: boolean) =>
  items.map((i) => ({
    productId: i.productId,
    description: i.description,
    quantity: i.quantity,
    price: i.price,
    basePrice: i.basePrice,
    notes: i.notes,
    ServiceOrderItemCharge: { create: i.charges },
    ...(withMaterials && i.material ? { ServiceOrderItemMaterial: { create: i.material } } : {}),
  }));

export type OrderCustomerInput = {
  customerName: string;
  customerPhone: string | null;
  // Para cuándo se prometió (medianoche UTC del día, columna @db.Date).
  promisedDate: Date | null;
  channel: OrderChannel | null;
};

// Validación manual (como el resto de las rutas) de lo que manda el modal
// del pedido. Regresa los datos limpios o el mensaje de error en español.
export function parseOrderBody(body: unknown):
  | { error: string }
  | { customer: OrderCustomerInput; items: OrderItemInput[] } {
  const input = body as {
    customerName?: unknown;
    customerPhone?: unknown;
    promisedDate?: unknown;
    channel?: unknown;
    items?: unknown;
  };

  const customerName = typeof input.customerName === "string" ? input.customerName.trim() : "";
  if (!customerName) return { error: "Escribe el nombre del cliente" };
  if (customerName.length > 120) return { error: "El nombre es demasiado largo" };

  let customerPhone: string | null = null;
  if (input.customerPhone !== undefined && input.customerPhone !== null) {
    if (typeof input.customerPhone !== "string") return { error: "Teléfono inválido" };
    customerPhone = input.customerPhone.trim() || null;
    if (customerPhone && customerPhone.length > 30) return { error: "El teléfono es demasiado largo" };
  }

  // Fecha prometida opcional: "YYYY-MM-DD" (día de la tienda) o vacía.
  let promisedDate: Date | null = null;
  if (input.promisedDate !== undefined && input.promisedDate !== null && input.promisedDate !== "") {
    if (typeof input.promisedDate !== "string" || !storeDayRange(input.promisedDate)) {
      return { error: "Fecha prometida inválida" };
    }
    promisedDate = new Date(`${input.promisedDate}T00:00:00.000Z`);
  }

  let channel: OrderChannel | null = null;
  if (input.channel !== undefined && input.channel !== null && input.channel !== "") {
    if (!(VALID_CHANNELS as readonly unknown[]).includes(input.channel)) {
      return { error: "Elige por dónde llegó el pedido" };
    }
    channel = input.channel as OrderChannel;
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { error: "Agrega al menos un servicio" };
  }
  if (input.items.length > MAX_ITEMS) return { error: "Demasiados servicios en un pedido" };

  const items: OrderItemInput[] = [];
  const optionalText = (value: unknown, max: number) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") return undefined;
    const t = value.trim();
    return t.length > max ? undefined : t || null;
  };
  const SIGNED_MONEY = /^-?\d+(\.\d{1,2})?$/;

  for (const raw of input.items) {
    const item = raw as {
      productId?: unknown;
      description?: unknown;
      quantity?: unknown;
      price?: unknown;
      basePrice?: unknown;
      material?: unknown;
      color?: unknown;
      notes?: unknown;
      charges?: unknown;
    };
    const productId = Number(item.productId);
    if (!Number.isInteger(productId) || productId <= 0) return { error: "Elige el servicio de cada renglón" };
    const description = typeof item.description === "string" ? item.description.trim() : "";
    if (!description) return { error: "Escribe qué se va a hacer en cada servicio" };
    if (description.length > 200) return { error: "La descripción de un servicio es demasiado larga" };
    const quantity = Number(item.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      return { error: "La cantidad debe ser un número entero de 1 en adelante" };
    }
    const notes = optionalText(item.notes, 1000);
    if (notes === undefined) return { error: "Revisa las notas de un servicio" };

    // Material a pedir (opcional): { kind: "Prenda" | "Otro", garment, …, size, color }.
    let material: MaterialInput | null = null;
    if (item.material !== undefined && item.material !== null) {
      const m = item.material as Record<string, unknown>;
      if (m.kind !== "Prenda" && m.kind !== "Otro") return { error: "Revisa el material de un servicio" };
      const fields = {
        garment: optionalText(m.garment, 60),
        fabric: optionalText(m.fabric, 40),
        neck: optionalText(m.neck, 30),
        sleeve: optionalText(m.sleeve, 30),
        fit: optionalText(m.fit, 30),
        material: optionalText(m.material, 150),
        size: optionalText(m.size, 40),
        color: optionalText(m.color, 60),
      };
      if (Object.values(fields).some((v) => v === undefined)) {
        return { error: "Revisa el material de un servicio" };
      }
      const f = fields as Record<keyof typeof fields, string | null>;
      if (m.kind === "Prenda" && !f.garment) return { error: "Elige el tipo de prenda a pedir" };
      if (m.kind === "Otro" && !f.material) return { error: "Escribe el material a pedir" };
      // Sólo se guarda lo que corresponde al tipo de material.
      material =
        m.kind === "Prenda"
          ? { kind: "Prenda", ...f, material: null }
          : { kind: "Otro", garment: null, fabric: null, neck: null, sleeve: null, fit: null, size: null, material: f.material, color: f.color };
    }

    // Ajustes por pieza (cargos o descuentos). Con ellos, el precio final se
    // calcula aquí: base + ajustes. Sin ellos, manda el precio que llegó.
    const rawCharges = item.charges === undefined || item.charges === null ? [] : item.charges;
    if (!Array.isArray(rawCharges) || rawCharges.length > 20) return { error: "Ajustes inválidos" };
    const charges: { description: string; amount: string }[] = [];
    for (const c of rawCharges) {
      const charge = c as { description?: unknown; amount?: unknown };
      const cDesc = typeof charge.description === "string" ? charge.description.trim() : "";
      const cAmount =
        typeof charge.amount === "string" || typeof charge.amount === "number" ? String(charge.amount).trim() : "";
      if (!cDesc || cDesc.length > 120) return { error: "Cada ajuste necesita una descripción" };
      if (!SIGNED_MONEY.test(cAmount) || Number(cAmount) === 0 || Math.abs(Number(cAmount)) >= 100_000_000) {
        return { error: "Revisa el monto de cada ajuste" };
      }
      charges.push({ description: cDesc, amount: Number(cAmount).toFixed(2) });
    }

    const toStr = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
    let price: string;
    let basePrice: string | null = null;
    if (charges.length > 0 || (item.basePrice !== undefined && item.basePrice !== null && item.basePrice !== "")) {
      const baseStr = toStr(item.basePrice);
      if (!MONEY_PATTERN.test(baseStr) || Number(baseStr) >= 100_000_000) {
        return { error: "El precio base debe tener hasta dos decimales" };
      }
      const cents =
        Math.round(Number(baseStr) * 100) + charges.reduce((sum, c) => sum + Math.round(Number(c.amount) * 100), 0);
      if (cents < 0) return { error: "Con los descuentos, el precio de un servicio quedaría en negativo" };
      basePrice = Number(baseStr).toFixed(2);
      price = (cents / 100).toFixed(2);
    } else {
      const priceStr = toStr(item.price);
      if (!MONEY_PATTERN.test(priceStr) || Number(priceStr) >= 100_000_000) {
        return { error: "El precio debe tener hasta dos decimales" };
      }
      price = Number(priceStr).toFixed(2);
    }
    items.push({
      productId,
      description,
      quantity,
      price,
      basePrice,
      notes,
      material,
      charges,
    });
  }

  return { customer: { customerName, customerPhone, promisedDate, channel }, items };
}

// Revisa (dentro de la transacción) que todos los servicios existan, sean
// servicios, no estén retirados y sean del proveedor del pedido: el folio es
// del proveedor, así que un pedido no mezcla proveedores.
export async function checkOrderProducts(
  tx: Prisma.TransactionClient,
  supplierId: number,
  items: OrderItemInput[]
): Promise<string | null> {
  const ids = [...new Set(items.map((i) => i.productId))];
  const products = await tx.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, type: true, status: true, supplierId: true },
  });
  if (products.length !== ids.length) return "Uno de los servicios ya no existe";
  for (const p of products) {
    if (p.type !== "SERVICE") return "Sólo se pueden agregar servicios a un pedido";
    if (p.status === "Retirado") return "Uno de los servicios ya no está disponible";
    if (p.supplierId !== supplierId) return "Todos los servicios del pedido deben ser del mismo negocio";
  }
  return null;
}

export const VALID_METHODS: ReadonlyArray<PaymentMethod> = [
  PaymentMethod.Efectivo,
  PaymentMethod.Tarjeta,
  PaymentMethod.Transferencia,
];

export const isValidMethod = (value: unknown): value is PaymentMethod =>
  (VALID_METHODS as readonly unknown[]).includes(value);

// "123.45" / 123.45 → centavos, o null si no es un monto válido (> 0).
export function parseAmountCents(value: unknown): number | null {
  const str = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  if (!MONEY_PATTERN.test(str)) return null;
  const cents = Math.round(Number(str) * 100);
  return cents > 0 && cents < 10_000_000_000 ? cents : null;
}

// Total del pedido, lo pagado (anticipos/pagos menos devoluciones) y lo que
// resta, en centavos, leído dentro de la transacción.
export async function orderMoney(tx: Prisma.TransactionClient, orderId: number) {
  const order = await tx.serviceOrder.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      saleId: true,
      ServiceOrderItem: { select: { price: true, quantity: true } },
      ServiceOrderPayment: { select: { amount: true, kind: true } },
    },
  });
  if (!order) return null;
  const totalCents = order.ServiceOrderItem.reduce(
    (sum, i) => sum + Math.round(Number(i.price) * 100) * i.quantity,
    0
  );
  const paidCents = order.ServiceOrderPayment.reduce(
    (sum, p) => sum + (p.kind === "Devolucion" ? -1 : 1) * Math.round(Number(p.amount) * 100),
    0
  );
  return {
    status: order.status,
    saleId: order.saleId,
    totalCents,
    paidCents,
    restCents: Math.max(0, totalCents - paidCents),
  };
}

// Registra un anticipo o pago. Si con él el pedido queda pagado completo,
// se crea la venta en ese momento (decidido: el servicio cuenta para el
// corte del proveedor cuando se paga completo). La venta lleva el método de
// este último pago, pero NO se cuenta en el corte de caja: ese dinero ya
// entró con cada pago (ver collect() en api/cash-closing).
export async function addOrderPayment(
  tx: Prisma.TransactionClient,
  input: { orderId: number; amountCents: number; method: PaymentMethod; userId: string }
) {
  await tx.serviceOrderPayment.create({
    data: {
      orderId: input.orderId,
      amount: (input.amountCents / 100).toFixed(2),
      method: input.method,
      receivedBy: input.userId,
    },
  });
  await settleIfPaid(tx, input.orderId, input.userId);
}

// Si el pedido ya quedó pagado completo y todavía no tiene venta, la crea
// con el método del último pago. Se llama después de cada pago y al editar
// (si el total nuevo queda igual a lo ya pagado).
export async function settleIfPaid(tx: Prisma.TransactionClient, orderId: number, userId: string) {
  const money = await orderMoney(tx, orderId);
  if (!money || money.saleId !== null || money.paidCents <= 0 || money.restCents > 0) return;
  const last = await tx.serviceOrderPayment.findFirst({
    where: { orderId, kind: "Abono" },
    orderBy: { date: "desc" },
    select: { method: true },
  });
  await createOrderSale(tx, orderId, userId, last?.method ?? "Efectivo");
}

// Crea la venta del pedido (un SaleItem por servicio, con su descripción y
// precio) y la liga al pedido. Los servicios no llevan existencia.
async function createOrderSale(
  tx: Prisma.TransactionClient,
  orderId: number,
  userId: string,
  method: PaymentMethod
) {
  const items = await tx.serviceOrderItem.findMany({
    where: { orderId },
    select: { productId: true, description: true, quantity: true, price: true },
  });
  const totalCents = items.reduce((sum, i) => sum + Math.round(Number(i.price) * 100) * i.quantity, 0);
  const sale = await tx.sale.create({
    data: {
      folio: await nextFolio(tx),
      total: (totalCents / 100).toFixed(2),
      discount: 0,
      paymentMethod: method,
      userId,
      SaleItem: {
        create: items.map((i) => ({
          productId: i.productId,
          finalPrice: i.price,
          quantity: i.quantity,
          discount: 0,
          description: i.description,
        })),
      },
    },
    select: { id: true },
  });
  for (const i of items) {
    await tx.product.update({
      where: { id: i.productId },
      data: { soldCount: { increment: i.quantity } },
    });
  }
  await tx.serviceOrder.update({ where: { id: orderId }, data: { saleId: sale.id } });
}
