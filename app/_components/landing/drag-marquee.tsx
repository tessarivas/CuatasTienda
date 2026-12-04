"use client";

import * as React from "react";
import { motion, useAnimationFrame, useMotionValue, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

// Fila que corre sola de derecha a izquierda, sin fin, y que además se puede
// agarrar y arrastrar (manita con el mouse, el dedo en celular) para no tener
// que esperar a que pase todo. Se detiene mientras el cursor está encima o
// mientras se arrastra; al soltar sigue corriendo desde ahí.
//
// La lista va dos veces seguidas: al recorrer una copia completa se regresa
// exactamente ese ancho y el salto no se nota (también al arrastrar hacia
// cualquier lado). Quien pidió menos movimiento en su sistema la ve quieta y
// la desliza a mano (scroll normal). Usada por "Tú traes la idea" y por los
// productos del colectivo.
export function DragMarquee<T>({
  items,
  renderItem,
  speed,
  className,
  trackClassName,
}: {
  items: T[];
  // `clone`: es la segunda copia (va con aria-hidden y sin texto alternativo).
  renderItem: (item: T, index: number, clone: boolean) => React.ReactNode;
  // Píxeles por segundo.
  speed: number;
  className?: string;
  trackClassName?: string;
}) {
  const reduce = useReducedMotion();
  const track = React.useRef<HTMLDivElement>(null);
  const hovering = React.useRef(false);
  const drag = React.useRef<{ pointerId: number; lastX: number; moved: number } | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const x = useMotionValue(0);

  // Mantiene x dentro de una copia: (-half, 0].
  const wrap = (value: number) => {
    const half = (track.current?.scrollWidth ?? 0) / 2;
    if (half <= 0) return value;
    let v = value % half;
    if (v > 0) v -= half;
    return v;
  };

  useAnimationFrame((_, delta) => {
    if (reduce || hovering.current || drag.current || !track.current) return;
    x.set(wrap(x.get() - (speed * delta) / 1000));
  });

  const onPointerDown = (e: React.PointerEvent) => {
    if (reduce || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { pointerId: e.pointerId, lastX: e.clientX, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.lastX;
    d.lastX = e.clientX;
    d.moved += Math.abs(dx);
    x.set(wrap(x.get() + dx));
  };
  const endDrag = (e: React.PointerEvent) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    // Con el dedo no hay "hover": al soltar vuelve a correr.
    if (e.pointerType !== "mouse") hovering.current = false;
  };

  if (reduce) {
    return (
      <div className={cn("overflow-x-auto [scrollbar-width:none]", className)}>
        <div className={cn("flex w-max", trackClassName)}>{items.map((item, i) => renderItem(item, i, false))}</div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        // pan-y: en celular el arrastre de lado mueve la fila y el de arriba
        // abajo sigue moviendo la página.
        "touch-pan-y overflow-hidden select-none",
        dragging ? "cursor-grabbing" : "cursor-grab",
        className
      )}
      onPointerEnter={(e) => e.pointerType === "mouse" && (hovering.current = true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && (hovering.current = false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      // Que el navegador no arrastre la imagen como archivo.
      onDragStart={(e) => e.preventDefault()}
    >
      <motion.div ref={track} style={{ x }} className={cn("flex w-max", trackClassName)}>
        {items.map((item, i) => renderItem(item, i, false))}
        {items.map((item, i) => renderItem(item, i, true))}
      </motion.div>
    </div>
  );
}
