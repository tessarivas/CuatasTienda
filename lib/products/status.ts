// "Retirado" (mostrado): un producto que sigue "Disponible" en la base pero
// ya no tiene ninguna pieza en tienda porque la dueña del negocio se llevó
// su mercancía (StockMovement Retiro hasta dejarlo en 0). Una venta que lo
// deja en 0, en cambio, lo marca "Vendido". No se guarda en Product.status:
// se deduce de la cantidad, así que al agregar unidades vuelve a
// "Disponible" solo. En la hoja de existencias sale igual que un producto
// eliminado: en gris y con "(retirado)". Los servicios no llevan inventario
// y nunca están retirados así.
export const WITHDRAWN_LABEL = "Retirado";

export function isWithdrawn(product: {
  type?: string | null;
  status: string;
  quantity?: number | null;
}): boolean {
  return (
    product.type !== "SERVICE" &&
    product.status === "Disponible" &&
    (product.quantity ?? 0) <= 0
  );
}
