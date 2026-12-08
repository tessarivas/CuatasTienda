"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Banknote,
  Clock,
  FileDown,
  Landmark,
  Loader2,
  Receipt,
  Search,
  Trophy,
  Wallet,
} from "lucide-react";
import { StatCard, STAT_ROW } from "../_components/stat-card";
import { TableRowsSkeleton } from "../_components/skeletons";
import { PAGE_SIZE_OPTIONS, TablePagination, usePagination } from "../_components/table-pagination";
import { SaleDetailModal } from "./_components/sale-detail-modal";
import { type CancelSaleResult } from "./_components/cancel-sale-dialog";
import { DashboardContext } from "../layout";
import { useTodayLabel } from "@/hooks/use-today-label";
import {
  type ApiSaleRow,
  cancelledAmount,
  formatMoney,
  formatSaleDate,
  methodLabel,
  saleArticles,
  saleCustomer,
  saleOrigin,
  saleSource,
} from "./sales-utils";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Tip } from "../_components/tip";

type Period = "hoy" | "ayer" | "semana" | "mes" | "rango";
type MethodFilter = "todos" | "Efectivo" | "Tarjeta" | "Transferencia" | "Abonos";
type OriginFilter = "todos" | "caja" | "apartados";

// Nombre del periodo para el encabezado del PDF.
const PERIOD_TITLE: Record<Period, string> = {
  hoy: "Hoy",
  ayer: "Ayer",
  semana: "Esta semana",
  mes: "Este mes",
  rango: "Rango personalizado",
};

const PERIOD_LABEL: Record<Period, string> = {
  hoy: "de hoy",
  ayer: "de ayer",
  semana: "de la semana",
  mes: "del mes",
  rango: "del periodo",
};


// "YYYY-MM-DD" de un <input type="date"> → medianoche local.
const parseDateInput = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toDateInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// Rango [from, to) en la hora local de quien ve la página (la de la tienda).
function periodRange(period: Period, rangeFrom: string, rangeTo: string) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const addDays = (d: Date, n: number) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  switch (period) {
    case "hoy":
      return { from: today, to: addDays(today, 1) };
    case "ayer":
      return { from: addDays(today, -1), to: today };
    case "semana": {
      // Semana de lunes a domingo.
      const monday = addDays(today, -((today.getDay() + 6) % 7));
      return { from: monday, to: addDays(monday, 7) };
    }
    case "mes":
      return {
        from: new Date(today.getFullYear(), today.getMonth(), 1),
        to: new Date(today.getFullYear(), today.getMonth() + 1, 1),
      };
    case "rango": {
      const from = parseDateInput(rangeFrom);
      const to = addDays(parseDateInput(rangeTo), 1); // incluye el día final
      return { from, to };
    }
  }
}

export default function SalesHistoryPage() {
  const todayLabel = useTodayLabel();
  const { setProducts } = React.useContext(DashboardContext);
  const [period, setPeriod] = React.useState<Period>("hoy");
  const [rangeFrom, setRangeFrom] = React.useState(() => toDateInput(new Date()));
  const [rangeTo, setRangeTo] = React.useState(() => toDateInput(new Date()));
  const [searchTerm, setSearchTerm] = React.useState("");
  const [methodFilter, setMethodFilter] = React.useState<MethodFilter>("todos");
  const [originFilter, setOriginFilter] = React.useState<OriginFilter>("todos");
  const [sales, setSales] = React.useState<ApiSaleRow[] | null>(null);
  const [selectedSale, setSelectedSale] = React.useState<ApiSaleRow | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);

  const rangeIsValid =
    period !== "rango" || (!!rangeFrom && !!rangeTo && rangeFrom <= rangeTo);

  React.useEffect(() => {
    if (!rangeIsValid) return;
    const { from, to } = periodRange(period, rangeFrom, rangeTo);
    let cancelled = false;
    setSales(null);
    (async () => {
      try {
        const res = await fetch(
          `/api/sales?from=${from.toISOString()}&to=${to.toISOString()}`
        );
        if (!res.ok) throw new Error();
        const data: ApiSaleRow[] = await res.json();
        if (!cancelled) setSales(data);
      } catch {
        if (!cancelled) setSales([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [period, rangeFrom, rangeTo, rangeIsValid]);

  // Las tarjetas resumen el periodo completo; método, origen y búsqueda
  // sólo filtran la tabla. Las canceladas completas se ven en la tabla pero
  // no cuentan en nada (tarjetas ni PDF).
  const allSales = sales ?? [];
  const periodSales = allSales.filter((s) => !s.cancelledAt);
  const totalSold = periodSales.reduce((sum, s) => sum + Number(s.total), 0);
  // Dinero por destino: efectivo en caja, banco (tarjeta + transferencia) y
  // apartados liquidados con el saldo del cliente (paymentMethod null).
  const moneyBy = { efectivo: 0, banco: 0, apartados: 0 };
  for (const s of periodSales) {
    const total = Number(s.total);
    if (s.paymentMethod === "Efectivo") moneyBy.efectivo += total;
    else if (s.paymentMethod === null) moneyBy.apartados += total;
    else moneyBy.banco += total;
  }

  // Producto más vendido del periodo, por piezas.
  const topProduct = (() => {
    const units = new Map<number, { title: string; units: number }>();
    for (const s of periodSales) {
      for (const item of s.SaleItem) {
        const prev = units.get(item.Product.id);
        units.set(item.Product.id, {
          title: item.Product.title,
          units: (prev?.units ?? 0) + item.quantity,
        });
      }
    }
    let best: { title: string; units: number } | null = null;
    for (const entry of units.values()) {
      if (!best || entry.units > best.units) best = entry;
    }
    return best;
  })();

  const term = searchTerm.trim().toLowerCase();
  const visibleSales = allSales.filter((s) => {
    const matchesMethod =
      methodFilter === "todos" || methodLabel(s.paymentMethod) === methodFilter;
    const matchesOrigin =
      originFilter === "todos" ||
      (originFilter === "caja" ? s.Client === null : s.Client !== null);
    const matchesSearch =
      !term ||
      saleCustomer(s).toLowerCase().includes(term) ||
      (s.folio ?? "").toLowerCase().includes(term) ||
      s.SaleItem.some((i) => i.Product.title.toLowerCase().includes(term)) ||
      s.SaleCancellation.some((c) =>
        c.Items.some((i) => i.Product.title.toLowerCase().includes(term))
      );
    return matchesMethod && matchesOrigin && matchesSearch;
  });
  // 10 por página, como Inventario; regresa a la 1 al cambiar periodo,
  // búsqueda o filtros. El PDF y las tarjetas siguen usando todas las
  // ventas filtradas, no sólo la página.
  const pagination = usePagination(
    visibleSales,
    [period, rangeFrom, rangeTo, searchTerm, methodFilter, originFilter].join("|")
  );

  const isLoading = sales === null && rangeIsValid;

  // PDF con las ventas que muestra la tabla (filtros incluidos).
  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const { from, to } = periodRange(period, rangeFrom, rangeTo);
      const lastDay = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
      const filters: string[] = [];
      if (methodFilter !== "todos") filters.push(`Método: ${methodFilter}`);
      if (originFilter !== "todos")
        filters.push(originFilter === "caja" ? "Sólo caja" : "Sólo apartados");
      if (term) filters.push(`Búsqueda: "${searchTerm.trim()}"`);
      const { exportSalesHistoryPdf } = await import("@/lib/pdf/sales-history-report");
      await exportSalesHistoryPdf({
        periodLabel: PERIOD_TITLE[period],
        from: toDateInput(from),
        to: toDateInput(lastDay),
        filters,
        sales: visibleSales.filter((s) => !s.cancelledAt).map((s) => ({
          folio: s.folio,
          date: s.date,
          origin: saleOrigin(s),
          products: s.SaleItem.map((i) => `${i.quantity}x ${i.Product.title}`).join(", "),
          method: methodLabel(s.paymentMethod),
          total: Number(s.total),
        })),
      });
    } catch (err) {
      console.error("Exportar historial de ventas falló", err);
      toast.error("No se pudo generar el reporte");
    } finally {
      setIsExporting(false);
    }
  };

  // Venta cancelada (toda o algunas piezas): la tabla y las tarjetas se
  // recalculan con lo que quedó, y las piezas regresan al inventario de la
  // caja sin recargar todo. Cancelada completa, queda con su etiqueta.
  const handleSaleCancelled = ({ sale, returned }: CancelSaleResult) => {
    setSales((prev) => (prev ? prev.map((s) => (s.id === sale.id ? sale : s)) : prev));
    setSelectedSale(sale);
    setProducts((prev) =>
      prev.map((product) => {
        const back = returned.find((r) => String(r.productId) === product.id);
        if (!back || back.type === "SERVICE") return product;
        return {
          ...product,
          quantity: product.quantity + back.quantity,
          status: product.status === "Vendido" ? ("Disponible" as const) : product.status,
        };
      })
    );
  };

  return (
    <>
      <div className="p-4 space-y-4">
        <h1 className="text-2xl font-bold">Historial de Ventas {todayLabel}</h1>

        {/* Highlights (StatCard): arriba el resumen del periodo en los colores
            principales (amarillo, rojo, azul); abajo el dinero por destino en
            los secundarios (verde, morado, naranja). */}
        <div className={STAT_ROW}>
          <StatCard
            color="yellow"
            icon={Receipt}
            title={`Ventas ${PERIOD_LABEL[period]}`}
            value={periodSales.length}
            hint="Caja y apartados liquidados"
            loading={isLoading}
          />
          <StatCard
            color="red"
            icon={Wallet}
            title="Total vendido"
            value={formatMoney(totalSold)}
            hint="Suma de todas las ventas"
            loading={isLoading}
          />
          <StatCard
            color="blue"
            icon={Trophy}
            title={`Más vendido ${PERIOD_LABEL[period]}`}
            value={topProduct?.title ?? "Sin ventas"}
            valueTitle={topProduct?.title}
            hint={
              topProduct
                ? `${topProduct.units} ${topProduct.units === 1 ? "pieza" : "piezas"}`
                : "Todavía no hay ventas"
            }
            loading={isLoading}
          />
        </div>
        <div className={STAT_ROW}>
          <StatCard
            color="green"
            icon={Banknote}
            title="Efectivo"
            value={formatMoney(moneyBy.efectivo)}
            hint="En caja"
            loading={isLoading}
          />
          <StatCard
            color="purple"
            icon={Landmark}
            title="Banco"
            value={formatMoney(moneyBy.banco)}
            hint="Tarjeta y transferencia"
            loading={isLoading}
          />
          <StatCard
            color="orange"
            icon={Clock}
            title="Apartados"
            value={formatMoney(moneyBy.apartados)}
            hint="Liquidados con saldo"
            loading={isLoading}
          />
        </div>

        {/* Búsqueda, periodo y filtros junto a la tabla (antes la búsqueda y
            el periodo iban arriba, junto al título). En celular: la búsqueda
            a lo ancho y lo demás en pares (periodo + método, origen +
            Exportar); las fechas del rango, a lo ancho. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 sm:w-64">
            <Input
              placeholder="Buscar folio, producto o cliente..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-muted-foreground" />
            </div>
          </div>
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger className="w-full cursor-pointer sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hoy">Hoy</SelectItem>
              <SelectItem value="ayer">Ayer</SelectItem>
              <SelectItem value="semana">Esta semana</SelectItem>
              <SelectItem value="mes">Este mes</SelectItem>
              <SelectItem value="rango">Rango personalizado</SelectItem>
            </SelectContent>
          </Select>
          {period === "rango" && (
            <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
              <Input
                type="date"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
                className="min-w-0 flex-1 sm:w-40 sm:flex-none"
                aria-label="Desde"
              />
              <span className="text-sm text-muted-foreground">a</span>
              <Input
                type="date"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
                className="min-w-0 flex-1 sm:w-40 sm:flex-none"
                aria-label="Hasta"
              />
            </div>
          )}
          <Select
            value={methodFilter}
            onValueChange={(v) => setMethodFilter(v as MethodFilter)}
          >
            <SelectTrigger className="w-full cursor-pointer sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los métodos</SelectItem>
              <SelectItem value="Efectivo">Efectivo</SelectItem>
              <SelectItem value="Tarjeta">Tarjeta</SelectItem>
              <SelectItem value="Transferencia">Transferencia</SelectItem>
              <SelectItem value="Abonos">Abonos (apartados)</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={originFilter}
            onValueChange={(v) => setOriginFilter(v as OriginFilter)}
          >
            <SelectTrigger className="w-full cursor-pointer sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Caja y apartados</SelectItem>
              <SelectItem value="caja">Sólo caja</SelectItem>
              <SelectItem value="apartados">Sólo apartados</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="w-full cursor-pointer sm:ml-auto sm:w-auto"
            disabled={isLoading || !rangeIsValid || isExporting}
            onClick={handleExport}
          >
            {isExporting ? <Loader2 className="animate-spin" /> : <FileDown />}
            {isExporting ? "Generando PDF..." : "Exportar"}
          </Button>
        </div>

        <div className="border rounded-lg overflow-hidden">
          {/* Sin folio (se busca y se ve en el detalle): el espacio es para
              saber qué se vendió sin abrir cada venta. table-fixed con
              min-w para que en celular la tabla se deslice en vez de
              encimar columnas. */}
          <Table className="min-w-[54rem] table-fixed text-center">
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="w-[15%] pl-4 text-center">Fecha y hora</TableHead>
                <TableHead className="text-center">Artículos</TableHead>
                <TableHead className="w-[12%] text-center">Origen</TableHead>
                <TableHead className="w-[15%] text-center">Cliente</TableHead>
                <TableHead className="w-[11%] text-center">Método</TableHead>
                <TableHead className="w-[14%] pr-4 text-center">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!rangeIsValid ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    La fecha final debe ser igual o posterior a la inicial.
                  </TableCell>
                </TableRow>
              ) : isLoading ? (
                <TableRowsSkeleton
                  rows={8}
                  cells={["text", "text", "text", "text", "text", "end"]}
                />
              ) : visibleSales.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12">
                    <div className="flex flex-col items-center text-center">
                      <div className="rounded-full bg-muted p-6 mb-4">
                        <Receipt className="h-10 w-10 text-muted-foreground" />
                      </div>
                      <p className="font-medium text-muted-foreground">
                        {periodSales.length === 0
                          ? `No hay ventas ${PERIOD_LABEL[period]}`
                          : "Ninguna venta coincide con los filtros"}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                pagination.pageItems.map((sale) => (
                  <TableRow
                    key={sale.id}
                    onClick={() => setSelectedSale(sale)}
                    className="cursor-pointer"
                  >
                    <TableCell className="pl-4">{formatSaleDate(sale.date)}</TableCell>
                    <TableCell>
                      {/* Hasta dos renglones; el texto completo al pasar el
                          mouse. Cancelada: lo que tenía, tachado. */}
                      <Tip content={saleArticles(sale)} delay={300}>
                        <span
                          className={cn(
                            "line-clamp-2 whitespace-normal",
                            sale.cancelledAt && "text-muted-foreground line-through"
                          )}
                        >
                          {saleArticles(sale)}
                        </span>
                      </Tip>
                    </TableCell>
                    <TableCell className="truncate">{saleSource(sale)}</TableCell>
                    <TableCell>
                      <Tip content={saleCustomer(sale)} delay={300}>
                        <span className="block truncate">{saleCustomer(sale)}</span>
                      </Tip>
                    </TableCell>
                    <TableCell>{methodLabel(sale.paymentMethod)}</TableCell>
                    <TableCell className="pr-4 text-center font-semibold tabular-nums">
                      {sale.cancelledAt ? (
                        // Cancelada completa: lo que se había cobrado, tachado.
                        <span className="inline-flex items-center gap-2">
                          <span className="text-muted-foreground line-through">
                            {formatMoney(cancelledAmount(sale))}
                          </span>
                          <span className="rounded bg-my-red-light px-1.5 py-px text-xs font-semibold text-my-red-dark">
                            Cancelada
                          </span>
                        </span>
                      ) : (
                        formatMoney(Number(sale.total))
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {sales && <TablePagination {...pagination} sizeOptions={PAGE_SIZE_OPTIONS} />}
        </div>
      </div>

      <SaleDetailModal
        sale={selectedSale}
        onClose={() => setSelectedSale(null)}
        onCancelled={handleSaleCancelled}
      />
    </>
  );
}
