"use client";

import * as React from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Ícono "i" de ayuda junto a un campo. Se abre al pasar el mouse (como un
// tooltip) y también al tocarlo, porque en el celular o la tablet no hay
// "pasar el mouse" y un Tooltip de Radix ahí nunca se abre.
export function InfoTip({
  children,
  label = "Más información",
  side = "top",
  className,
}: {
  children: React.ReactNode;
  label?: string;
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onClick={(e) => {
            // Que no active el label o la tarjeta que lo contiene.
            e.preventDefault();
            e.stopPropagation();
            setOpen((v) => !v);
          }}
          className={cn(
            "inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground hover:text-foreground",
            className
          )}
        >
          <Info className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        className="w-72 text-xs leading-relaxed"
        // Que abrirlo con el mouse no le quite el foco al campo que se edita.
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
