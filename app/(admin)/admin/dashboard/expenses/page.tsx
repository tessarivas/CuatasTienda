"use client";

import * as React from "react";
import Link from "next/link";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Banknote,
  FileDown,
  Loader2,
  PackagePlus,
  Paperclip,
  Receipt,
  Search,
  Wallet,
} from "lucide-react";
import { DashboardContext } from "../layout";
import { StatCard, STAT_ROW } from "../_components/stat-card";
import { TableRowsSkeleton } from "../_components/skeletons";
import { PAGE_SIZE_OPTIONS, TablePagination, usePagination } from "../_components/table-pagination";
import { formatMoney } from "../sales/sales-utils";
import { ExpenseDetailModal } from "./_components/expense-detail-modal";
import {
  type ApiExpense,
  expenseSummary,
  formatExpenseDate,
  inventoryPieces,
} from "./expense-utils";
import {
  CATEGORY_LABEL,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  SOURCE_LABEL,
  type ExpenseCategory,
  type ExpenseSource,
} from "@/lib/expenses";
import { storeDateString } from "@/lib/store-time";
import { normalizeProducts, type ApiProduct } from "@/lib/products/normalize";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Period = "hoy" | "semana" | "mes" | "mes-pasado" | "rango";

const PERIOD_TITLE: Record<Period, string> = {
  hoy: "Hoy",
  semana: "Esta semana",
  mes: "Este mes",
  "mes-pasado": "Mes pasado",
  rango: "Rango personalizado",
};
const PERIOD_LABEL: Record<Period, string> = {
  hoy: "de hoy",
  semana: "de la semana",
  mes: "del mes",
  "mes-pasado": "del mes pasado",
  rango: "del periodo",
};

// Aritmética de días sobre "YYYY-MM-DD" (en UTC para no depender de la zona
// del navegador; las fechas ya son días de la tienda).
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const fromYmd = (s: string) => new Date(`${s}T00:00:00.000Z`);
const addDays = (s: string, n: number) => {
  const d = fromYmd(s);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
};

// Días de la tienda [from, to], ambos inclusive (como pide /api/expenses).
function periodRange(period: Period, rangeFrom: string, rangeTo: string) {
  const today = storeDateString();
  const [y, m] = today.split("-").map(Number);
  switch (period) {
    case "hoy":
      return { from: today, to: today };
    case "semana": {
      const dow = fromYmd(today).getUTCDay(); // 0 = domingo
      const monday = addDays(today, -((dow + 6) % 7));
      return { from: monday, to: addDays(monday, 6) };
    }
    case "mes":
      return { from: ymd(new Date(Date.UTC(y, m - 1, 1))), to: ymd(new Date(Date.UTC(y, m, 0))) };
    case "mes-pasado":
      return { from: ymd(new Date(Date.UTC(y, m - 2, 1))), to: ymd(new Date(Date.UTC(y, m - 1, 0))) };
    case "rango":
      return { from: rangeFrom, to: rangeTo };
  }
}

export default function ExpensesPage() {
  const { setProducts } = React.useContext(DashboardContext);

  const [period, setPeriod] = React.useState<Period>("mes");
  const [rangeFrom, setRangeFrom] = React.useState(() => storeDateString());
  const [rangeTo, setRangeTo] = React.useState(() => storeDateString());
  const [expenses, setExpenses] = React.useState<ApiExpense[] | null>(null);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<"todas" | ExpenseCategory>("todas");
  const [sourceFilter, setSourceFilter] = React.useState<"todos" | ExpenseSource>("todos");
  const [selected, setSelected] = React.useState<ApiExpense | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);

  const rangeIsValid = period !== "rango" || (!!rangeFrom && !!rangeTo && rangeFrom <= rangeTo);

  React.useEffect(() => {
    if (!rangeIsValid) return;
    const { from, to } = periodRange(period, rangeFrom, rangeTo);
    let ignore = false;
    setExpenses(null);
    fetch(`/api/expenses?from=${from}&to=${to}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).error);
        return res.json();
      })
      .then((data: ApiExpense[]) => {
        if (!ignore) setExpenses(data);
      })
      .catch(() => {
        if (!ignore) {
          setExpenses([]);
          toast.error("No se pudieron cargar los gastos");
        }
      });
    return () => {
      ignore = true;
    };
  }, [period, rangeFrom, rangeTo, rangeIsValid]);

  // Las tarjetas resumen el periodo completo (sin los anulados); categoría,
  // "pagado con" y búsqueda sólo filtran la tabla.
  const all = expenses ?? [];
  const active = all.filter((e) => !e.cancelledAt);
  const totalSpent = active.reduce((sum, e) => sum + Number(e.total), 0);
  const merchandise = active.filter((e) => e.category === "Mercancia");
  const merchandiseTotal = merchandise.reduce((sum, e) => sum + Number(e.total), 0);
  const piecesIn = active.reduce((sum, e) => sum + inventoryPieces(e), 0);
  const fromCaja = active
    .filter((e) => e.source === "Caja")
    .reduce((sum, e) => sum + Number(e.total), 0);

  const q = searchTerm.trim().toLowerCase();
  const visible = all.filter(
    (e) =>
      (categoryFilter === "todas" || e.category === categoryFilter) &&
      (sourceFilter === "todos" || e.source === sourceFilter) &&
      (!q ||
        (e.vendor ?? "").toLowerCase().includes(q) ||
        (e.invoiceFolio ?? "").toLowerCase().includes(q) ||
        expenseSummary(e).toLowerCase().includes(q))
  );

  const pagination = usePagination(
    visible,
    [period, rangeFrom, rangeTo, searchTerm, categoryFilter, sourceFilter].join("|")
  );
  const isLoading = expenses === null && rangeIsValid;

  const reloadProducts = async () => {
    try {
      const res = await fetch("/api/products?include=all");
      if (!res.ok) return;
      const data: ApiProduct[] = await res.json();
      setProducts(normalizeProducts(data));
    } catch (error) {
      console.error("Error recargando productos", error);
    }
  };

  const replaceExpense = (updated: ApiExpense) => {
    setExpenses((prev) => (prev ? prev.map((e) => (e.id === updated.id ? updated : e)) : prev));
    setSelected(updated);
  };

  const handleExport = async () => {
    const { from, to } = periodRange(period, rangeFrom, rangeTo);
    const filters = [
      categoryFilter !== "todas" ? CATEGORY_LABEL[categoryFilter] : null,
      sourceFilter !== "todos" ? SOURCE_LABEL[sourceFilter] : null,
      q ? `Búsqueda "${searchTerm.trim()}"` : null,
    ].filter((f): f is string => !!f);
    setIsExporting(true);
    try {
      const { exportExpensesPdf } = await import("@/lib/pdf/expenses-report");
      await exportExpensesPdf({
        periodLabel: PERIOD_TITLE[period],
        from,
        to,
        filters,
        expenses: visible
          .filter((e) => !e.cancelledAt)
          .map((e) => ({
            date: e.date.slice(0, 10),
            vendor: e.vendor ?? "Sin nombre",
            invoiceFolio: e.invoiceFolio ?? "Sin factura",
            category: CATEGORY_LABEL[e.category],
            source: SOURCE_LABEL[e.source],
            description: expenseSummary(e),
            total: Number(e.total),
          })),
      });
    } catch (err) {
      console.error("Exportar gastos falló", err);
      toast.error("No se pudo generar el reporte");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">Gastos y compras</h1>
          <Button className="w-full cursor-pointer sm:w-auto" asChild>
            <Link href="/admin/dashboard/expenses/new">
              <Receipt />
              Registrar gasto
            </Link>
          </Button>
        </div>

        <div className={STAT_ROW}>
          <StatCard
            color="yellow"
            icon={Wallet}
            title={`Gastado ${PERIOD_LABEL[period]}`}
            value={formatMoney(totalSpent)}
            hint={`${active.length} ${active.length === 1 ? "gasto" : "gastos"} registrados`}
            loading={isLoading}
          />
          <StatCard
            color="red"
            icon={PackagePlus}
            title="Mercancía comprada"
            value={formatMoney(merchandiseTotal)}
            hint={
              piecesIn > 0
                ? `${piecesIn} ${piecesIn === 1 ? "pieza entró" : "piezas entraron"} al inventario`
                : "Lo que se compró para revender"
            }
            loading={isLoading}
          />
          <StatCard
            color="blue"
            icon={Banknote}
            title="Salió de la caja"
            value={formatMoney(fromCaja)}
            hint="Se resta del efectivo del corte"
            loading={isLoading}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 sm:w-64">
            <Input
              placeholder="Buscar nombre, folio o producto..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <Search className="h-5 w-5 text-muted-foreground" />
            </div>
          </div>
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger className="w-full cursor-pointer sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {(Object.keys(PERIOD_TITLE) as Period[]).map((p) => (
                <SelectItem key={p} value={p} className="cursor-pointer">
                  {PERIOD_TITLE[p]}
                </SelectItem>
              ))}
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
          <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as typeof categoryFilter)}>
            <SelectTrigger className="w-full cursor-pointer sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="todas" className="cursor-pointer">
                Todas las categorías
              </SelectItem>
              {EXPENSE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c} className="cursor-pointer">
                  {CATEGORY_LABEL[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v as typeof sourceFilter)}>
            <SelectTrigger className="w-full cursor-pointer sm:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="todos" className="cursor-pointer">
                Pagado con cualquiera
              </SelectItem>
              {EXPENSE_SOURCES.map((s) => (
                <SelectItem key={s} value={s} className="cursor-pointer">
                  {SOURCE_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="col-span-2 w-full cursor-pointer sm:ml-auto sm:w-auto"
            disabled={isLoading || !rangeIsValid || isExporting}
            onClick={handleExport}
          >
            {isExporting ? <Loader2 className="animate-spin" /> : <FileDown />}
            {isExporting ? "Generando PDF..." : "Exportar"}
          </Button>
        </div>

        <div className="overflow-hidden rounded-lg border">
          <Table className="min-w-[52rem] table-fixed text-center">
            <TableHeader className="bg-muted">
              <TableRow>
                <TableHead className="w-[12%] pl-4 text-center">Fecha</TableHead>
                <TableHead className="w-[17%] text-center">Comprado a</TableHead>
                <TableHead className="text-center">Qué se compró</TableHead>
                <TableHead className="w-[13%] text-center">Categoría</TableHead>
                <TableHead className="w-[15%] text-center">Pagado con</TableHead>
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
                <TableRowsSkeleton rows={8} cells={["text", "text", "text", "text", "text", "end"]} />
              ) : visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12">
                    <div className="flex flex-col items-center text-center">
                      <div className="mb-4 rounded-full bg-muted p-6">
                        <Receipt className="h-10 w-10 text-muted-foreground" />
                      </div>
                      <p className="font-medium text-muted-foreground">
                        {all.length === 0
                          ? `No hay gastos ${PERIOD_LABEL[period]}`
                          : "Ningún gasto coincide con los filtros"}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                pagination.pageItems.map((e) => {
                  const cancelled = !!e.cancelledAt;
                  const pieces = inventoryPieces(e);
                  return (
                    <TableRow key={e.id} onClick={() => setSelected(e)} className="cursor-pointer">
                      <TableCell className="pl-4">{formatExpenseDate(e.date)}</TableCell>
                      <TableCell>
                        <span className="block truncate">{e.vendor ?? "—"}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {e.invoiceFolio ? `Factura ${e.invoiceFolio}` : "Sin factura"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "line-clamp-2 whitespace-normal",
                            cancelled && "text-muted-foreground line-through"
                          )}
                        >
                          {expenseSummary(e) || "—"}
                        </span>
                        {pieces > 0 && !cancelled && (
                          <span className="text-xs text-my-green-dark">
                            +{pieces} {pieces === 1 ? "pieza" : "piezas"} al inventario
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{CATEGORY_LABEL[e.category]}</TableCell>
                      <TableCell>{SOURCE_LABEL[e.source]}</TableCell>
                      <TableCell className="pr-4 font-semibold tabular-nums">
                        <span className="inline-flex items-center gap-2">
                          <span className={cn(cancelled && "text-muted-foreground line-through")}>
                            {formatMoney(Number(e.total))}
                          </span>
                          {cancelled && (
                            <span className="rounded bg-my-red-light px-1.5 py-px text-xs font-semibold text-my-red-dark">
                              Anulado
                            </span>
                          )}
                          {e.receiptUrl && !cancelled && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Paperclip className="size-4 text-muted-foreground" />
                              </TooltipTrigger>
                              <TooltipContent side="top">Tiene foto de la factura</TooltipContent>
                            </Tooltip>
                          )}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          {expenses && <TablePagination {...pagination} sizeOptions={PAGE_SIZE_OPTIONS} />}
        </div>
      </div>

      <ExpenseDetailModal
        expense={selected}
        onClose={() => setSelected(null)}
        onUpdated={replaceExpense}
        onInventoryChanged={reloadProducts}
      />
    </>
  );
}
