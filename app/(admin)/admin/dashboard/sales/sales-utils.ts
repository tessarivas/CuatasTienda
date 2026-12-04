// Forma de GET /api/sales. Decimal llega como string; Client es null en
// ventas de caja; paymentMethod es null en liquidaciones (pagadas con saldo).
export type ApiSaleRow = {
  id: number;
  folio: string | null;
  date: string;
  total: string;
  discount: string;
  paymentMethod: "Efectivo" | "Tarjeta" | "Transferencia" | null;
  receiptUrl: string | null;
  // Cancelada completa: sigue en el historial con su etiqueta, sin contar.
  cancelledAt: string | null;
  SaleCancellation: {
    createdAt: string;
    amount: string;
    User: { name: string };
    Items: { quantity: number; finalPrice: string; Product: { title: string } }[];
  }[];
  Client: { id: number; name: string } | null;
  User: { name: string };
  ServiceOrder: { folio: string; customerName: string } | null;
  SaleItem: {
    id: number;
    quantity: number;
    finalPrice: string;
    discount: string;
    // Descripción propia cuando la venta viene de un pedido de servicio.
    description: string | null;
    Promotion: { name: string | null } | null;
    Product: {
      id: number;
      title: string;
      type: "PRODUCT" | "SERVICE";
      Supplier: { businessName: string | null } | null;
    };
  }[];
};

// "Abonos" para liquidaciones: el dinero real entró antes como abono (con su
// propio método), aquí sólo se usó el saldo del cliente.
export const methodLabel = (method: ApiSaleRow["paymentMethod"]) =>
  method ?? "Abonos";

// De dónde vino la venta: caja, liquidación de un apartado o pedido de servicio.
// Quién compró, para la columna "Cliente" del historial: el cliente del
// apartado, el de un pedido de servicio, o "Público general" en caja (la
// caja no pide nombre).
export const saleCustomer = (sale: Pick<ApiSaleRow, "Client" | "ServiceOrder">) =>
  sale.ServiceOrder?.customerName ?? sale.Client?.name ?? "Público general";

// De dónde vino, para la columna "Origen" del historial (el nombre va en la
// de "Cliente"): caja, liquidación de un apartado o pedido de servicio.
export const saleSource = (sale: Pick<ApiSaleRow, "Client" | "ServiceOrder">) =>
  sale.ServiceOrder
    ? `Pedido ${sale.ServiceOrder.folio}`
    : sale.Client
      ? "Apartado"
      : "Caja";

export const saleOrigin = (sale: Pick<ApiSaleRow, "Client" | "ServiceOrder">) =>
  sale.ServiceOrder
    ? `Pedido ${sale.ServiceOrder.folio}`
    : sale.Client
      ? sale.Client.name
      : "Caja";

export const formatMoney = (amount: number) =>
  `$${amount.toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const formatSaleDate = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "numeric",
    minute: "2-digit",
  });

// Lo que se regresó al cancelar (todas las cancelaciones de la venta). En una
// cancelada completa es lo que se había cobrado.
export const cancelledAmount = (sale: Pick<ApiSaleRow, "SaleCancellation">) =>
  sale.SaleCancellation.reduce((sum, c) => sum + Number(c.amount), 0);

// Qué se vendió, para la tabla: "Aretes ×2, Collar ×1". De una cancelada
// completa, lo que tenía (sus renglones ya no existen).
export const saleArticles = (sale: Pick<ApiSaleRow, "SaleItem" | "SaleCancellation" | "cancelledAt">) =>
  (sale.cancelledAt
    ? sale.SaleCancellation.flatMap((c) =>
        c.Items.map((i) => `${i.Product.title} ×${i.quantity}`)
      )
    : sale.SaleItem.map((i) => `${i.description ?? i.Product.title} ×${i.quantity}`)
  ).join(", ");
