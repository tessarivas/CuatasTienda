// Forma de /api/service-orders (Decimal llega como string) y palabras de la
// tienda para los estados.
import { storeDateString } from "@/lib/store-time";
import { materialLine } from "@/lib/services/materials";

export type OrderStatus = "PorEntregar" | "Entregado" | "Cancelado";
export type OrderChannel = "WhatsApp" | "Facebook" | "Instagram" | "EnTienda";

export const CHANNELS: OrderChannel[] = ["WhatsApp", "Facebook", "Instagram", "EnTienda"];
export const CHANNEL_LABEL: Record<OrderChannel, string> = {
  WhatsApp: "WhatsApp",
  Facebook: "Facebook",
  Instagram: "Instagram",
  EnTienda: "En tienda",
};

export type ApiServiceOrder = {
  id: number;
  folio: string;
  customerName: string;
  customerPhone: string | null;
  status: OrderStatus;
  createdAt: string;
  deliveredAt: string | null;
  cancelledAt: string | null;
  // Para cuándo se prometió (medianoche UTC del día) y desde cuándo está listo.
  promisedDate: string | null;
  readyAt: string | null;
  channel: OrderChannel | null;
  Supplier: { id: number; name: string; businessName: string | null; orderMaterials: boolean };
  User: { name: string };
  Sale: {
    id: number;
    folio: string | null;
    date: string;
    paymentMethod: "Efectivo" | "Tarjeta" | "Transferencia" | null;
    total: string;
  } | null;
  ServiceOrderItem: {
    id: number;
    productId: number;
    description: string;
    quantity: number;
    price: string; // por pieza, ya con los ajustes
    basePrice: string | null;
    // Material a pedir (negocios con orderMaterials): ver lib/services/materials.ts.
    ServiceOrderItemMaterial: {
      kind: "Prenda" | "Otro";
      garment: string | null;
      fabric: string | null;
      neck: string | null;
      sleeve: string | null;
      fit: string | null;
      material: string | null;
      size: string | null;
      color: string | null;
    } | null;
    notes: string | null;
    Product: { title: string };
    ServiceOrderItemCharge: { id: number; description: string; amount: string }[];
  }[];
  // Anticipos/pagos (Abono) y devoluciones del pedido.
  ServiceOrderPayment: {
    id: number;
    amount: string;
    method: "Efectivo" | "Tarjeta" | "Transferencia";
    kind: "Abono" | "Devolucion";
    date: string;
    User: { name: string };
  }[];
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PorEntregar: "Por entregar",
  Entregado: "Entregado",
  Cancelado: "Cancelado",
};

// Etiqueta = fondo -light + texto -dark. "Por entregar" en naranja, como
// "Apartado" (algo que espera); cancelado en gris.
export const STATUS_TAG: Record<OrderStatus, string> = {
  PorEntregar: "bg-my-orange-light text-my-orange-dark",
  Entregado: "bg-my-green-light text-my-green-dark",
  Cancelado: "bg-muted text-muted-foreground",
};

export const orderTotal = (order: Pick<ApiServiceOrder, "ServiceOrderItem">) =>
  order.ServiceOrderItem.reduce(
    (sum, i) => sum + Math.round(Number(i.price) * 100) * i.quantity,
    0
  ) / 100;

// Lo pagado (anticipos y pagos menos devoluciones) y lo que resta.
export const orderPaid = (order: Pick<ApiServiceOrder, "ServiceOrderPayment">) =>
  order.ServiceOrderPayment.reduce(
    (sum, p) => sum + (p.kind === "Devolucion" ? -1 : 1) * Math.round(Number(p.amount) * 100),
    0
  ) / 100;

export const orderRest = (order: Pick<ApiServiceOrder, "ServiceOrderItem" | "ServiceOrderPayment">) =>
  Math.max(0, Math.round((orderTotal(order) - orderPaid(order)) * 100) / 100);

export const supplierName = (order: Pick<ApiServiceOrder, "Supplier">) =>
  order.Supplier.businessName || order.Supplier.name;

// Etapa que se ve en pantalla. "Listo para recoger" no es otro estado en la
// base: es un pedido por entregar con readyAt.
export type OrderStage = "EnProceso" | "Listo" | "Entregado" | "Cancelado";

export const orderStage = (o: Pick<ApiServiceOrder, "status" | "readyAt">): OrderStage =>
  o.status === "PorEntregar" ? (o.readyAt ? "Listo" : "EnProceso") : o.status;

export const STAGE_LABEL: Record<OrderStage, string> = {
  EnProceso: "En proceso",
  Listo: "Listo para recoger",
  Entregado: "Entregado",
  Cancelado: "Cancelado",
};

// Etiqueta = fondo -light + texto -dark: en proceso naranja (espera), listo
// azul (ya se puede llevar), entregado verde, cancelado gris.
export const STAGE_TAG: Record<OrderStage, string> = {
  EnProceso: "bg-my-orange-light text-my-orange-dark",
  Listo: "bg-my-blue-light text-my-blue-dark",
  Entregado: "bg-my-green-light text-my-green-dark",
  Cancelado: "bg-muted text-muted-foreground",
};

// "YYYY-MM-DD" de la fecha prometida (se guarda como medianoche UTC).
export const promisedDay = (o: Pick<ApiServiceOrder, "promisedDate">) =>
  o.promisedDate ? o.promisedDate.slice(0, 10) : null;

// "12 dic" (leído en UTC: es el día guardado, no un instante).
export const formatPromised = (ymd: string) =>
  new Date(`${ymd}T00:00:00.000Z`).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

// Atrasado: por entregar y ya pasó el día prometido (hoy todavía no cuenta).
export const isLate = (
  o: Pick<ApiServiceOrder, "status" | "promisedDate">,
  today: string = storeDateString()
) => o.status === "PorEntregar" && !!promisedDay(o) && promisedDay(o)! < today;

// Pagado completo pero sin entregar: ya no se le cobra nada al recoger.
export const isPaidUp = (o: Pick<ApiServiceOrder, "status" | "Sale">) =>
  o.status === "PorEntregar" && !!o.Sale;

// Enlace de WhatsApp con un mensaje ya escrito. Un número de 10 dígitos se
// toma como de México (+52); si no se puede armar, null.
export function whatsappLink(phone: string | null, message: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const full = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

const moneyShort = (n: number) =>
  `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Desglose de un servicio para el ticket, la nota en PDF y el detalle: talla
// y color, precio base y cada ajuste por pieza, y las notas.
export function itemDetailLines(i: ApiServiceOrder["ServiceOrderItem"][number]): string[] {
  const lines: string[] = [];
  const mat = materialLine(i.ServiceOrderItemMaterial);
  if (mat) lines.push(`Material: ${mat}`);
  if (i.ServiceOrderItemCharge.length > 0 && i.basePrice !== null) {
    lines.push(`Precio base ${moneyShort(Number(i.basePrice))} c/u`);
    for (const c of i.ServiceOrderItemCharge) {
      const n = Number(c.amount);
      lines.push(`${n < 0 ? "-" : "+"} ${c.description} ${moneyShort(Math.abs(n))} c/u`);
    }
  }
  if (i.notes) lines.push(i.notes);
  return lines;
}
