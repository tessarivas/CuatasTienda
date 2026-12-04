"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Store } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { SmoothTabs } from "./sales-flow-card";
import { type DashboardData, money } from "./types";

// Hoy, 7 y 30 días, igual que la gráfica de Ventas.
const RANGES = [
  { days: 1, label: "Hoy" },
  { days: 7, label: "7 días" },
  { days: 30, label: "30 días" },
] as const;

// Colores de marca por negocio (en el orden en que se dieron de alta):
// amarillo, rojo, azul. Barra en el tono base.
const TONES = ["bg-my-yellow", "bg-my-red", "bg-my-blue"];

// "Ventas de Cuatas": lo que vendió cada negocio de la tienda misma
// (Cuatas Impresiones, Cuatas Ventas, Cuatas Personalizados…) y su total,
// con el mismo filtro de días que la gráfica. Cada renglón abre la página
// del negocio.
export function CuatasSalesCard({ cuatas }: { cuatas: DashboardData["cuatas"] }) {
  const [days, setDays] = React.useState<number>(1);

  const rows = cuatas.map((c) => {
    const range = c.days.slice(-days);
    return {
      ...c,
      total: range.reduce((sum, d) => sum + d.total, 0),
      pieces: range.reduce((sum, d) => sum + d.pieces, 0),
    };
  });
  const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
  const max = Math.max(...rows.map((r) => r.total), 1);
  const period = days === 1 ? "hoy" : `en los últimos ${days} días`;

  return (
    <Card className="h-full min-h-0 gap-4">
      <CardHeader className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">Ventas de Cuatas</CardTitle>
          <SmoothTabs value={days} onChange={setDays} ranges={RANGES} layoutId="cuatas-range-pill" />
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 min-h-0 flex-col overflow-y-auto">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="mb-3 rounded-full bg-muted p-5">
              <Store className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">No hay negocios de Cuatas en el colectivo</p>
          </div>
        ) : (
          <>
            <div>
              <p className="text-3xl font-bold tracking-tight tabular-nums">{money(grandTotal)}</p>
              <p className="text-sm text-muted-foreground">Total de Cuatas {period}</p>
            </div>
            <ul className="mt-5 space-y-4">
              {rows.map((r, i) => (
                <li key={r.supplierId}>
                  <Link
                    href={`/admin/dashboard/suppliers/${r.supplierId}`}
                    className="group block cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium group-hover:underline">{r.name}</span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{money(r.total)}</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                      <motion.div
                        className={cn("h-full rounded-full", TONES[i % TONES.length])}
                        initial={{ width: 0 }}
                        animate={{ width: `${(r.total / max) * 100}%` }}
                        transition={{ type: "spring", bounce: 0.15, duration: 0.6 }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.pieces} {r.pieces === 1 ? "pieza" : "piezas"}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
