"use client";

import * as React from "react";
import { Package, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type Product, type Supplier } from "@/lib/data";
import { FadeInImage } from "../../_components/fade-in-image";

interface ProductPickerProps {
  products: Product[];
  suppliers: Supplier[];
  value: string; // id del producto, "" sin elegir
  onChange: (product: Product | null) => void;
  // "Crear producto" con lo que se escribió en el buscador.
  onCreate: (title: string) => void;
}

const MAX_RESULTS = 6;

// Buscador de producto para un artículo que se va a vender. Está a la vista
// (no un menú escondido): se escribe y abajo salen los que coinciden, con
// foto, negocio y piezas. Si no existe, la última opción lo crea con ese
// nombre. Ya elegido, se muestra como una ficha con "Cambiar". Sólo
// productos (los servicios no llevan piezas) que no estén eliminados.
export function ProductPicker({ products, suppliers, value, onChange, onCreate }: ProductPickerProps) {
  const [query, setQuery] = React.useState("");
  const supplierName = React.useMemo(
    () => new Map(suppliers.map((s) => [String(s.id), s.businessName || s.name])),
    [suppliers]
  );
  const selected = products.find((p) => p.id === value);

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-lg border bg-background p-2 pr-3">
        <Thumb product={selected} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{selected.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {supplierName.get(selected.supplierId) ?? "Sin negocio"} · hoy tiene {selected.quantity}{" "}
            {selected.quantity === 1 ? "pieza" : "piezas"}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer text-muted-foreground"
          onClick={() => onChange(null)}
        >
          <X />
          Cambiar
        </Button>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const matches = q
    ? products
        .filter((p) => p.type !== "SERVICE" && p.status !== "Retirado")
        .filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.barcode ?? "").toLowerCase().includes(q) ||
            (supplierName.get(p.supplierId) ?? "").toLowerCase().includes(q)
        )
        .slice(0, MAX_RESULTS)
    : [];

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Busca el producto: coca, sabritas, código…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>
      {q && (
        <div className="overflow-hidden rounded-lg border bg-background">
          {matches.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChange(p);
                setQuery("");
              }}
              className="flex w-full cursor-pointer items-center gap-3 border-b px-2 py-1.5 text-left text-sm last:border-b-0 hover:bg-muted"
            >
              <Thumb product={p} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {supplierName.get(p.supplierId) ?? "Sin negocio"} · {p.quantity}{" "}
                  {p.quantity === 1 ? "pieza" : "piezas"}
                </span>
              </span>
            </button>
          ))}
          {matches.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">No hay productos con ese nombre.</p>
          )}
          {/* Siempre al final: crear uno nuevo con lo que se escribió. */}
          <button
            type="button"
            onClick={() => onCreate(query.trim())}
            className="flex w-full cursor-pointer items-center gap-2 border-t bg-muted/40 px-3 py-2 text-left text-sm font-medium hover:bg-muted"
          >
            <Plus className="size-4" />
            Crear producto &quot;{query.trim()}&quot;
          </button>
        </div>
      )}
    </div>
  );
}

function Thumb({ product }: { product: Product }) {
  return product.photoUrl ? (
    <FadeInImage
      src={product.photoUrl}
      alt={product.title}
      width={36}
      height={36}
      className="size-9 shrink-0 rounded-md object-cover"
    />
  ) : (
    <div className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted">
      <Package className="size-4 text-muted-foreground" />
    </div>
  );
}
