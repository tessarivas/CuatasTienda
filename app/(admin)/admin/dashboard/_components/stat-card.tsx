"use client";

import * as React from "react";
import { type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Tip } from "./tip";

// Toda la tarjeta del tono -light, sin franja ni borde, todo centrado:
// título pequeño en -dark y el valor grande. El ícono va grande y tenue en la
// esquina, de marca de agua (no junto al título). Antes hubo una versión con
// franja de color arriba; se cambió en todas las páginas a ésta (la de
// Inicio). Colores: principales (amarillo, rojo, azul) en el primer renglón;
// secundarios (verde, morado, naranja) para el renglón de dinero de ventas.
const SOLID = {
  yellow: { card: "bg-my-yellow-light", title: "text-my-yellow-dark" },
  red: { card: "bg-my-red-light", title: "text-my-red-dark" },
  blue: { card: "bg-my-blue-light", title: "text-my-blue-dark" },
  pink: { card: "bg-my-pink-light", title: "text-my-pink-dark" },
  green: { card: "bg-my-green-light", title: "text-my-green-dark" },
  purple: { card: "bg-my-purple-light", title: "text-my-purple-dark" },
  orange: { card: "bg-my-orange-light", title: "text-my-orange-dark" },
} as const;

interface StatCardProps {
  color: keyof typeof SOLID;
  // Opcional: en Inicio las tarjetas van sin ícono.
  icon?: LucideIcon;
  title: string;
  // Contenido principal (número, monto o nombre). Si es largo se corta con
  // "…"; `valueTitle` lo muestra completo al pasar el mouse.
  value: React.ReactNode;
  valueTitle?: string;
  // Línea pequeña debajo del valor.
  hint?: React.ReactNode;
  loading?: boolean;
}

// Renglón de tarjetas de resumen. En celular es un carrusel de una fila que
// se desliza de lado (cada tarjeta al 80% del ancho para que se asome la
// siguiente) en vez de apilarlas; desde md, la cuadrícula de 3 columnas.
// El -mx-4/px-4 deja que el carrusel llegue a las orillas de la pantalla
// (las páginas tienen p-4). Es una clase y no un componente para poder
// usarla también en un motion.div.
export const STAT_ROW =
  "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 [scrollbar-width:none] *:w-[80%] *:shrink-0 *:snap-start md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:*:w-auto";

// Tarjeta de resumen ("highlight") de las páginas de lista: ícono + título,
// valor principal y subtítulo pequeño. Úsala en vez de armar el div a mano
// para que todas las páginas se vean igual.
export function StatCard({
  color,
  icon: Icon,
  title,
  value,
  valueTitle,
  hint,
  loading,
}: StatCardProps) {
  const tone = SOLID[color];
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl px-5 py-5 text-center",
        tone.card
      )}
    >
      {Icon && (
        <Icon
          aria-hidden
          strokeWidth={1.5}
          className={cn("pointer-events-none absolute -right-3 -bottom-4 h-24 w-24 -rotate-12 opacity-15", tone.title)}
        />
      )}
      <p className={cn("relative max-w-full truncate text-sm font-medium", tone.title)}>{title}</p>
      {loading ? (
        <>
          <Skeleton className="mt-2 mb-1.5 h-8 w-32 bg-black/10" />
          <Skeleton className="h-3 w-36 bg-black/10" />
        </>
      ) : (
        <>
          <Tip content={valueTitle} delay={300}>
            <p className="relative mt-1 max-w-full truncate text-3xl font-bold tracking-tight tabular-nums">
              {value}
            </p>
          </Tip>
          {hint && <p className="relative max-w-full truncate text-xs text-foreground/70">{hint}</p>}
        </>
      )}
    </div>
  );
}
