"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowRight, CheckCircle2, Landmark, ListChecks, Loader2, Paperclip, Receipt, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATEGORY_LABEL } from "@/lib/expenses";
import { ListRowsSkeleton } from "../../_components/skeletons";
import { InfoTip } from "../../_components/info-tip";
import { SmoothTabs } from "../../_components/home/sales-flow-card";
import { formatMoney } from "../../sales/sales-utils";
import { type BankCharge, type DayData, type LedgerLine, formatTime } from "../cash-closing-types";

const TAB = { negocios: 0, abonos: 1, banco: 2, gastos: 3 } as const;

interface CashDetailCardProps {
  data: DayData | null;
  ledger: LedgerLine[];
  bankCharges: BankCharge[];
  uploadingKey: string | null;
  onUpload: (charge: BankCharge) => void;
  onView: (charge: BankCharge) => void;
}

const signed = (n: number) => `${n < 0 ? "−" : "+"}${formatMoney(Math.abs(n))}`;

// Empty state de la casa: círculo gris con el ícono y una línea.
function Empty({ icon: Icon, text }: { icon: React.ElementType; text: string }) {
  return (
    <div className="flex flex-col items-center py-8 text-center">
      <div className="mb-3 rounded-full bg-muted p-4">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

// El detalle del corte en una sola tarjeta con pestañas (antes eran tres
// tarjetas apiladas y había que bajar mucho para llegar a cerrar): ventas
// por negocio, abonos de clientes, cobros de banco con su comprobante y
// gastos pagados con la caja.
export function CashDetailCard({ data, ledger, bankCharges, uploadingKey, onUpload, onView }: CashDetailCardProps) {
  const [tab, setTab] = React.useState<number>(TAB.negocios);
  const isLoading = data === null;
  const pending = bankCharges.filter((c) => !c.receiptUrl).length;
  const expenses = data?.expenses ?? [];
  const businessTotal = (data?.byBusiness ?? []).reduce((sum, b) => sum + Number(b.total), 0);
  const cashPayments = Number(data?.summary.cashPayments ?? 0);
  const bankPayments = ledger.filter((l) => l.method !== "Efectivo").reduce((sum, l) => sum + l.amount, 0);
  const expensesTotal = expenses.reduce((sum, e) => sum + Number(e.total), 0);

  const tabs = [
    { days: TAB.negocios, label: "Por negocio" },
    { days: TAB.abonos, label: ledger.length ? `Abonos · ${ledger.length}` : "Abonos" },
    { days: TAB.banco, label: pending ? `Banco · ${pending} sin comprobante` : "Banco" },
    { days: TAB.gastos, label: expenses.length ? `Gastos · ${expenses.length}` : "Gastos" },
  ];

  return (
    <Card className="gap-4">
      {/* Título a la izquierda y las pestañas a la derecha, a la misma
          altura; si no caben (celular), las pestañas bajan y se deslizan. */}
      <CardHeader className="flex flex-wrap items-center gap-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ListChecks className="h-5 w-5" />
          Detalle del corte
          <InfoTip>
            De dónde salió cada peso del corte. Por negocio: ventas y pedidos (efectivo y banco). Abonos:
            lo que dejaron los clientes para sus apartados. Banco: cada cobro con tarjeta o transferencia y
            su comprobante. Gastos: lo que se pagó con el efectivo de la caja.
          </InfoTip>
        </CardTitle>
        <div className="-mx-1 max-w-full overflow-x-auto px-1 [scrollbar-width:none] sm:ml-auto">
          <div className="w-max">
            <SmoothTabs value={tab} onChange={setTab} ranges={tabs} layoutId="cash-detail-tab" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="text-sm">
        {isLoading ? (
          <ListRowsSkeleton rows={4} />
        ) : tab === TAB.negocios ? (
          <>
            {data.byBusiness.map((b) => (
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
              <span className="flex items-center gap-1.5">
                Ventas y pedidos
                <InfoTip>
                  Cada negocio que empieza con &quot;Cuatas&quot; por separado y el resto del colectivo junto. Una
                  venta se reparte por artículo; el descuento al ticket va al negocio del ticket.
                </InfoTip>
              </span>
              <span className="tabular-nums">{formatMoney(businessTotal)}</span>
            </div>
            <p className="pt-1 text-xs text-muted-foreground">Efectivo y banco juntos, sin abonos.</p>
          </>
        ) : tab === TAB.abonos ? (
          ledger.length === 0 ? (
            <Empty icon={Users} text="No hubo abonos en este corte." />
          ) : (
            <>
              <div className="max-h-96 overflow-y-auto pr-1">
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
                  <span className="flex items-center gap-1.5">
                    En efectivo (caja de apartados)
                    <InfoTip>
                      Abonos en efectivo menos lo que se le devolvió en efectivo a algún cliente. Se guarda
                      aparte: no forma parte del esperado de la caja principal.
                    </InfoTip>
                  </span>
                  <span className="tabular-nums">{formatMoney(cashPayments)}</span>
                </div>
                {bankPayments !== 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Por tarjeta o transferencia</span>
                    <span className="tabular-nums">{formatMoney(bankPayments)}</span>
                  </div>
                )}
              </div>
            </>
          )
        ) : tab === TAB.banco ? (
          bankCharges.length === 0 ? (
            <Empty icon={Landmark} text="No hubo cobros con tarjeta ni transferencia." />
          ) : (
            <div className="space-y-1">
              <div className="max-h-96 overflow-y-auto pr-1">
                {bankCharges.map((charge) => (
                  <div key={charge.key} className="flex items-center gap-3 border-b py-2 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{charge.label}</p>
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
                        <Button variant="outline" size="sm" className="w-20 cursor-pointer" onClick={() => onView(charge)}>
                          <CheckCircle2 />
                          Ver
                        </Button>
                        {/* Reemplazar: misma ruta en Cloudinary, sobreescribe. */}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Reemplazar comprobante"
                              className="h-8 w-7 cursor-pointer"
                              onClick={() => onUpload(charge)}
                            >
                              <Paperclip />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="left">Reemplazar comprobante</TooltipContent>
                        </Tooltip>
                      </div>
                    ) : (
                      <Button variant="outline" size="sm" className="w-28 cursor-pointer" onClick={() => onUpload(charge)}>
                        <Paperclip />
                        Adjuntar
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-between border-t-2 border-foreground pt-2 font-bold">
                <span>Banco</span>
                <span className="tabular-nums">{formatMoney(Number(data.summary.bankTotal))}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {pending > 0
                  ? `${pending} ${pending === 1 ? "comprobante pendiente. Se puede adjuntar" : "comprobantes pendientes. Se pueden adjuntar"} aunque el corte ya esté cerrado.`
                  : "Todos los comprobantes están adjuntos."}
              </p>
            </div>
          )
        ) : expenses.length === 0 ? (
          <>
            <Empty icon={Receipt} text="No se pagó ningún gasto con la caja." />
            <ExpensesLink />
          </>
        ) : (
          <>
            <div className="max-h-96 overflow-y-auto pr-1">
              {expenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate">
                      {e.vendor ?? e.description ?? CATEGORY_LABEL[e.category]}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {CATEGORY_LABEL[e.category]} · {formatTime(e.date)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-my-red-dark">
                    −{formatMoney(Number(e.total))}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between border-t-2 border-foreground pt-2 font-bold">
              <span className="flex items-center gap-1.5">
                Salió de la caja
                <InfoTip>
                  Gastos registrados con &quot;Caja del día&quot; mientras este corte estaba abierto. Se restan del
                  esperado en la caja principal.
                </InfoTip>
              </span>
              <span className="tabular-nums">{formatMoney(expensesTotal)}</span>
            </div>
            <p className="pt-1 text-xs text-muted-foreground">
              Los gastos pagados con ahorros o banco no se cuentan aquí.
            </p>
            <ExpensesLink />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ExpensesLink() {
  return (
    <div className="flex justify-center pt-2">
      <Button variant="ghost" size="sm" className="cursor-pointer" asChild>
        <Link href="/admin/dashboard/expenses">
          <Receipt />
          Ir a Gastos
          <ArrowRight />
        </Link>
      </Button>
    </div>
  );
}
