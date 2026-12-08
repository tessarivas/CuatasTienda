"use client";

import * as React from "react";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Renglones por página en las tablas del panel.
export const PAGE_SIZE = 10;
// Opciones de "Mostrar N por página" en las tablas.
export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

// Página actual de una lista larga. Regresa a la página 1 cuando cambia
// `resetKey` (pestaña, búsqueda, filtros, orden), ajustándolo durante el
// render (patrón de React para estado que depende de una prop) en vez de un
// efecto que pintaría primero la página vieja. Si la lista se achica y la
// página ya no existe, se queda en la última. Editar un renglón no cambia
// `resetKey`, así que uno no pierde la página en la que estaba.
// `pageSize`: 10 en tablas; en cuadrículas de tarjetas, filas × columnas
// (p. ej. 16 = 4 filas de 4 en Apartados). Es el tamaño inicial: en las
// tablas se puede cambiar con "Mostrar N por página" (setPageSize).
export function usePagination<T>(items: T[], resetKey: string, initialPageSize = PAGE_SIZE) {
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSizeState] = React.useState(initialPageSize);
  const [seenKey, setSeenKey] = React.useState(resetKey);
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setPage(1);
  }
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pageCount);
  const firstIndex = (current - 1) * pageSize;
  return {
    page: current,
    pageCount,
    setPage,
    firstIndex,
    pageItems: items.slice(firstIndex, firstIndex + pageSize),
    total: items.length,
    pageSize,
    // Al cambiar el tamaño se queda en la página que contiene el primer
    // renglón que se estaba viendo, en vez de brincar a la 1.
    setPageSize: (size: number) => {
      setPageSizeState(size);
      setPage(Math.floor(firstIndex / size) + 1);
    },
  };
}

// Números de página a mostrar: siempre la primera y la última, y la actual
// con sus vecinas; "…" donde se brinca. Con pocas páginas, todas.
function pageNumbers(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const list = [...new Set([1, total, current - 1, current, current + 1])]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  list.forEach((p, i) => {
    if (i > 0 && p - list[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
}

// Pie de tabla: "Mostrando 1 a 10 de N", "Mostrar [10] por página" (con
// `sizeOptions`; las cuadrículas de tarjetas no lo llevan) y los números de
// página (la actual en negro). No se dibuja si todo cabe en el tamaño más
// chico: con un tamaño mayor elegido sigue visible, para poder regresar.
export function TablePagination({
  page,
  pageCount,
  setPage,
  firstIndex,
  pageItems,
  total,
  pageSize,
  setPageSize,
  className,
  sizeOptions,
}: ReturnType<typeof usePagination<unknown>> & {
  className?: string;
  sizeOptions?: number[];
}) {
  const minSize = sizeOptions ? Math.min(pageSize, ...sizeOptions) : pageSize;
  if (total <= minSize) return null;
  return (
    <div
      className={
        className ??
        "flex flex-col items-center gap-3 border-t px-4 py-3 sm:flex-row sm:justify-between"
      }
    >
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <p>
          Mostrando {firstIndex + 1} a {firstIndex + pageItems.length} de {total}
        </p>
        {sizeOptions && (
          <div className="flex items-center gap-2">
            <span>Mostrar</span>
            <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
              <SelectTrigger size="sm" className="w-20 cursor-pointer" aria-label="Renglones por página">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {sizeOptions.map((n) => (
                  <SelectItem key={n} value={String(n)} className="cursor-pointer">
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span>por página</span>
          </div>
        )}
      </div>
      {pageCount > 1 && (
      <Pagination className="mx-0 w-auto">
        <PaginationContent className="[&_[data-active=true]]:bg-primary [&_[data-active=true]]:text-primary-foreground [&_[data-active=true]]:hover:bg-primary/90">
          <PaginationItem>
            <PaginationPrevious disabled={page === 1} onClick={() => setPage(page - 1)} />
          </PaginationItem>
          {pageNumbers(page, pageCount).map((p, i) => (
            <PaginationItem key={p === "…" ? `gap-${i}` : p}>
              {p === "…" ? (
                <PaginationEllipsis />
              ) : (
                <PaginationLink isActive={p === page} onClick={() => setPage(p)}>
                  {p}
                </PaginationLink>
              )}
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext disabled={page === pageCount} onClick={() => setPage(page + 1)} />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
      )}
    </div>
  );
}
