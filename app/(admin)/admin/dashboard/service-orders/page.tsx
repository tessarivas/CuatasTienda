"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, ClipboardList, Clock, PackageSearch, Plus, Search, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatCard, STAT_ROW } from "../_components/stat-card";
import { TableRowsSkeleton, ListRowsSkeleton } from "../_components/skeletons";
import { PAGE_SIZE_OPTIONS, TablePagination, usePagination } from "../_components/table-pagination";
import { SmoothTabs } from "../_components/home/sales-flow-card";
import { cn } from "@/lib/utils";
import { storeDateString } from "@/lib/store-time";
import { OrderDetailModal } from "./_components/order-detail-modal";
import { SupplyListDialog } from "./_components/supply-list-dialog";
import { OrderTags } from "./_components/order-tags";
import {
  type ApiServiceOrder,
  type OrderStage,
  formatPromised,
  isLate,
  orderRest,
  orderStage,
  orderTotal,
  promisedDay,
  supplierName,
} from "./service-order-utils";

type Tab = OrderStage | "todos";

const TABS: { value: Tab; label: string }[] = [
  { value: "EnProceso", label: "En proceso" },
  { value: "Listo", label: "Listos para recoger" },
  { value: "Entregado", label: "Entregados" },
  { value: "Cancelado", label: "Cancelados" },
  { value: "todos", label: "Todos" },
];

const money = (n: number) =>
  `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short" });

// Lo que se va a hacer, en una línea: "Instalación de Windows, 2 x Limpieza".
const servicesLine = (o: ApiServiceOrder) =>
  o.ServiceOrderItem.map((i) => (i.quantity > 1 ? `${i.quantity} x ${i.description}` : i.description)).join(", ");

// Por entregar: primero los que tienen fecha prometida (la más próxima o ya
// pasada arriba), luego los demás del más viejo al más nuevo.
function byPromise(a: ApiServiceOrder, b: ApiServiceOrder) {
  const pa = promisedDay(a);
  const pb = promisedDay(b);
  if (pa && pb && pa !== pb) return pa < pb ? -1 : 1;
  if (pa && !pb) return -1;
  if (!pa && pb) return 1;
  return a.createdAt.localeCompare(b.createdAt);
}

// Pedidos de servicio (#37): servicios por pedido (instalaciones,
// mantenimientos) que se registran con el cliente y se cobran al entregar.
// Los servicios rápidos (copias) se siguen vendiendo en la caja.
export default function ServiceOrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = React.useState<ApiServiceOrder[] | null>(null);
  const [tab, setTab] = React.useState<Tab>("EnProceso");
  const [search, setSearch] = React.useState("");
  const [selected, setSelected] = React.useState<ApiServiceOrder | null>(null);
  // "Lista para pedir": lo que hay que comprar para los pedidos.
  const [supplyOpen, setSupplyOpen] = React.useState(false);
  // Día de la tienda, calculado ya en el navegador (para "Atrasado").
  const [today, setToday] = React.useState("");

  React.useEffect(() => {
    setToday(storeDateString());
    const params = new URLSearchParams(window.location.search);
    // Enlaces viejos (?nuevo=1&servicio=) van a la página de nuevo pedido.
    if (params.get("nuevo") === "1") {
      const service = params.get("servicio");
      router.replace(`/admin/dashboard/service-orders/new${service ? `?servicio=${service}` : ""}`);
      return;
    }
    // ?ver={id}: recién guardado; se abre para imprimirlo de una vez.
    const viewId = Number(params.get("ver"));
    fetch("/api/service-orders")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: ApiServiceOrder[]) => {
        setOrders(data);
        const just = viewId ? data.find((o) => o.id === viewId) : undefined;
        if (just) setSelected(just);
        if (viewId) window.history.replaceState(null, "", window.location.pathname);
      })
      .catch(() => setOrders([]));
  }, [router]);

  const list = React.useMemo(() => orders ?? [], [orders]);
  const count = (stage: OrderStage) => list.filter((o) => orderStage(o) === stage).length;
  const pending = list.filter((o) => o.status === "PorEntregar");
  const late = today ? pending.filter((o) => isLate(o, today)) : [];
  const readyCount = count("Listo");

  const term = search.trim().toLowerCase();
  const visible = list
    .filter(
      (o) =>
        (tab === "todos" || orderStage(o) === tab) &&
        (!term ||
          o.folio.toLowerCase().includes(term) ||
          o.customerName.toLowerCase().includes(term) ||
          (o.customerPhone ?? "").includes(term) ||
          servicesLine(o).toLowerCase().includes(term))
    )
    .sort((a, b) =>
      tab === "EnProceso" || tab === "Listo" ? byPromise(a, b) : b.createdAt.localeCompare(a.createdAt)
    );
  const pagination = usePagination(visible, `${tab}|${term}`);

  // Reemplaza (o agrega al principio) el pedido que cambió.
  const upsert = (order: ApiServiceOrder) =>
    setOrders((prev) => {
      const current = prev ?? [];
      return current.some((o) => o.id === order.id)
        ? current.map((o) => (o.id === order.id ? order : o))
        : [order, ...current];
    });

  const isLoading = orders === null;
  const tabIndex = TABS.findIndex((t) => t.value === tab);
  const tabs = TABS.map((t, i) => {
    const n = t.value === "todos" ? list.length : count(t.value);
    return { days: i, label: isLoading || n === 0 || t.value === "todos" ? t.label : `${t.label} · ${n}` };
  });

  return (
    <>
      <div className="space-y-4 p-4">
        <h1 className="text-2xl font-bold">Pedidos de servicio</h1>

        <div className={STAT_ROW}>
          <StatCard
            color="yellow"
            icon={Clock}
            title="En proceso"
            value={count("EnProceso")}
            hint={late.length > 0 ? `${late.length} ${late.length === 1 ? "atrasado" : "atrasados"}` : "Se están trabajando"}
            loading={isLoading}
          />
          <StatCard
            color="red"
            icon={CheckCircle2}
            title="Listos para recoger"
            value={readyCount}
            hint={readyCount > 0 ? "Avísales por WhatsApp" : "Ninguno esperando"}
            loading={isLoading}
          />
          <StatCard
            color="blue"
            icon={Wallet}
            title="Por cobrar"
            value={money(pending.reduce((sum, o) => sum + orderRest(o), 0))}
            hint="Lo que falta, sin los anticipos"
            loading={isLoading}
          />
        </div>

        {/* Pestañas a la izquierda; búsqueda, "Lista para pedir" y "Nuevo
            pedido" a la derecha, en el mismo renglón (bajan en celular). */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="-mx-1 max-w-full overflow-x-auto px-1 [scrollbar-width:none]">
            <div className="w-max">
              <SmoothTabs
                value={tabIndex}
                onChange={(i) => setTab(TABS[i].value)}
                ranges={tabs}
                layoutId="service-orders-tab"
              />
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
            <div className="relative min-w-0 flex-1 lg:w-72 lg:flex-none">
              <Input
                placeholder="Buscar folio, cliente, teléfono o servicio..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <Search className="h-5 w-5 text-muted-foreground" />
              </div>
            </div>
            <Button
              variant="outline"
              className="cursor-pointer"
              disabled={isLoading}
              onClick={() => setSupplyOpen(true)}
            >
              <PackageSearch />
              Lista para pedir
            </Button>
            <Button className="cursor-pointer" asChild>
              <Link href="/admin/dashboard/service-orders/new">
                <Plus />
                Nuevo pedido
              </Link>
            </Button>
          </div>
        </div>

        {/* Computadora: tabla. Celular: tarjetas (la tabla obligaba a
            deslizar de lado para ver el estado). */}
        <div className="hidden overflow-hidden rounded-lg border md:block">
          <Table className="table-fixed text-center">
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="w-[10%] pl-4 text-center">Folio</TableHead>
                <TableHead className="w-[17%] text-center">Cliente</TableHead>
                <TableHead className="text-center">Servicios</TableHead>
                <TableHead className="w-[11%] text-center">Para el</TableHead>
                <TableHead className="w-[11%] text-center">Total</TableHead>
                <TableHead className="w-[11%] text-center">Resta</TableHead>
                <TableHead className="w-[17%] pr-4 text-center">Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRowsSkeleton rows={6} cells={["center", "text", "text", "center", "center", "center", "center"]} />
              ) : visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyOrders hasAny={list.length > 0} />
                  </TableCell>
                </TableRow>
              ) : (
                pagination.pageItems.map((o) => {
                  const day = promisedDay(o);
                  return (
                    <TableRow key={o.id} onClick={() => setSelected(o)} className="cursor-pointer">
                      <TableCell className="pl-4 font-mono">{o.folio}</TableCell>
                      <TableCell className="text-left">
                        <span className="block truncate font-medium">{o.customerName}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {o.customerPhone ?? shortDate(o.createdAt)}
                        </span>
                      </TableCell>
                      <TableCell className="text-left">
                        <span className="line-clamp-2 whitespace-normal">{servicesLine(o)}</span>
                        <span className="text-xs text-muted-foreground">{supplierName(o)}</span>
                      </TableCell>
                      <TableCell
                        className={cn(today && isLate(o, today) && "font-semibold text-my-red-dark")}
                      >
                        {day ? formatPromised(day) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">{money(orderTotal(o))}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {o.status === "PorEntregar" ? money(orderRest(o)) : ""}
                      </TableCell>
                      <TableCell className="pr-4">
                        <OrderTags order={o} today={today} className="justify-center" />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          {orders && <TablePagination {...pagination} sizeOptions={PAGE_SIZE_OPTIONS} />}
        </div>

        <div className="space-y-2 md:hidden">
          {isLoading ? (
            <ListRowsSkeleton rows={4} />
          ) : visible.length === 0 ? (
            <div className="rounded-lg border">
              <EmptyOrders hasAny={list.length > 0} />
            </div>
          ) : (
            <>
              {pagination.pageItems.map((o) => {
                const day = promisedDay(o);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setSelected(o)}
                    className="w-full cursor-pointer space-y-2 rounded-lg border p-3 text-left text-sm hover:bg-muted/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{o.customerName}</p>
                        <p className="font-mono text-xs text-muted-foreground">{o.folio}</p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">{money(orderTotal(o))}</span>
                    </div>
                    <p className="line-clamp-2 text-muted-foreground">{servicesLine(o)}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <OrderTags order={o} today={today} />
                      {day && (
                        <span
                          className={cn(
                            "text-xs",
                            today && isLate(o, today) ? "font-semibold text-my-red-dark" : "text-muted-foreground"
                          )}
                        >
                          Para el {formatPromised(day)}
                        </span>
                      )}
                      {o.status === "PorEntregar" && orderRest(o) > 0 && (
                        <span className="ml-auto text-xs text-muted-foreground">Resta {money(orderRest(o))}</span>
                      )}
                    </div>
                  </button>
                );
              })}
              <TablePagination {...pagination} className="flex flex-col items-center gap-3 pt-2" />
            </>
          )}
        </div>
      </div>

      <SupplyListDialog open={supplyOpen} onClose={() => setSupplyOpen(false)} orders={list} />
      <OrderDetailModal
        order={selected}
        today={today}
        onClose={() => setSelected(null)}
        onEdit={(order) => router.push(`/admin/dashboard/service-orders/new?editar=${order.id}`)}
        onChanged={(order) => {
          upsert(order);
          setSelected(order);
        }}
      />
    </>
  );
}

function EmptyOrders({ hasAny }: { hasAny: boolean }) {
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <div className="mb-4 rounded-full bg-muted p-6">
        <ClipboardList className="h-10 w-10 text-muted-foreground" />
      </div>
      <p className="font-medium text-muted-foreground">
        {hasAny ? "Ningún pedido aquí" : "Todavía no hay pedidos de servicio"}
      </p>
      {!hasAny && (
        <p className="text-xs text-muted-foreground">Usa &quot;Nuevo pedido&quot; para registrar uno</p>
      )}
    </div>
  );
}
