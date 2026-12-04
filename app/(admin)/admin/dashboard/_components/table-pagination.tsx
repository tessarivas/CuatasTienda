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

// Renglones por página en las tablas del panel.
export const PAGE_SIZE = 10;

// Página actual de una lista larga. Regresa a la página 1 cuando cambia
// `resetKey` (pestaña, búsqueda, filtros, orden), ajustándolo durante el
// render (patrón de React para estado que depende de una prop) en vez de un
// efecto que pintaría primero la página vieja. Si la lista se achica y la
// página ya no existe, se queda en la última. Editar un renglón no cambia
// `resetKey`, así que uno no pierde la página en la que estaba.
// `pageSize`: 10 en tablas; en cuadrículas de tarjetas, filas × columnas
// (p. ej. 16 = 4 filas de 4 en Apartados).
export function usePagination<T>(items: T[], resetKey: string, pageSize = PAGE_SIZE) {
  const [page, setPage] = React.useState(1);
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

// Pie de tabla: "Mostrando 1 a 10 de N" y los números de página (la actual
// en negro). No se dibuja si todo cabe en una página.
export function TablePagination({
  page,
  pageCount,
  setPage,
  firstIndex,
  pageItems,
  total,
  className,
}: ReturnType<typeof usePagination<unknown>> & { className?: string }) {
  if (pageCount <= 1) return null;
  return (
    <div
      className={
        className ??
        "flex flex-col items-center gap-3 border-t px-4 py-3 sm:flex-row sm:justify-between"
      }
    >
      <p className="text-sm text-muted-foreground">
        Mostrando {firstIndex + 1} a {firstIndex + pageItems.length} de {total}
      </p>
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
    </div>
  );
}
