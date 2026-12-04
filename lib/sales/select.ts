import { Prisma } from "@/generated/prisma/client";

// Forma de una venta para la pantalla: la usan el Historial de Ventas
// (GET /api/sales), la respuesta al cobrar en caja (POST /api/sales) y la de
// "Entregar y cobrar" un pedido de servicio, para que el ticket (vista previa
// e impresión) se arme igual en todos lados. `description` es la del
// renglón cuando viene de un pedido de servicio.
export const SALE_ROW_SELECT = {
  id: true,
  folio: true,
  date: true,
  total: true,
  discount: true,
  paymentMethod: true,
  receiptUrl: true,
  // Venta de caja cancelada completa (Historial de Ventas la muestra como
  // "Cancelada"; el corte y el inicio ya no la cuentan).
  cancelledAt: true,
  // Piezas canceladas (POST /api/sales/[id]/cancel): de una venta cancelada
  // completa ya no quedan renglones, así que lo que tenía sale de aquí.
  SaleCancellation: {
    orderBy: { createdAt: "asc" },
    select: {
      createdAt: true,
      amount: true,
      User: { select: { name: true } },
      Items: {
        select: {
          quantity: true,
          finalPrice: true,
          Product: { select: { title: true } },
        },
      },
    },
  },
  Client: { select: { id: true, name: true } },
  User: { select: { name: true } },
  // Si la venta es de un pedido de servicio (se creó al quedar pagado).
  ServiceOrder: { select: { folio: true, customerName: true } },
  SaleItem: {
    select: {
      id: true,
      quantity: true,
      finalPrice: true,
      discount: true,
      description: true,
      // Si el descuento del renglón fue de una promoción del proveedor.
      Promotion: { select: { name: true } },
      Product: {
        select: {
          id: true,
          title: true,
          type: true,
          Supplier: { select: { businessName: true } },
        },
      },
    },
  },
} satisfies Prisma.SaleSelect;
