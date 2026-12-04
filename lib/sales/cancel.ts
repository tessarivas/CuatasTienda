import { storeDateString, storeDayRange } from "@/lib/store-time";

// Cancelar piezas de una venta de caja (POST /api/sales/[id]/cancel). La
// pantalla y el servidor usan las mismas cuentas, así lo que se ve en el
// diálogo ("Regresar al cliente") es lo que se registra.

// Desde cuándo se puede cancelar: el mes en curso y el anterior (meses de la
// tienda). Lo más viejo se queda como está: ya se le entregó su corte al
// proveedor.
export function cancelWindowStart(now: Date = new Date()): Date {
  const [y, m] = storeDateString(now).split("-").map(Number);
  const prevYear = m === 1 ? y - 1 : y;
  const prevMonth = m === 1 ? 12 : m - 1;
  return storeDayRange(`${prevYear}-${String(prevMonth).padStart(2, "0")}-01`)!.from;
}

// Sólo ventas de caja: las liquidaciones (sin método de pago) se deshacen
// desde el apartado y las de un pedido de servicio, desde el pedido.
export function isCancellableSale(
  sale: {
    paymentMethod: string | null;
    ServiceOrder: unknown;
    date: string | Date;
    cancelledAt?: string | Date | null;
  },
  now: Date = new Date()
): boolean {
  return (
    !sale.cancelledAt &&
    sale.paymentMethod !== null &&
    !sale.ServiceOrder &&
    new Date(sale.date).getTime() >= cancelWindowStart(now).getTime()
  );
}

type PlanLine = { id: number; quantity: number; finalPrice: number; discount: number };

export type CancellationPlan = {
  lines: {
    id: number;
    cancelled: number; // piezas que se quitan
    quantity: number; // piezas que quedan
    discount: number; // descuento del renglón que queda
    removedDiscount: number; // parte del descuento que se va con las piezas
  }[];
  saleDiscount: number; // descuento al total que queda
  total: number; // total nuevo de la venta
  refund: number; // lo que se le regresa al cliente
  pieces: number; // piezas canceladas en total
};

// Las cuentas van en centavos (enteros) para no arrastrar errores de
// redondeo. Los descuentos bajan en proporción:
//   - el del renglón, según las piezas que quedan (si era 3×1 con $30 de
//     descuento y se cancela una, quedan $20);
//   - el del total, según lo que queda del subtotal ya con descuentos de
//     renglón.
// Si no queda nada, total 0 y se regresa todo lo cobrado.
export function planCancellation(
  lines: PlanLine[],
  saleDiscount: number,
  cancel: Map<number, number>
): CancellationPlan {
  const cents = (n: number) => Math.round(n * 100);
  let oldNet = 0;
  let newNet = 0;
  let pieces = 0;
  const planned = lines.map((line) => {
    const cancelled = Math.min(Math.max(cancel.get(line.id) ?? 0, 0), line.quantity);
    const quantity = line.quantity - cancelled;
    const disc = cents(line.discount);
    const keptDisc = line.quantity > 0 ? Math.round((disc * quantity) / line.quantity) : 0;
    oldNet += cents(line.finalPrice) * line.quantity - disc;
    newNet += cents(line.finalPrice) * quantity - keptDisc;
    pieces += cancelled;
    return {
      id: line.id,
      cancelled,
      quantity,
      discount: keptDisc / 100,
      removedDiscount: (disc - keptDisc) / 100,
    };
  });
  const oldSaleDisc = cents(saleDiscount);
  const newSaleDisc = oldNet > 0 ? Math.round((oldSaleDisc * newNet) / oldNet) : 0;
  const oldTotal = oldNet - oldSaleDisc;
  const newTotal = newNet - newSaleDisc;
  return {
    lines: planned,
    saleDiscount: newSaleDisc / 100,
    total: newTotal / 100,
    refund: (oldTotal - newTotal) / 100,
    pieces,
  };
}
