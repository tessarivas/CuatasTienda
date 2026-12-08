// app/(admin)/admin/dashboard/pos/_components/product-grid.tsx
"use client";

import * as React from "react";
import { DashboardContext } from "../../layout";
import { type Product } from "@/lib/data";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Search, Package, PackageCheck, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { type ActivePromotion, promoUnitDiscount } from "@/lib/promotions";
import { FadeInImage } from "../../_components/fade-in-image";
import { ProductCardSkeleton } from "./product-card-skeleton";
import { Tip } from "../../_components/tip";
interface ProductGridProps {
  products: Product[];
  onAddToCart: (productId: string) => void;
  // Promoción vigente para un producto (por su proveedor), o null.
  promoFor?: (product: Product) => ActivePromotion | null;
  // Mientras llegan los productos: tarjetas grises; filtros y carrito ya se ven.
  loading?: boolean;
  // Productos que se mandaron desde el Inventario ("Vender"): van primero en
  // la cuadrícula, marcados, con un aviso que se puede cerrar (onClearFocus).
  focusIds?: string[] | null;
  onClearFocus?: () => void;
}

type SortOrder = "ultimos" | "vendidos" | "reciente" | "antiguos" | "precio-desc" | "precio-asc";
type TypeFilter = "todos" | "productos" | "servicios";

// Fecha de la última venta en ms (0 = nunca se ha vendido).
const lastSoldMs = (p: Product) => (p.lastSoldAt ? Date.parse(p.lastSoldAt) : 0);

export function ProductGrid({
  products,
  onAddToCart,
  promoFor,
  loading,
  focusIds,
  onClearFocus,
}: ProductGridProps) {
  const { suppliers } = React.useContext(DashboardContext);
  const [searchTerm, setSearchTerm] = React.useState("");
  // Al abrir la caja: todo el colectivo, productos y servicios, con lo que
  // se vendió más recientemente primero (lo que se vuelve a vender seguido
  // queda a la mano). Antes abría sólo con Cuatas por "Más vendidos".
  const [sortOrder, setSortOrder] = React.useState<SortOrder>("ultimos");
  const [supplierFilter, setSupplierFilter] = React.useState<string>("todos");
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>("todos");

  // Unidades libres: total menos las apartadas en Layaways activos.
  const availableOf = (p: Product) => p.quantity - (p.reservedCount ?? 0);

  // Mismos filtros que inventario (búsqueda, orden, proveedor). En vez de
  // estatus va el tipo: aquí sólo se muestra lo que se puede vender, así que
  // "Vendido" o "Con apartados" no aplican; Productos/Servicios equivale a
  // las pestañas de inventario.
  const visibleProducts = React.useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filtered = products.filter((product) => {
      const matchesSearch =
        product.title.toLowerCase().includes(term) ||
        (product.barcode?.toLowerCase().includes(term) ?? false);
      const matchesSupplier =
        supplierFilter === "todos" ||
        String(product.supplierId) === supplierFilter;
      const matchesType =
        typeFilter === "todos" ||
        (typeFilter === "servicios"
          ? product.type === "SERVICE"
          : product.type !== "SERVICE");
      // Los servicios no manejan stock: siempre están disponibles mientras
      // su estatus sea "Disponible". Los productos exigen unidades libres.
      const isAvailable =
        product.status === "Disponible" &&
        (product.type === "SERVICE" || availableOf(product) > 0);
      return matchesSearch && matchesSupplier && matchesType && isAvailable;
    });

    switch (sortOrder) {
      case "ultimos":
        // Última venta primero; lo que nunca se ha vendido va al final, en
        // el orden de llegada (más reciente primero). sort es estable.
        return [...filtered].sort((a, b) => lastSoldMs(b) - lastSoldMs(a));
      case "vendidos":
        // Piezas vendidas de todos los tiempos; empate por nombre.
        return [...filtered].sort(
          (a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0) || a.title.localeCompare(b.title, "es")
        );
      case "reciente":
        return filtered; // orden de llegada = más reciente primero
      case "antiguos":
        return [...filtered].reverse();
      case "precio-desc":
        return [...filtered].sort((a, b) => b.price - a.price);
      case "precio-asc":
        return [...filtered].sort((a, b) => a.price - b.price);
    }
  }, [products, searchTerm, supplierFilter, typeFilter, sortOrder]);

  // Con productos traídos del Inventario: ésos van primero (en el orden en
  // que se mandaron) y luego todo lo demás. Respetan la búsqueda y los
  // filtros como cualquier otro: si no coinciden, no se fuerzan.
  const focusSet = new Set(focusIds ?? []);
  const focused = focusIds?.length
    ? focusIds
        .map((id) => visibleProducts.find((p) => p.id === id))
        .filter((p): p is Product => !!p)
    : null;
  const shownProducts = focused
    ? [...focused, ...visibleProducts.filter((p) => !focusSet.has(p.id))]
    : visibleProducts;

  return (
    <div className="flex flex-col h-full">
      {/* Barra de búsqueda y filtros, en una fila como en inventario. */}
      <div className="shrink-0 p-4 border-b bg-background">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar por nombre o código..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={sortOrder}
            onValueChange={(v) => setSortOrder(v as SortOrder)}
          >
            <SelectTrigger className="w-44 cursor-pointer">
              <SelectValue placeholder="Ordenar por" />
            </SelectTrigger>
            {/* position="popper": la lista se abre debajo del botón. La
                default (item-aligned) la encima sobre el botón, alineada a
                la opción elegida, y confundía. */}
            <SelectContent position="popper">
              <SelectItem value="ultimos">Vendidos hace poco</SelectItem>
              <SelectItem value="vendidos">Más vendidos</SelectItem>
              <SelectItem value="reciente">Nuevos primero</SelectItem>
              <SelectItem value="antiguos">Antiguos primero</SelectItem>
              <SelectItem value="precio-desc">Precio: mayor a menor</SelectItem>
              <SelectItem value="precio-asc">Precio: menor a mayor</SelectItem>
            </SelectContent>
          </Select>
          <Select value={supplierFilter} onValueChange={setSupplierFilter}>
            {/* Se ajusta al texto (w-fit, default del trigger) para que
                "Todo el colectivo" no se corte; max-w para nombres largos. */}
            <SelectTrigger className="max-w-56 cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="todos">Todo el colectivo</SelectItem>
              {suppliers.map((supplier) => (
                <SelectItem key={supplier.id} value={String(supplier.id)}>
                  {supplier.businessName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={typeFilter}
            onValueChange={(v) => setTypeFilter(v as TypeFilter)}
          >
            <SelectTrigger className="cursor-pointer">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="todos">Productos y servicios</SelectItem>
              <SelectItem value="productos">Sólo productos</SelectItem>
              <SelectItem value="servicios">Sólo servicios</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Grid de productos */}
      <div className="flex-1 min-h-0 overflow-auto p-4">
        {focusIds?.length ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-my-green bg-my-green-light px-4 py-2.5 text-sm text-my-green-dark">
            <PackageCheck className="size-4 shrink-0" />
            <span className="font-medium">
              {focusIds.length === 1
                ? "1 producto traído del inventario"
                : `${focusIds.length} productos traídos del inventario`}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Quitar el aviso"
              className="ml-auto size-7 cursor-pointer hover:bg-background hover:text-my-green-dark"
              onClick={onClearFocus}
            >
              <X />
            </Button>
          </div>
        ) : null}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {loading && Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}
          {!loading && shownProducts.map((product) => {
            const isService = product.type === "SERVICE";
            const available = availableOf(product);
            return (
              <Card
                key={product.id}
                onClick={() => onAddToCart(product.id)}
                // gap-3 (no el gap-6 del Card base) y misma estructura para
                // productos y servicios: foto, título de alto fijo, precio.
                className={cn(
                  "cursor-pointer gap-3 p-3 transition-shadow hover:shadow-lg",
                  // Traído del Inventario: borde verde para ubicarlo.
                  focusSet.has(product.id) && "border-2 border-my-green"
                )}
              >
                <div className="relative aspect-square overflow-hidden rounded-md bg-muted flex items-center justify-center">
                  {product.photoUrl ? (
                    // sizes: 4 columnas en el 70% de la pantalla (lg), 3 en
                    // md, 2 en celular.
                    <FadeInImage
                      src={product.photoUrl}
                      alt={product.title}
                      fill
                      sizes="(min-width: 1024px) 18vw, (min-width: 768px) 33vw, 50vw"
                      className="object-cover"
                    />
                  ) : isService ? (
                    <Wrench className="h-10 w-10 text-muted-foreground" />
                  ) : (
                    <Package className="h-10 w-10 text-muted-foreground" />
                  )}

                  {/* Esquina: unidades libres (como el contador de
                      clients/[id]); en servicios, un ícono — no llevan stock. */}
                  <Tip
                    content={
                      isService
                        ? "Servicio"
                        : `${available} ${available === 1 ? "disponible" : "disponibles"}`
                    }
                  >
                  <span
                    className={cn(
                      "absolute top-2 right-2 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums",
                      isService
                        ? "bg-background/90 text-muted-foreground shadow-sm"
                        : "bg-foreground text-background"
                    )}
                  >
                    {isService ? <Wrench className="h-3.5 w-3.5" /> : available}
                  </span>
                  </Tip>
                </div>

                <div className="space-y-1">
                  {/* Alto fijo de 2 renglones (leading-5 × 2 = h-10) para que
                      el precio quede alineado en todas las tarjetas aunque el
                      nombre sea corto; si es más largo se corta con "…". */}
                  <Tip content={product.title} delay={400}>
                    <h3 className="h-10 line-clamp-2 text-sm font-semibold leading-5">{product.title}</h3>
                  </Tip>
                  {(() => {
                    const promo = promoFor?.(product);
                    if (!promo) {
                      return <p className="text-lg font-bold">${product.price.toFixed(2)}</p>;
                    }
                    // Promoción: precio rebajado y el normal tachado.
                    const promoPrice = product.price - promoUnitDiscount(product.price, promo);
                    return (
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <p className="text-lg font-bold text-my-green-dark">${promoPrice.toFixed(2)}</p>
                        <p className="text-xs text-muted-foreground line-through">
                          ${product.price.toFixed(2)}
                        </p>
                        <span className="rounded bg-my-green-light px-1.5 py-px text-[10px] font-semibold text-my-green-dark">
                          Promo
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </Card>
            );
          })}
        </div>

        {/* Mensaje si no hay productos */}
        {!loading && visibleProducts.length === 0 && (
          <div className="flex items-center justify-center h-64">
            <p className="text-muted-foreground">
              No se encontraron productos disponibles
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
