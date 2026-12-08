"use client";

import Link from "next/link";
import { FadeInImage } from "../../_components/fade-in-image";
import { ClipboardCheck, Package, ShoppingCart, User, UserRoundCheck } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type Product, type Supplier } from "@/lib/data";
import { canSell, isWithdrawn, WITHDRAWN_LABEL } from "@/lib/products/status";
import { TableRowsSkeleton } from "../../_components/skeletons";
import { PAGE_SIZE_OPTIONS, TablePagination, usePagination } from "../../_components/table-pagination";

interface ProductsTableProps {
  products: Product[];
  suppliers: Supplier[];
  mode?: "product" | "service";
  onAssign: (product: Product) => void; // <-- AÑADIR PROPIEDAD
  // Click en cualquier parte de la fila (fuera del botón de Apartados) abre
  // el detalle de sólo lectura — ahí viven Editar, Eliminar y los
  // movimientos de stock, ya no en esta tabla.
  onRowClick: (product: Product) => void;
  // Mientras llegan productos/proveedores: renglones grises con la forma de
  // la tabla; el encabezado ya se ve.
  loading?: boolean;
  // Cambia cuando cambian la pestaña, la búsqueda, los filtros o el orden:
  // entonces la tabla regresa a la página 1. (Editar un producto no la
  // cambia, así que uno no pierde la página en la que estaba.)
  resetKey?: string;
  // Selección para "Vender" (ids). La casilla de la primera columna es lo
  // único que selecciona; el resto de la fila sigue abriendo el detalle.
  selectedIds: Set<string>;
  onToggleSelect: (product: Product) => void;
  // Casilla del encabezado: marca o desmarca los vendibles de esta página.
  onSelectPage: (products: Product[], selected: boolean) => void;
}

// Anchos en porcentaje del ancho total de la tabla (requiere table-fixed).
// Dos sets porque en modo servicio sólo hay Foto, Título, Proveedor y Precio;
// si no se redistribuyera, quedaría un hueco en blanco a la derecha.
// La columna de la casilla (carrito + casilla) es fija y angosta; las demás
// suman 92% y se reparten lo que queda.
const PRODUCT_WIDTHS = {
  vender: "w-16",
  foto: "w-[7%]",
  titulo: "w-[26%]",
  proveedor: "w-[14%]",
  estado: "w-[13%]",
  precio: "w-[12%]",
  cantidad: "w-[8%]",
  apartados: "w-[12%]",
};
const SERVICE_WIDTHS = {
  vender: "w-16",
  foto: "w-[9%]",
  titulo: "w-[35%]",
  proveedor: "w-[20%]",
  precio: "w-[14%]",
  registrar: "w-[14%]",
};

export function ProductsTable({
  products,
  suppliers,
  mode = "product",
  onAssign,
  onRowClick,
  loading,
  resetKey = "",
  selectedIds,
  onToggleSelect,
  onSelectPage,
}: ProductsTableProps) {
  // 10 por página; regresa a la 1 al cambiar filtros (resetKey).
  const pagination = usePagination(products, resetKey);
  const pageProducts = pagination.pageItems;

  const isServiceMode = mode === "service";
  const widths = isServiceMode ? SERVICE_WIDTHS : PRODUCT_WIDTHS;
  // Mapa proveedor completo (no sólo el nombre) para poder mostrar también
  // su logo. Suppliers.id es number (DB), product.supplierId es string (tras
  // normalizar), así que llavemos el mapa con strings para que coincidan.
  const supplierMap = new Map(suppliers.map((s) => [String(s.id), s]));

  // Función para formatear precios a moneda
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency: "MXN",
    }).format(amount);
  };

  // Un servicio no lleva inventario: no tiene cantidad, siempre saldría
  // "Disponible" y no se puede apartar. En modo servicio se ocultan Estado,
  // Cantidad y Apartados, y en su lugar va "Registrar" (abre un pedido de
  // servicio con ese servicio).
  const columnCount = isServiceMode ? 6 : 8;

  // Casilla del encabezado: marcada si todo lo vendible de esta página ya
  // está seleccionado.
  const sellableOnPage = pageProducts.filter(canSell);
  const pageAllSelected =
    sellableOnPage.length > 0 &&
    sellableOnPage.every((p) => selectedIds.has(p.id));

  return (
    <div className="border rounded-lg overflow-hidden">
      {/* table-fixed: los anchos de PRODUCT_WIDTHS/SERVICE_WIDTHS son
          proporciones reales del ancho total, no sólo del contenido de cada
          columna (que es lo que hace table-auto, el default). */}
      {/* Ancho mínimo: en celular la tabla se desliza de lado (el
          contenedor de Table ya trae overflow-x) en vez de apretar las
          columnas hasta encimarlas. */}
      <Table className="min-w-[48rem] table-fixed text-center">
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead className={`${widths.vender} pl-4`}>
              {/* El carrito dice para qué es la columna; la casilla marca
                  los vendibles de esta página. */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center justify-center gap-1.5">
                    <ShoppingCart className="size-4 text-muted-foreground" />
                    <Checkbox
                      aria-label="Seleccionar los de esta página para vender"
                      className="cursor-pointer"
                      checked={pageAllSelected}
                      disabled={loading || sellableOnPage.length === 0}
                      onCheckedChange={(v) => onSelectPage(sellableOnPage, v === true)}
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-56">
                  Marca productos para venderlos juntos en la caja
                </TooltipContent>
              </Tooltip>
            </TableHead>
            <TableHead className={`text-center ${widths.foto}`}>Foto</TableHead>
            <TableHead className={`text-center ${widths.titulo}`}>Título</TableHead>
            <TableHead className={`text-center ${widths.proveedor}`}>Negocio</TableHead>
            {!isServiceMode && (
              <TableHead className={`${PRODUCT_WIDTHS.estado} text-center`}>
                Estado
              </TableHead>
            )}
            <TableHead className={`${widths.precio} text-center`}>
              Precio
            </TableHead>
            {isServiceMode && (
              <TableHead
                className={`${SERVICE_WIDTHS.registrar} pr-4 text-center`}
              >
                Registrar
              </TableHead>
            )}
            {!isServiceMode && (
              <>
                <TableHead className={`${PRODUCT_WIDTHS.cantidad} text-center`}>
                  Cantidad
                </TableHead>
                <TableHead
                  className={`${PRODUCT_WIDTHS.apartados} pr-4 text-center`}
                >
                  Apartados
                </TableHead>
              </>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRowsSkeleton
              rows={8}
              cells={
                isServiceMode
                  ? ["center", "image", "center", "center", "center", "center"]
                  : ["center", "image", "center", "center", "center", "center", "center", "center"]
              }
            />
          ) : products.length > 0 ? (
            pageProducts.map((product) => {
              // Misma regla que antes decidía si "Apartar a Cliente"
              // aparecía en el menú: no es servicio, está Disponible, y
              // quedan unidades libres.
              const canAssign =
                product.type !== "SERVICE" &&
                product.status === "Disponible" &&
                product.quantity - (product.reservedCount ?? 0) > 0;
              const supplier = supplierMap.get(product.supplierId);
              const sellable = canSell(product);
              const selected = selectedIds.has(product.id);

              return (
                <TableRow
                  key={product.id}
                  onClick={() => onRowClick(product)}
                  data-state={selected ? "selected" : undefined}
                  className="cursor-pointer"
                >
                  {/* Toda la celda es la casilla (más fácil de atinarle) y
                      no abre el detalle. */}
                  <TableCell
                    className={`pl-4 ${sellable ? "cursor-pointer" : "cursor-not-allowed"}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (sellable) onToggleSelect(product);
                    }}
                  >
                    <div className="flex justify-center">
                      {sellable ? (
                        <Checkbox
                          aria-label={`Seleccionar ${product.title} para vender`}
                          className="cursor-pointer"
                          checked={selected}
                          onClick={(e) => e.stopPropagation()}
                          onCheckedChange={() => onToggleSelect(product)}
                        />
                      ) : (
                        // Una casilla deshabilitada no recibe el mouse: el
                        // span es el que abre el tooltip.
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="flex">
                              <Checkbox
                                aria-label={`${product.title}: sin piezas libres para vender`}
                                checked={false}
                                disabled
                              />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="right">Sin piezas libres para vender</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {product.photoUrl ? (
                      <FadeInImage
                        src={product.photoUrl}
                        alt={product.title}
                        width={48}
                        height={48}
                        className="mx-auto rounded-md object-cover aspect-square"
                      />
                    ) : (
                      <div className="mx-auto w-12 h-12 rounded-md border bg-muted flex items-center justify-center">
                        <Package className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="font-medium">
                    {/* Con table-fixed la celda ya está acotada al ancho de
                        la columna (widths.titulo); truncate sólo necesita
                        un contenedor de bloque para tener contra qué recortar. */}
                    <Tooltip delayDuration={400}>
                      <TooltipTrigger asChild>
                        <span className="block truncate">{product.title}</span>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-72">
                        {product.title}
                      </TooltipContent>
                    </Tooltip>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-center gap-2 overflow-hidden">
                      {/* Logo pequeño y circular, mismo ícono de respaldo
                          (User) que usa la vista de detalle del negocio
                          cuando no tiene logo cargado. */}
                      <div className="h-6 w-6 shrink-0 overflow-hidden rounded-full border bg-muted flex items-center justify-center">
                        {supplier?.logo ? (
                          <FadeInImage
                            src={supplier.logo}
                            alt={`Logo de ${supplier.businessName}`}
                            width={24}
                            height={24}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-3 w-3 text-muted-foreground" />
                        )}
                      </div>
                      <span className="truncate">
                        {supplier?.businessName ?? "N/A"}
                      </span>
                    </div>
                  </TableCell>
                  {!isServiceMode && (
                  <TableCell>
                    {/* Mismos colores que la lista de productos del proveedor:
                        bg-{color}-light + text-{color}-dark. */}
                    <div className="flex flex-col items-center gap-1">
                      {/* "Disponible" sólo si queda al menos una unidad libre;
                          con todo apartado (p. ej. 1 de 1) sobra y confunde —
                          queda sólo el badge "N Apartado(s)". Product.status
                          no refleja reservas, así que se decide aquí. */}
                      {isWithdrawn(product) ? (
                        // La dueña se llevó su mercancía hasta dejarlo en 0
                        // (no se vendió): gris, no rojo ni verde.
                        <Badge variant="default" className="bg-muted text-muted-foreground">
                          {WITHDRAWN_LABEL}
                        </Badge>
                      ) : !(
                        product.status === "Disponible" &&
                        product.quantity - (product.reservedCount ?? 0) <= 0 &&
                        (product.reservedCount ?? 0) > 0
                      ) && (
                        <Badge
                          variant="default"
                          className={
                            product.status === "Disponible"
                              ? "bg-my-green-light text-my-green-dark"
                              : "bg-my-red-light text-my-red-dark"
                          }
                        >
                          {product.status}
                        </Badge>
                      )}
                      {(product.reservedCount ?? 0) > 0 && (
                        <Badge
                          variant="default"
                          className="bg-my-orange-light text-my-orange-dark text-xs"
                        >
                          {product.reservedCount} Apartado
                          {(product.reservedCount ?? 0) > 1 ? "s" : ""}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  )}
                  <TableCell className="text-center">
                    {formatCurrency(product.price)}
                  </TableCell>
                  {isServiceMode && (
                    <TableCell
                      className="pr-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex justify-center">
                        {/* Abre un pedido de servicio nuevo con este servicio
                            (y su negocio) ya puestos. Los servicios rápidos
                            se siguen vendiendo en la caja. */}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button variant="outline" size="sm" className="cursor-pointer" asChild>
                              <Link href={`/admin/dashboard/service-orders/new?servicio=${product.id}`}>
                                <ClipboardCheck />
                                Registrar
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top">Nuevo pedido de servicio</TooltipContent>
                        </Tooltip>
                      </div>
                    </TableCell>
                  )}
                  {!isServiceMode && (
                    <>
                      <TableCell className="text-center">
                        {/* Total en tienda, no disponible/total: un apartado no
                            saca la unidad de la tienda, y el badge "N apartado(s)"
                            ya deja claro que parte de este total no está libre. */}
                        <span className="tabular-nums">{product.quantity}</span>
                      </TableCell>
                      <TableCell
                        className="pr-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex justify-center">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!canAssign}
                            className="cursor-pointer"
                            onClick={() => onAssign(product)}
                          >
                            <UserRoundCheck />
                            Apartar
                          </Button>
                        </div>
                      </TableCell>
                    </>
                  )}
                </TableRow>
              );
            })
          ) : (
            <TableRow>
              <TableCell colSpan={columnCount} className="h-24 text-center">
                {isServiceMode
                  ? "No se encontraron servicios."
                  : "No se encontraron productos."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {!loading && <TablePagination {...pagination} sizeOptions={PAGE_SIZE_OPTIONS} />}
    </div>
  );
}
