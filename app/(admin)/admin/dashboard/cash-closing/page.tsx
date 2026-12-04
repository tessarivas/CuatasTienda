"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  FileDown,
  History,
  Landmark,
  Loader2,
  Lock,
  Paperclip,
  Pencil,
  Save,
  Wallet,
} from "lucide-react";
import { StatCard, STAT_ROW } from "../_components/stat-card";
import { cn } from "@/lib/utils";
import { useTodayLabel } from "@/hooks/use-today-label";
import { ReceiptDialog } from "../sales/_components/receipt-dialog";
import { formatMoney } from "../sales/sales-utils";
import { ClosingHistoryDialog } from "./_components/closing-history-dialog";
import { toast } from "@/lib/toast";
import { compressImage } from "@/lib/images/compress";
import { ListRowsSkeleton } from "../_components/skeletons";

type Method = "Efectivo" | "Tarjeta" | "Transferencia";

// Forma de GET /api/cash-closing. Decimal llega como string.
type DayData = {
  date: string;
  isToday: boolean;
  // Inicio de la ventana de cobros (cierre anterior o inicio del día) y fin
  // (hora del cierre; null en el corte abierto). null/null = día pasado sin
  // corte: sus cobros quedaron en el siguiente corte.
  periodStart: string | null;
  periodEnd: string | null;
  // Cobros hechos después de este cierre: entran al corte siguiente.
  lateCount: number;
  sales: {
    id: number;
    folio: string | null;
    date: string;
    total: string;
    paymentMethod: Method;
    receiptUrl: string | null;
  }[];
  payments: {
    id: number;
    date: string;
    amount: string;
    method: Method;
    // Devolucion = saldo que se le regresó al cliente (resta, sin comprobante).
    kind: "Abono" | "Devolucion";
    receiptUrl: string | null;
    Client: { id: number; name: string };
  }[];
  // Anticipos y pagos de pedidos de servicio (Devolucion = se regresó).
  orderPayments: {
    id: number;
    date: string;
    amount: string;
    method: Method;
    kind: "Abono" | "Devolucion";
    receiptUrl: string | null;
    ServiceOrder: { folio: string; customerName: string };
  }[];
  // Ventas y pagos de pedidos repartidos por negocio: los "Cuatas …" y el
  // resto del colectivo junto. Suma = lo cobrado en ventas y pedidos.
  byBusiness: { key: string; name: string; total: string; count: number }[];
  summary: { cashSales: string; cashPayments: string; bankTotal: string };
  closing: {
    openingCash: string;
    countedCash: string;
    difference: string;
    notes: string | null;
    closedAt: string;
    updatedAt: string;
    User: { name: string };
  } | null;
};

// Un cobro con tarjeta o transferencia: venta de caja o abono de cliente.
type BankCharge = {
  key: string;
  kind: "venta" | "abono" | "pedido";
  id: number;
  label: string;
  method: Method;
  amount: number;
  receiptUrl: string | null;
};

const DEFAULT_OPENING_CASH = "200";
const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

const toDateInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    hour: "numeric",
    minute: "2-digit",
  });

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
  const openingValid = MONEY_PATTERN.test(openingCash.trim());
  // Caja principal: fondo + ventas en efectivo. Los abonos en efectivo van
  // a la caja de apartados, aparte, y no se cuentan aquí.
  const expectedCash = (openingValid ? Number(openingCash) : 0) + cashSales;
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
  const ledger = data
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
  const bankPayments = ledger.filter((l) => l.method !== "Efectivo").reduce((sum, l) => sum + l.amount, 0);
  const businessTotal = (data?.byBusiness ?? []).reduce((sum, b) => sum + Number(b.total), 0);

  const signed = (n: number) => `${n < 0 ? "−" : "+"}${formatMoney(Math.abs(n))}`;
  const timeOnly = (iso: string) =>
    new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

  return (
    <>
      <div className="p-4 space-y-4">
        {/* Título y, a la derecha, sólo consultas (cortes anteriores, PDF).
            Cerrar el corte va al final de la página, después de cuadrar. */}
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

        {/* Ya cerrado: que se note de inmediato. Todo queda de sólo lectura
            hasta "Corregir". */}
        {closing && (
          <div className="flex flex-col gap-3 rounded-xl bg-my-green-light px-5 py-4 text-my-green-dark sm:flex-row sm:items-center">
            <CheckCircle2 className="h-6 w-6 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{editing ? "Corrigiendo el corte" : "Corte cerrado"}</p>
              <p className="text-sm">
                Cerró {closing.User.name} a las {timeOnly(closing.closedAt)}
                {wasCorrected && ` · corregido ${formatTime(closing.updatedAt)}`}
                {data && data.lateCount > 0 &&
                  ` · ${data.lateCount} ${data.lateCount === 1 ? "cobro después del cierre se cuenta" : "cobros después del cierre se cuentan"} en el siguiente corte`}
              </p>
            </div>
            {!editing && (
              <Button variant="outline" className="cursor-pointer bg-card" onClick={() => setEditing(true)}>
                <Pencil />
                Corregir
              </Button>
            )}
          </div>
        )}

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
            icon={Banknote}
            title="Efectivo esperado"
            value={formatMoney(expectedCash)}
            hint="Caja principal, con el fondo inicial"
            loading={isLoading}
          />
          <StatCard
            color="blue"
            icon={Landmark}
            title="Banco"
            value={formatMoney(bankTotal)}
            hint="Tarjeta y transferencia"
            loading={isLoading}
          />
        </div>

        {noClosing && (
          <div className="flex flex-col items-center rounded-xl border py-10 text-center">
            <div className="rounded-full bg-muted p-5 mb-3">
              <History className="h-8 w-8 text-muted-foreground" />
            </div>
            <p className="font-medium text-muted-foreground">No hubo corte este día.</p>
            <p className="text-sm text-muted-foreground">Sus cobros se cuentan en el corte siguiente.</p>
          </div>
        )}

        <div className={cn("space-y-4", noClosing && "hidden")}>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 1. Ventas por negocio: cuánto fue de cada negocio de Cuatas y
                cuánto del resto del colectivo. */}
            <Card className="gap-4">
              <CardHeader>
                <CardTitle className="text-lg">Ventas por negocio</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {isLoading ? (
                  <ListRowsSkeleton rows={3} />
                ) : (
                  <>
                    {data!.byBusiness.map((b) => (
                      <div key={b.key} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0">
                          <p className={cn("truncate font-medium", b.key === "resto" && "text-muted-foreground")}>
                            {b.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {b.count} {b.count === 1 ? "venta o pedido" : "ventas o pedidos"}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">{formatMoney(Number(b.total))}</span>
                      </div>
                    ))}
                    <div className="mt-1 flex justify-between border-t-2 border-foreground pt-2 font-bold">
                      <span>Total en ventas y pedidos</span>
                      <span className="tabular-nums">{formatMoney(businessTotal)}</span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* 2. Abonos y devoluciones: lista de movimientos con + y −. */}
            <Card className="gap-4">
              <CardHeader>
                <CardTitle className="text-lg">Abonos de clientes</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {isLoading ? (
                  <ListRowsSkeleton rows={3} />
                ) : ledger.length === 0 ? (
                  <p className="py-2 text-muted-foreground">No hubo abonos en este corte.</p>
                ) : (
                  <>
                    <div className="max-h-72 overflow-y-auto pr-1">
                      {ledger.map((l) => (
                        <div key={l.key} className="flex items-center justify-between gap-3 py-1.5">
                          <div className="min-w-0">
                            <p className="truncate">{l.label}</p>
                            <p className="text-xs text-muted-foreground">
                              {l.method} · {formatTime(l.date)}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 font-semibold tabular-nums",
                              l.amount < 0 ? "text-my-red-dark" : "text-my-green-dark"
                            )}
                          >
                            {signed(l.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-1 space-y-1 border-t-2 border-foreground pt-2">
                      <div className="flex justify-between font-bold">
                        <span>Caja de apartados (efectivo)</span>
                        <span className="tabular-nums">{formatMoney(cashPayments)}</span>
                      </div>
                      {bankPayments !== 0 && (
                        <div className="flex justify-between text-muted-foreground">
                          <span>Por tarjeta o transferencia</span>
                          <span className="tabular-nums">{formatMoney(bankPayments)}</span>
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        El efectivo de abonos se guarda aparte, no en la caja principal.
                      </p>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* 3. Tarjeta y transferencia: cada cobro con su comprobante. Sin
              cobros, una sola línea. */}
          {!isLoading && bankCharges.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border px-5 py-3 text-sm text-muted-foreground">
              <Landmark className="h-4 w-4 shrink-0" />
              No hubo cobros con tarjeta ni transferencia.
            </div>
          ) : (
            <Card className="gap-4">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">Tarjeta y transferencia</CardTitle>
                  {!isLoading && <Badge variant="secondary">{bankCharges.length}</Badge>}
                </div>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <ListRowsSkeleton rows={2} />
                ) : (
                  <div className="space-y-1">
                    {bankCharges.map((charge) => (
                      <div key={charge.key} className="flex items-center gap-3 border-b py-2 text-sm last:border-b-0">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium" title={charge.label}>{charge.label}</p>
                          <p className="text-xs text-muted-foreground">{charge.method}</p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">{formatMoney(charge.amount)}</span>
                        {uploadingKey === charge.key ? (
                          <Button variant="outline" size="sm" disabled className="w-28">
                            <Loader2 className="animate-spin" />
                            Subiendo
                          </Button>
                        ) : charge.receiptUrl ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <Button variant="outline" size="sm" className="w-20 cursor-pointer" onClick={() => setViewing(charge)}>
                              <CheckCircle2 />
                              Ver
                            </Button>
                            {/* Reemplazar: misma ruta en Cloudinary, sobreescribe. */}
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Reemplazar comprobante"
                              aria-label="Reemplazar comprobante"
                              className="h-8 w-7 cursor-pointer"
                              onClick={() => startUpload(charge)}
                            >
                              <Paperclip />
                            </Button>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" className="w-28 cursor-pointer" onClick={() => startUpload(charge)}>
                            <Paperclip />
                            Adjuntar
                          </Button>
                        )}
                      </div>
                    ))}
                    <p className="pt-2 text-xs text-muted-foreground">
                      {pendingReceipts > 0
                        ? `${pendingReceipts} ${pendingReceipts === 1 ? "comprobante pendiente. Se puede adjuntar" : "comprobantes pendientes. Se pueden adjuntar"} después de cerrar.`
                        : "Todos los comprobantes están adjuntos."}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* 4. Cuadrar la caja principal y cerrar: el último paso, abajo. El
              contado viene lleno con el número exacto; sólo se cambia si no
              cuadra. */}
          <Card className="gap-4">
            <CardHeader>
              <CardTitle className="text-lg">Cuadrar caja principal</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="opening-cash" className="text-muted-foreground">Fondo inicial</label>
                <Input
                  id="opening-cash"
                  type="text"
                  inputMode="decimal"
                  value={openingCash}
                  disabled={readOnly}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  className={cn("w-32 text-right", !openingValid && "border-my-red")}
                />
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>+ Ventas y pedidos en efectivo</span>
                <span className="tabular-nums">
                  {isLoading ? <Skeleton className="inline-block h-4 w-16 align-middle" /> : formatMoney(cashSales)}
                </span>
              </div>
              <div className="flex justify-between border-t-2 border-foreground pt-2 font-bold">
                <span>Esperado en caja</span>
                <span className="tabular-nums">
                  {isLoading ? <Skeleton className="inline-block h-4 w-16 align-middle" /> : formatMoney(expectedCash)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 pt-2">
                <label htmlFor="counted-cash" className="font-medium">
                  Contado
                  <span className="block text-xs font-normal text-muted-foreground">
                    {countedCash === null ? "Igual al esperado. Cámbialo si no cuadra." : "Lo que hay en la caja."}
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  {countedCash !== null && !readOnly && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="cursor-pointer text-xs"
                      onClick={() => setCountedCash(null)}
                    >
                      Usar esperado
                    </Button>
                  )}
                  <Input
                    id="counted-cash"
                    type="text"
                    inputMode="decimal"
                    value={countedText}
                    disabled={readOnly}
                    onChange={(e) => setCountedCash(e.target.value)}
                    className={cn("w-32 text-right", !countedValid && "border-my-red")}
                  />
                </div>
              </div>
              <div className="flex justify-between">
                <span>Diferencia</span>
                {difference === null ? (
                  <span className="text-muted-foreground">Escribe el contado</span>
                ) : (
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      difference < 0 && "text-my-red-dark",
                      difference > 0 && "text-my-green-dark"
                    )}
                  >
                    {difference < 0 ? "−" : difference > 0 ? "+" : ""}
                    {formatMoney(Math.abs(difference))}{" "}
                    <span className="font-normal">
                      {difference < 0 ? "(faltante)" : difference > 0 ? "(sobrante)" : "(cuadra)"}
                    </span>
                  </span>
                )}
              </div>
              <Textarea
                placeholder="Notas del corte (opcional)"
                value={notes}
                disabled={readOnly}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-2"
                rows={2}
              />
              {/* La acción va aquí, después de cuadrar. */}
              {!readOnly && (
                <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                  {closing && (
                    <Button
                      variant="outline"
                      className="cursor-pointer"
                      disabled={isSaving}
                      onClick={() => loadDay(date)}
                    >
                      Cancelar
                    </Button>
                  )}
                  <Button
                    className="cursor-pointer"
                    disabled={isLoading || isSaving || noClosing || !openingValid || !countedValid}
                    onClick={handleSave}
                  >
                    {isSaving ? <Loader2 className="animate-spin" /> : closing ? <Save /> : <Lock />}
                    {isSaving ? "Guardando..." : closing ? "Guardar corrección" : "Cerrar corte"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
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
