"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ArrowLeft,
  CheckCircle2,
  FileDown,
  History,
  Landmark,
  Loader2,
  PiggyBank,
  Pencil,
  Receipt,
  Wallet,
} from "lucide-react";
import { StatCard, STAT_ROW } from "../_components/stat-card";
import { useTodayLabel } from "@/hooks/use-today-label";
import { ReceiptDialog } from "../sales/_components/receipt-dialog";
import { formatMoney } from "../sales/sales-utils";
import { ClosingHistoryDialog } from "./_components/closing-history-dialog";
import { toast } from "@/lib/toast";
import { compressImage } from "@/lib/images/compress";
import { Skeleton } from "@/components/ui/skeleton";
import { CashCountCard } from "./_components/cash-count-card";
import { CashDetailCard } from "./_components/cash-detail-card";
import {
  type BankCharge,
  type DayData,
  type LedgerLine,
  formatTime,
} from "./cash-closing-types";

const DEFAULT_OPENING_CASH = "200";
const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

const toDateInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function CashClosingPage() {
  const todayLabel = useTodayLabel();
  // Fecha del corte en la hora local (la de la tienda). Se fija al montar:
  // en el servidor (UTC) "hoy" puede ser otro día.
  const [today, setToday] = React.useState("");
  const [date, setDate] = React.useState("");
  React.useEffect(() => {
    const value = toDateInput(new Date());
    setToday(value);
    setDate(value);
  }, []);

  const [data, setData] = React.useState<DayData | null>(null);
  const [openingCash, setOpeningCash] = React.useState(DEFAULT_OPENING_CASH);
  // null = "igual al esperado": el contado viene lleno con el número exacto
  // y sólo se escribe si no cuadra.
  const [countedCash, setCountedCash] = React.useState<string | null>(null);
  // Con el corte ya cerrado todo es de sólo lectura hasta "Corregir".
  const [editing, setEditing] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [uploadingKey, setUploadingKey] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<BankCharge | null>(null);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [isExporting, setIsExporting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const uploadTarget = React.useRef<BankCharge | null>(null);

  const loadDay = React.useCallback(async (day: string) => {
    setData(null);
    try {
      const res = await fetch(`/api/cash-closing?date=${day}`);
      if (!res.ok) throw new Error();
      const json: DayData = await res.json();
      setData(json);
      // Con corte guardado se muestran sus valores (para corregir); si no,
      // fondo de $200 y contado vacío.
      setOpeningCash(json.closing ? String(Number(json.closing.openingCash)) : DEFAULT_OPENING_CASH);
      setCountedCash(json.closing ? String(Number(json.closing.countedCash)) : null);
      setNotes(json.closing?.notes ?? "");
      setEditing(false);
    } catch {
      toast.error("No se pudo cargar el corte de caja");
    }
  }, []);

  React.useEffect(() => {
    if (date) loadDay(date);
  }, [date, loadDay]);

  const isLoading = data === null;
  const cashSales = Number(data?.summary.cashSales ?? 0);
  const cashPayments = Number(data?.summary.cashPayments ?? 0);
  const bankTotal = Number(data?.summary.bankTotal ?? 0);
  const cashExpenses = Number(data?.summary.cashExpenses ?? 0);
  // cashSales trae juntas las ventas de caja y los pagos de pedidos en
  // efectivo; se separan para que el cuadre diga de dónde vino cada peso.
  const orderCash = (data?.orderPayments ?? [])
    .filter((p) => p.method === "Efectivo")
    .reduce((sum, p) => sum + (p.kind === "Devolucion" ? -1 : 1) * Number(p.amount), 0);
  const posCash = cashSales - orderCash;
  const openingValid = MONEY_PATTERN.test(openingCash.trim());
  // Caja principal: fondo + ventas y pedidos en efectivo − gastos pagados
  // con la caja. Los abonos en efectivo van a la caja de apartados, aparte.
  const expectedCash = (openingValid ? Number(openingCash) : 0) + cashSales - cashExpenses;
  const countedText = countedCash ?? expectedCash.toFixed(2);
  const countedValid = MONEY_PATTERN.test(countedText.trim());
  const difference = countedValid ? Number(countedText) - expectedCash : null;

  const bankCharges: BankCharge[] = data
    ? [
        ...data.sales
          .filter((s) => s.paymentMethod !== "Efectivo")
          .map((s) => ({
            key: `venta-${s.id}`,
            kind: "venta" as const,
            id: s.id,
            label: `Venta ${s.folio ?? `#${s.id}`}`,
            method: s.paymentMethod,
            amount: Number(s.total),
            receiptUrl: s.receiptUrl,
          })),
        ...data.payments
          .filter((p) => p.method !== "Efectivo" && p.kind === "Abono")
          .map((p) => ({
            key: `abono-${p.id}`,
            kind: "abono" as const,
            id: p.id,
            label: `Abono de ${p.Client.name}`,
            method: p.method,
            amount: Number(p.amount),
            receiptUrl: p.receiptUrl,
          })),
        ...(data.orderPayments ?? [])
          .filter((p) => p.method !== "Efectivo" && p.kind === "Abono")
          .map((p) => ({
            key: `pedido-${p.id}`,
            kind: "pedido" as const,
            id: p.id,
            label: `Pedido ${p.ServiceOrder.folio} (${p.ServiceOrder.customerName})`,
            method: p.method,
            amount: Number(p.amount),
            receiptUrl: p.receiptUrl,
          })),
      ]
    : [];
  const pendingReceipts = bankCharges.filter((c) => !c.receiptUrl).length;

  const handleSave = async () => {
    if (!openingValid || !countedValid || isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch("/api/cash-closing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, openingCash, countedCash: countedText, notes }),
      });
      if (!res.ok) {
        const { error: message } = await res.json();
        toast.error(message ?? "No se pudo guardar el corte");
        return;
      }
      toast.success(data?.closing ? "Corrección guardada" : "Corte cerrado");
      await loadDay(date);
    } catch {
      toast.error("No se pudo guardar el corte");
    } finally {
      setIsSaving(false);
    }
  };

  // PDF con lo que se ve en pantalla (fondo y contado aunque no se haya
  // guardado todavía).
  const handleExport = async () => {
    if (!data || isExporting) return;
    setIsExporting(true);
    try {
      const { exportCashClosingPdf } = await import("@/lib/pdf/cash-closing-report");
      const closing = data.closing;
      await exportCashClosingPdf({
        date,
        closing: closing && {
          closedBy: closing.User.name,
          closedAt: closing.closedAt,
          correctedAt:
            new Date(closing.updatedAt).getTime() - new Date(closing.closedAt).getTime() > 1000
              ? closing.updatedAt
              : null,
        },
        periodStart: data.periodStart,
        periodEnd: data.periodEnd,
        openingCash: openingValid ? Number(openingCash) : 0,
        cashSales,
        cashExpenses,
        expenses: (data.expenses ?? []).map((e) => ({
          label: e.vendor ?? e.description ?? "Gasto",
          date: e.date,
          amount: Number(e.total),
        })),
        expectedCash,
        countedCash: countedValid ? Number(countedText) : null,
        cashPayments,
        bankTotal,
        notes,
        sales: data.sales.map((s) => ({
          folio: s.folio,
          date: s.date,
          method: s.paymentMethod,
          total: Number(s.total),
          hasReceipt: !!s.receiptUrl,
        })),
        payments: data.payments.map((p) => ({
          client: p.kind === "Devolucion" ? `Devolución a ${p.Client.name}` : p.Client.name,
          date: p.date,
          method: p.method,
          amount: p.kind === "Devolucion" ? -Number(p.amount) : Number(p.amount),
          hasReceipt: !!p.receiptUrl,
          isRefund: p.kind === "Devolucion",
        })).concat(
          (data.orderPayments ?? []).map((p) => ({
            client:
              p.kind === "Devolucion"
                ? `Devolución pedido ${p.ServiceOrder.folio}`
                : `Pedido ${p.ServiceOrder.folio} · ${p.ServiceOrder.customerName}`,
            date: p.date,
            method: p.method,
            amount: p.kind === "Devolucion" ? -Number(p.amount) : Number(p.amount),
            hasReceipt: !!p.receiptUrl,
            isRefund: p.kind === "Devolucion",
          }))
        ),
      });
    } catch (err) {
      console.error("Exportar corte de caja falló", err);
      toast.error("No se pudo generar el reporte");
    } finally {
      setIsExporting(false);
    }
  };

  const startUpload = (charge: BankCharge) => {
    uploadTarget.current = charge;
    fileInputRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo
    const charge = uploadTarget.current;
    if (!file || !charge) return;
    if (!file.type.startsWith("image/")) {
      toast.warning("El comprobante debe ser una imagen");
      return;
    }
    setUploadingKey(charge.key);
    try {
      const form = new FormData();
      form.append("file", await compressImage(file, "receipt"));
      const url =
        charge.kind === "venta"
          ? `/api/sales/${charge.id}/receipt`
          : charge.kind === "pedido"
            ? `/api/service-order-payments/${charge.id}/receipt`
            : `/api/payments/${charge.id}/receipt`;
      const res = await fetch(url, { method: "POST", body: form });
      if (!res.ok) {
        const { error: message } = await res.json();
        toast.error(message ?? "No se pudo subir el comprobante");
        return;
      }
      const { receiptUrl }: { receiptUrl: string } = await res.json();
      toast.success("Comprobante adjuntado");
      setData((prev) =>
        prev && {
          ...prev,
          sales: prev.sales.map((s) =>
            charge.kind === "venta" && s.id === charge.id ? { ...s, receiptUrl } : s
          ),
          payments: prev.payments.map((p) =>
            charge.kind === "abono" && p.id === charge.id ? { ...p, receiptUrl } : p
          ),
          orderPayments: prev.orderPayments.map((p) =>
            charge.kind === "pedido" && p.id === charge.id ? { ...p, receiptUrl } : p
          ),
        }
      );
    } catch {
      toast.error("No se pudo subir el comprobante");
    } finally {
      setUploadingKey(null);
    }
  };

  const isToday = date === today;
  const closing = data?.closing ?? null;
  // Día pasado que nunca se cerró: no hay nada que mostrar ni guardar.
  const noClosing = !!data && !closing && !data.isToday;
  const wasCorrected =
    closing && new Date(closing.updatedAt).getTime() - new Date(closing.closedAt).getTime() > 1000;
  // Cerrado y sin "Corregir": nada se puede editar.
  const readOnly = !!closing && !editing;

  // Abonos y devoluciones de clientes, más anticipos de pedidos, como lista
  // de movimientos: + lo que entró, − lo que se regresó.
  const ledger: LedgerLine[] = data
    ? [
        ...data.payments.map((p) => ({
          key: `abono-${p.id}`,
          label: p.kind === "Devolucion" ? `Devolución a ${p.Client.name}` : `Abono de ${p.Client.name}`,
          method: p.method,
          date: p.date,
          amount: (p.kind === "Devolucion" ? -1 : 1) * Number(p.amount),
        })),
      ].sort((x, y) => x.date.localeCompare(y.date))
    : [];
  const timeOnly = (iso: string) =>
    new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  // Caja de apartados: abonos en efectivo menos devoluciones en efectivo.
  const apartadosCount = (data?.payments ?? []).filter((p) => p.method === "Efectivo").length;

  return (
    <>
      <div className="space-y-4 p-4">
        {/* Título y, a la derecha, sólo consultas (cortes anteriores, PDF). */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="text-2xl font-bold">
              Corte de Caja {isToday ? `Hoy ${todayLabel}` : date.split("-").reverse().join("/")}
            </h1>
            {!closing && data?.periodStart && (
              <p className="text-sm text-muted-foreground">Cobros desde {formatTime(data.periodStart)}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 md:ml-auto md:flex md:items-center">
            {!isToday && today && (
              <Button variant="outline" className="col-span-2 cursor-pointer" onClick={() => setDate(today)}>
                <ArrowLeft />
                Volver a hoy
              </Button>
            )}
            <Button variant="outline" className="cursor-pointer" onClick={() => setHistoryOpen(true)}>
              <History />
              Cortes anteriores
            </Button>
            <Button
              variant="outline"
              className="cursor-pointer"
              disabled={isLoading || noClosing || isExporting}
              onClick={handleExport}
            >
              {isExporting ? <Loader2 className="animate-spin" /> : <FileDown />}
              {isExporting ? "Generando PDF..." : "Exportar"}
            </Button>
          </div>
        </div>

        {/* Ya cerrado: que se note de inmediato. El cuadre queda de sólo
            lectura hasta "Corregir"; los comprobantes se siguen pudiendo
            adjuntar. */}
        {closing && (
          <div className="flex flex-col gap-3 rounded-xl bg-my-green-light px-5 py-4 text-my-green-dark sm:flex-row sm:items-center">
            <CheckCircle2 className="h-6 w-6 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{editing ? "Corrigiendo el corte" : "Corte cerrado"}</p>
              <p className="text-sm">
                Cerró {closing.User.name} a las {timeOnly(closing.closedAt)}
                {wasCorrected && ` · corregido ${formatTime(closing.updatedAt)}`}
                {data && data.lateCount > 0 &&
                  ` · ${data.lateCount} ${data.lateCount === 1 ? "movimiento después del cierre se cuenta" : "movimientos después del cierre se cuentan"} en el siguiente corte`}
              </p>
              {!editing && (
                <p className="text-xs">Los comprobantes de banco se pueden seguir adjuntando.</p>
              )}
            </div>
            {!editing && (
              <Button variant="outline" className="cursor-pointer bg-card" onClick={() => setEditing(true)}>
                <Pencil />
                Corregir
              </Button>
            )}
          </div>
        )}

        {/* Lo cobrado, lo que salió de la caja y el banco. El esperado sale
            una sola vez, en el cuadre. */}
        <div className={STAT_ROW}>
          <StatCard
            color="yellow"
            icon={Wallet}
            title="Total cobrado"
            value={formatMoney(cashSales + cashPayments + bankTotal)}
            hint="Ventas, pedidos y abonos"
            loading={isLoading}
          />
          <StatCard
            color="red"
            icon={Receipt}
            title="Gastos de la caja"
            value={formatMoney(cashExpenses)}
            hint={
              data?.expenses.length
                ? `${data.expenses.length} ${data.expenses.length === 1 ? "gasto pagado" : "gastos pagados"} con efectivo`
                : "Nada salió de la caja"
            }
            loading={isLoading}
          />
          <StatCard
            color="blue"
            icon={Landmark}
            title="Banco"
            value={formatMoney(bankTotal)}
            hint={
              pendingReceipts > 0
                ? `${pendingReceipts} sin comprobante`
                : "Tarjeta y transferencia"
            }
            loading={isLoading}
          />
        </div>

        {noClosing ? (
          <div className="flex flex-col items-center rounded-xl border py-10 text-center">
            <div className="mb-3 rounded-full bg-muted p-5">
              <History className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="font-medium text-muted-foreground">No hubo corte este día.</p>
            <p className="text-sm text-muted-foreground">Sus cobros se cuentan en el corte siguiente.</p>
          </div>
        ) : (
          // En computadora: el cuadre fijo a la izquierda (siempre a la mano
          // para cerrar) y el detalle a la derecha. En celular, el cuadre
          // primero y el detalle abajo.
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
            <div className="space-y-4 lg:sticky lg:top-4 lg:col-span-2">
              <CashCountCard
                isLoading={isLoading}
                readOnly={readOnly}
                hasClosing={!!closing}
                disabled={noClosing}
                isSaving={isSaving}
                openingCash={openingCash}
                openingValid={openingValid}
                onOpeningCash={setOpeningCash}
                posCash={posCash}
                orderCash={orderCash}
                cashExpenses={cashExpenses}
                expectedCash={expectedCash}
                countedText={countedText}
                countedIsExpected={countedCash === null}
                countedValid={countedValid}
                onCounted={setCountedCash}
                difference={difference}
                notes={notes}
                onNotes={setNotes}
                onSave={handleSave}
                onCancelEdit={() => loadDay(date)}
              />
              {/* La caja de apartados es otra caja: su efectivo no se cuenta
                  en la principal. */}
              <Card className="gap-0 bg-my-orange-light py-4 text-my-orange-dark">
                <CardContent className="flex items-center gap-3">
                  <PiggyBank className="h-6 w-6 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Caja de apartados</p>
                    <p className="text-xs">
                      {apartadosCount > 0
                        ? `Abonos en efectivo de ${apartadosCount} ${apartadosCount === 1 ? "movimiento" : "movimientos"}. Se guarda aparte.`
                        : "Abonos en efectivo. Se guarda aparte de la caja principal."}
                    </p>
                  </div>
                  <span className="shrink-0 text-lg font-bold tabular-nums">
                    {isLoading ? <Skeleton className="h-5 w-16" /> : formatMoney(cashPayments)}
                  </span>
                </CardContent>
              </Card>
            </div>
            <div className="min-w-0 lg:col-span-3">
              <CashDetailCard
                data={data}
                ledger={ledger}
                bankCharges={bankCharges}
                uploadingKey={uploadingKey}
                onUpload={startUpload}
                onView={setViewing}
              />
            </div>
          </div>
        )}
      </div>

      {/* Un solo input de archivo para todos los "Adjuntar"; sólo imágenes. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFile}
      />

      <ClosingHistoryDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelect={(day) => {
          setHistoryOpen(false);
          setDate(day);
        }}
      />

      <ReceiptDialog
        url={viewing?.receiptUrl ?? null}
        title={viewing ? `${viewing.label} · ${formatMoney(viewing.amount)}` : ""}
        onClose={() => setViewing(null)}
      />
    </>
  );
}
