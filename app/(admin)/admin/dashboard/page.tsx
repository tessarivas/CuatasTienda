"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Clock,
  ClipboardList,
  Lock,
  type LucideIcon,
  Package,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { StatCard, STAT_ROW } from "./_components/stat-card";
import { SalesFlowCard } from "./_components/home/sales-flow-card";
import { PendingCard } from "./_components/home/pending-card";
import { ActivityCard } from "./_components/home/activity-card";
import { CuatasSalesCard } from "./_components/home/cuatas-sales-card";
import { HomeSkeleton } from "./_components/home/home-skeleton";
import { type DashboardData, money } from "./_components/home/types";

// Saludo y fecha según la hora de quien ve la página (la de la tienda). Se
// calculan después de montar, como useTodayLabel, para no chocar con el
// render del servidor (UTC).
function useGreeting() {
  const [greeting, setGreeting] = React.useState({ hello: "Hola", date: "" });
  React.useEffect(() => {
    const now = new Date();
    const hour = now.getHours();
    const date = now.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
    setGreeting({
      hello: hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches",
      date: date.charAt(0).toUpperCase() + date.slice(1),
    });
  }, []);
  return greeting;
}

// Atajos a las otras secciones (como en el menú), para cuando el menú está
// escondido: círculo con ícono y su nombre abajo. "Nueva venta" va en negro,
// es la acción principal.
const SHORTCUTS: { label: string; href: string; icon: LucideIcon; primary?: boolean }[] = [
  { label: "Nueva venta", href: "/admin/dashboard/pos", icon: ShoppingCart, primary: true },
  { label: "Corte de caja", href: "/admin/dashboard/cash-closing", icon: Lock },
  { label: "Ventas", href: "/admin/dashboard/sales", icon: Receipt },
  { label: "Apartados", href: "/admin/dashboard/clients", icon: ClipboardList },
  { label: "Pedidos", href: "/admin/dashboard/service-orders?nuevo=1", icon: Wrench },
  { label: "Inventario", href: "/admin/dashboard/inventory", icon: Package },
];

function Shortcuts() {
  return (
    <nav aria-label="Atajos" className="grid grid-cols-3 gap-x-2 gap-y-3 sm:flex sm:gap-5">
      {SHORTCUTS.map(({ label, href, icon: Icon, primary }) => (
        <Link
          key={href}
          href={href}
          className="group flex cursor-pointer flex-col items-center gap-1.5 text-center"
        >
          <span
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-full transition-colors",
              primary
                ? "bg-foreground text-background group-hover:bg-foreground/85"
                : "bg-muted text-foreground group-hover:bg-muted-foreground/20"
            )}
          >
            <Icon className="h-5 w-5" />
          </span>
          <span className="text-xs leading-tight font-medium sm:max-w-20">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

// Entrada escalonada de las secciones.
const fadeUp = (i: number) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, delay: i * 0.06 },
});

export default function DashboardHome() {
  const { hello, date } = useGreeting();
  const [name, setName] = React.useState("");
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    fetch("/api/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((me: { name?: string } | null) => setName(me?.name?.trim() ?? ""))
      .catch(() => {});
    fetch("/api/dashboard")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  // Nombre del mes en curso para la tarjeta "Ventas del mes".
  const monthName = data
    ? new Date(`${data.today}T12:00:00`).toLocaleDateString("es-MX", { month: "long" })
    : "";

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-bold">
            {hello}
            {name && `, ${name}`}
          </h1>
          <p className="text-sm text-muted-foreground">
            {date ? `${date}. Esto es lo que pasa hoy en la tienda.` : " "}
          </p>
        </div>
        <div className="lg:ml-auto">
          <Shortcuts />
        </div>
      </div>

      {failed ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No se pudo cargar el inicio. Recarga la página para intentar de nuevo.
        </p>
      ) : !data ? (
        <HomeSkeleton />
      ) : (
        <>
          {/* Arriba: las tres tarjetas de resumen apiladas (todas del mismo
              color, sin franja ni ícono) y, a su derecha, la
              gráfica de ventas; las dos columnas miden lo mismo. Las tres
              filas se reparten el alto en partes iguales pero nunca menos que
              su contenido (con grid-rows-3 la última se salía por abajo), y
              la gráfica se estira (h-full) si las tarjetas resultan más altas. */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <motion.div
              className={cn(STAT_ROW, "lg:grid-cols-1 lg:grid-rows-[repeat(3,minmax(min-content,1fr))]")}
              {...fadeUp(0)}
            >
              <StatCard
                color="yellow"
                icon={TrendingUp}
                title="Ventas del mes"
                value={money(data.sales.monthTotal)}
                hint={`${data.sales.monthCount} ${data.sales.monthCount === 1 ? "venta" : "ventas"} en ${monthName}`}
              />
              <StatCard
                color="red"
                icon={Clock}
                title="Apartados activos"
                value={`${data.reservations.pieces} ${data.reservations.pieces === 1 ? "pieza" : "piezas"}`}
                hint={`${money(data.reservations.owed)} por cobrar a ${data.reservations.clients} ${
                  data.reservations.clients === 1 ? "cliente" : "clientes"
                }`}
              />
              <StatCard
                color="blue"
                icon={Package}
                title="En tienda"
                value={`${data.inventory.availablePieces} ${data.inventory.availablePieces === 1 ? "pieza" : "piezas"}`}
                hint={`${data.inventory.availableProducts} ${
                  data.inventory.availableProducts === 1 ? "producto" : "productos"
                } con unidades libres`}
              />
            </motion.div>
            <motion.div className="lg:col-span-2 [&>[data-slot=card]]:h-full" {...fadeUp(1)}>
              <SalesFlowCard
                series={data.series}
                todayHours={data.todayHours}
                yesterdayTotal={data.sales.yesterdayTotal}
              />
            </motion.div>
          </div>

          {/* Abajo: pendientes, ventas de Cuatas e historial, los tres del mismo
              alto (fijo en pantallas grandes); lo que no cabe scrollea dentro
              de cada tarjeta, como el historial del cliente. */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 lg:grid-rows-[28rem]">
            <motion.div className="min-h-0" {...fadeUp(2)}>
              <PendingCard pending={data.pending} />
            </motion.div>
            <motion.div className="min-h-0" {...fadeUp(3)}>
              <CuatasSalesCard cuatas={data.cuatas} />
            </motion.div>
            <motion.div className="min-h-0" {...fadeUp(4)}>
              <ActivityCard activity={data.activity} />
            </motion.div>
          </div>
        </>
      )}
    </div>
  );
}
