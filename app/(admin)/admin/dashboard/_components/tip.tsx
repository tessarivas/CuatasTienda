"use client";

import * as React from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// Tooltip de la casa (negro, el de la Caja) en lugar del `title` del
// navegador, que se veía gris y distinto en cada sistema. Sin `content` no
// pone nada. `wrap` envuelve al hijo en un <span>: hace falta cuando el hijo
// puede estar deshabilitado (un botón deshabilitado no recibe el mouse) o no
// acepta ref. `delay` en ms; los nombres cortados con "…" usan uno corto para
// que no salgan al pasar el mouse de largo por una lista.
export function Tip({
  content,
  children,
  side = "top",
  delay = 0,
  wrap = false,
}: {
  content?: React.ReactNode;
  children: React.ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  delay?: number;
  wrap?: boolean;
}) {
  if (!content) return children;
  return (
    <Tooltip delayDuration={delay}>
      <TooltipTrigger asChild>
        {wrap ? (
          <span tabIndex={0} className="inline-flex">
            {children}
          </span>
        ) : (
          children
        )}
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-72">
        {content}
      </TooltipContent>
    </Tooltip>
  );
}
