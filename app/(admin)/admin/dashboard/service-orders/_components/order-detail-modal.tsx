"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FileDown,
  HandCoins,
  Loader2,
  MessageCircle,
  PackageCheck,
  Pencil,
  Phone,
  Printer,
  Undo2,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { printTicket } from "@/lib/print-ticket";
import { ServiceOrderTicket, TicketPreview, type TicketServiceOrder } from "../../_components/ticket";
import { InfoTip } from "../../_components/info-tip";
import { OrderTags } from "./order-tags";
import {
  type ApiServiceOrder,
  CHANNEL_LABEL,
  formatPromised,
  isLate,
  itemDetailLines,
  orderPaid,
  orderRest,
  orderStage,
  orderTotal,
  promisedDay,
  supplierName,
  whatsappLink,
} from "../service-order-utils";

type Method = "Efectivo" | "Tarjeta" | "Transferencia";
type Panel = null | "anticipo" | "entregar" | "cancelar";
const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

const money = (n: number) =>
  `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Mismos datos para el ticket y para la hoja carta.
const ticketData = (order: ApiServiceOrder): TicketServiceOrder => ({
  folio: order.folio,
  createdAt: order.createdAt,
  customerName: order.customerName,
  customerPhone: order.customerPhone,
  status: order.status,
  supplierName: supplierName(order),
  createdBy: order.User.name,
  promisedDate: promisedDay(order),
  channel: order.channel ? CHANNEL_LABEL[order.channel] : null,
  items: order.ServiceOrderItem.map((i) => ({
    id: i.id,
    description: i.description,
    quantity: i.quantity,
    price: Number(i.price),
    details: itemDetailLines(i),
  })),
  sale: order.Sale && {
    folio: order.Sale.folio,
    date: order.Sale.date,
    paymentMethod: order.Sale.paymentMethod,
  },
  payments: order.ServiceOrderPayment.map((p) => ({
    date: p.date,
    amount: Number(p.amount),
    method: p.method,
    kind: p.kind,
  })),
  deliveredAt: order.deliveredAt,
});

function MethodSelect({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Method)}>
      <SelectTrigger className="w-full cursor-pointer">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value="Efectivo">Efectivo</SelectItem>
        <SelectItem value="Tarjeta">Tarjeta</SelectItem>
        <SelectItem value="Transferencia">Transferencia</SelectItem>
      </SelectContent>
    </Select>
  );
}

interface OrderDetailModalProps {
  order: ApiServiceOrder | null;
  today: string;
  onClose: () => void;
  onEdit: (order: ApiServiceOrder) => void;
  // El pedido cambió (listo, anticipo, entregado, cancelado): la página lo actualiza.
  onChanged: (order: ApiServiceOrder) => void;
}

// Un pedido de servicio, todo en un lugar: el cliente (con su teléfono y
// WhatsApp), para cuándo es, qué se va a hacer, lo que ha pagado y las
// acciones en el orden en que pasan: Marcar listo → avisar → anticipo →
// entregar y cobrar. Editar, imprimir y cancelar quedan abajo; cancelar se
// confirma aquí mismo (antes vivía dentro de Editar, con un diálogo encima
// de otro). El ticket se ve al desplegar "Ver ticket".
export function OrderDetailModal({ order, today, onClose, onEdit, onChanged }: OrderDetailModalProps) {
  const ticketRef = React.useRef<HTMLDivElement>(null);
  const [busy, setBusy] = React.useState<null | "print" | "pdf" | "pay" | "deliver" | "ready" | "cancel">(null);
  const [panel, setPanel] = React.useState<Panel>(null);
  const [method, setMethod] = React.useState<Method>("Efectivo");
  const [amount, setAmount] = React.useState("");
  const [showTicket, setShowTicket] = React.useState(false);
  // Al cancelar con anticipo: devolverlo (y cómo) o que se quede la tienda.
  const [depositChoice, setDepositChoice] = React.useState<"devolver" | "quedar">("devolver");
  const [refundMethod, setRefundMethod] = React.useState<Method>("Efectivo");

  const [shownId, setShownId] = React.useState<number | null>(null);
  if ((order?.id ?? null) !== shownId) {
    setShownId(order?.id ?? null);
    setPanel(null);
    setMethod("Efectivo");
    setAmount("");
    setShowTicket(false);
    setDepositChoice("devolver");
    setRefundMethod("Efectivo");
  }

  if (!order) return null;
  const total = orderTotal(order);
  const paid = orderPaid(order);
  const rest = orderRest(order);
  const pending = order.status === "PorEntregar";
  const ready = orderStage(order) === "Listo";
  const day = promisedDay(order);
  const late = !!today && isLate(order, today);
  const waMessage = ready
    ? `Hola ${order.customerName}, tu pedido ${order.folio} ya está listo para recoger.${rest > 0 ? ` Resta ${money(rest)}.` : ""} ¡Te esperamos!`
    : `Hola ${order.customerName}, te escribimos de la tienda por tu pedido ${order.folio}.`;
  const waLink = whatsappLink(order.customerPhone, waMessage);

  const openPanel = (next: Panel) => {
    setPanel(next);
    setMethod("Efectivo");
    setAmount("");
  };

  const call = async (
    kind: NonNullable<typeof busy>,
    url: string,
    body: unknown,
    success: string,
    pick: (data: unknown) => ApiServiceOrder = (d) => d as ApiServiceOrder
  ) => {
    if (busy) return;
    setBusy(kind);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "No se pudo actualizar el pedido");
        return;
      }
      toast.success(success);
      setPanel(null);
      onChanged(pick(data));
    } catch {
      toast.error("No se pudo actualizar el pedido");
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    if (!ticketRef.current || busy) return;
    setBusy("print");
    try {
      await printTicket(ticketRef.current);
    } catch (err) {
      console.error("Imprimir pedido falló", err);
      toast.error("No se pudo imprimir el ticket");
    } finally {
      setBusy(null);
    }
  };

  const handlePdf = async () => {
    if (busy) return;
    setBusy("pdf");
    try {
      const { exportServiceOrderPdf } = await import("@/lib/pdf/service-order-report");
      await exportServiceOrderPdf(ticketData(order));
    } catch (err) {
      console.error("Nota de servicio en PDF falló", err);
      toast.error("No se pudo descargar la nota");
    } finally {
      setBusy(null);
    }
  };

  const amountValue = Number(amount);
  const amountValid =
    MONEY_PATTERN.test(amount.trim()) && amountValue > 0 && Math.round(amountValue * 100) <= Math.round(rest * 100);

  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <ClipboardList className="h-5 w-5" />
            Pedido {order.folio}
            <OrderTags order={order} today={today} />
          </DialogTitle>
          <DialogDescription>
            {supplierName(order)}
            {order.channel && ` · Pedido por ${CHANNEL_LABEL[order.channel]}`} · Registró {order.User.name} el{" "}
            {dateTime(order.createdAt)}
          </DialogDescription>
        </DialogHeader>

        {/* Cliente y fecha. */}
        <div className="grid grid-cols-1 gap-3 rounded-lg border p-3 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Cliente</p>
            <p className="truncate font-medium">{order.customerName}</p>
            {order.customerPhone ? (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <a
                  href={`tel:${order.customerPhone.replace(/\s/g, "")}`}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                >
                  <Phone className="size-3.5" />
                  {order.customerPhone}
                </a>
                {waLink && (
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-my-green-light px-2 py-0.5 text-xs font-medium text-my-green-dark hover:bg-my-green-light/70"
                  >
                    <MessageCircle className="size-3.5" />
                    WhatsApp
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Sin teléfono</p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Para el</p>
            <p className={cn("flex items-center gap-1.5 font-medium", late && "text-my-red-dark")}>
              <CalendarClock className="size-4" />
              {day ? formatPromised(day) : "Sin fecha"}
              {late && <span className="text-xs font-normal">(ya pasó)</span>}
            </p>
            {order.readyAt && pending && (
              <p className="text-xs text-muted-foreground">Listo desde {dateTime(order.readyAt)}</p>
            )}
            {order.deliveredAt && (
              <p className="text-xs text-muted-foreground">Entregado el {dateTime(order.deliveredAt)}</p>
            )}
            {order.cancelledAt && (
              <p className="text-xs text-muted-foreground">Cancelado el {dateTime(order.cancelledAt)}</p>
            )}
          </div>
        </div>

        {/* Servicios y pagos como la cuenta del cliente: texto plano, total
            abajo con raya. */}
        <div className="space-y-1.5 text-sm">
          {order.ServiceOrderItem.map((i) => (
            <div key={i.id} className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                {i.quantity > 1 && <span className="tabular-nums">{i.quantity} x </span>}
                {i.description}
                {itemDetailLines(i).map((d, idx) => (
                  <span key={idx} className="block whitespace-pre-wrap text-xs text-muted-foreground">
                    {d}
                  </span>
                ))}
              </span>
              <span className="shrink-0 tabular-nums">{money(Number(i.price) * i.quantity)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t-2 border-foreground pt-2 font-bold">
            <span>Total</span>
            <span className="tabular-nums">{money(total)}</span>
          </div>
          {order.ServiceOrderPayment.map((p) => (
            <div key={p.id} className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-muted-foreground">
                {p.kind === "Devolucion" ? "Devolución" : "Pago"} · {p.method} · {dateTime(p.date)}
                <span className="block text-xs">Recibió {p.User.name}</span>
              </span>
              <span
                className={cn(
                  "shrink-0 font-semibold tabular-nums",
                  p.kind === "Devolucion" ? "text-my-red-dark" : "text-my-green-dark"
                )}
              >
                {p.kind === "Devolucion" ? "+" : "−"}
                {money(Number(p.amount))}
              </span>
            </div>
          ))}
          {order.status !== "Cancelado" && (
            <div className="flex justify-between font-bold">
              <span>{rest > 0 ? "Resta" : "Pagado completo"}</span>
              <span className={cn("tabular-nums", rest > 0 && "text-my-red-dark")}>{money(rest)}</span>
            </div>
          )}
        </div>

        {/* Acciones del flujo, mientras está por entregar. */}
        {pending && panel === null && (
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ready ? (
                waLink ? (
                  <Button variant="outline" className="cursor-pointer" asChild>
                    <a href={waLink} target="_blank" rel="noopener noreferrer">
                      <MessageCircle />
                      Avisar por WhatsApp
                    </a>
                  </Button>
                ) : (
                  <Button variant="outline" disabled>
                    <MessageCircle />
                    Sin teléfono para avisar
                  </Button>
                )
              ) : (
                <Button
                  variant="outline"
                  className="cursor-pointer"
                  disabled={!!busy}
                  onClick={() =>
                    call("ready", `/api/service-orders/${order.id}/ready`, { ready: true }, `${order.folio} listo para recoger`)
                  }
                >
                  {busy === "ready" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                  Marcar listo
                </Button>
              )}
              {rest > 0 && (
                <Button variant="outline" className="cursor-pointer" disabled={!!busy} onClick={() => openPanel("anticipo")}>
                  <Wallet />
                  Anticipo
                </Button>
              )}
              <Button
                className={cn("cursor-pointer", rest === 0 && "sm:col-span-1", rest > 0 && "sm:col-span-2")}
                disabled={!!busy}
                onClick={() => openPanel("entregar")}
              >
                <PackageCheck />
                {rest > 0 ? "Entregar y cobrar" : "Entregar"}
              </Button>
            </div>
            {ready && (
              <button
                type="button"
                disabled={!!busy}
                onClick={() =>
                  call("ready", `/api/service-orders/${order.id}/ready`, { ready: false }, `${order.folio} regresó a En proceso`)
                }
                className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <Undo2 className="size-3.5" />
                Todavía no está listo
              </button>
            )}
          </div>
        )}

        {pending && panel === "anticipo" && (
          <div className="space-y-3 rounded-lg border p-3">
            <p className="text-sm">
              ¿Cuánto deja el cliente? Resta <span className="font-semibold">{money(rest)}</span>.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Input
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
              />
              <MethodSelect value={method} onChange={setMethod} />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 cursor-pointer px-2 text-xs text-muted-foreground"
              onClick={() => setAmount(rest.toFixed(2))}
            >
              Paga todo ({money(rest)})
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 cursor-pointer" onClick={() => setPanel(null)} disabled={!!busy}>
                Regresar
              </Button>
              <Button
                className="flex-1 cursor-pointer"
                disabled={!!busy || !amountValid}
                onClick={() =>
                  call(
                    "pay",
                    `/api/service-orders/${order.id}/payments`,
                    { amount: amountValue.toFixed(2), method },
                    `Anticipo de ${money(amountValue)} registrado`
                  )
                }
              >
                {busy === "pay" ? <Loader2 className="animate-spin" /> : <Wallet />}
                Registrar {amountValid ? money(amountValue) : "anticipo"}
              </Button>
            </div>
          </div>
        )}

        {pending && panel === "entregar" && (
          <div className="space-y-3 rounded-lg border p-3">
            {rest > 0 ? (
              <>
                <p className="text-sm">
                  El cliente paga <span className="font-semibold">{money(rest)}</span>
                  {paid > 0 && ` (ya dejó ${money(paid)})`}. ¿Cómo pagó?
                </p>
                <MethodSelect value={method} onChange={setMethod} />
              </>
            ) : (
              <p className="text-sm">Ya está pagado completo. ¿Se lo llevan?</p>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 cursor-pointer" onClick={() => setPanel(null)} disabled={!!busy}>
                Regresar
              </Button>
              <Button
                className="flex-1 cursor-pointer"
                disabled={!!busy}
                onClick={() =>
                  call(
                    "deliver",
                    `/api/service-orders/${order.id}/deliver`,
                    rest > 0 ? { paymentMethod: method } : {},
                    rest > 0 ? `Pedido ${order.folio} entregado y cobrado` : `Pedido ${order.folio} entregado`,
                    (d) => (d as { order: ApiServiceOrder }).order
                  )
                }
              >
                {busy === "deliver" ? <Loader2 className="animate-spin" /> : rest > 0 ? <HandCoins /> : <PackageCheck />}
                {rest > 0 ? `Cobrar ${money(rest)} y entregar` : "Entregar"}
              </Button>
            </div>
          </div>
        )}

        {/* Cancelar: confirmación aquí mismo, en rojo; con anticipo se
            pregunta qué pasa con ese dinero. */}
        {pending && panel === "cancelar" && (
          <div className="space-y-3 rounded-lg border border-my-red bg-my-red-light/40 p-3 text-sm">
            <p className="font-semibold text-my-red-dark">¿Cancelar el pedido {order.folio}?</p>
            <p className="text-muted-foreground">Úsalo si el cliente ya no va a recoger. Queda como cancelado.</p>
            {paid > 0 && (
              <div className="space-y-2">
                <p>
                  Dejó <span className="font-semibold">{money(paid)}</span>. ¿Qué hacemos con ese dinero?
                </p>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="deposit-choice"
                    checked={depositChoice === "devolver"}
                    onChange={() => setDepositChoice("devolver")}
                    className="cursor-pointer accent-foreground"
                  />
                  Se le devuelve al cliente
                </label>
                {depositChoice === "devolver" && (
                  <div className="pl-6">
                    <Select value={refundMethod} onValueChange={(v) => setRefundMethod(v as Method)}>
                      <SelectTrigger className="w-full cursor-pointer bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        <SelectItem value="Efectivo">En efectivo (sale de la caja)</SelectItem>
                        <SelectItem value="Transferencia">Por transferencia</SelectItem>
                        <SelectItem value="Tarjeta">A la tarjeta</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="deposit-choice"
                    checked={depositChoice === "quedar"}
                    onChange={() => setDepositChoice("quedar")}
                    className="cursor-pointer accent-foreground"
                  />
                  Se queda la tienda con el anticipo
                </label>
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 cursor-pointer bg-background" onClick={() => setPanel(null)} disabled={!!busy}>
                Regresar
              </Button>
              <Button
                className="flex-1 cursor-pointer bg-my-red-dark text-white hover:bg-my-red-dark/90"
                disabled={!!busy}
                onClick={() =>
                  call(
                    "cancel",
                    `/api/service-orders/${order.id}/cancel`,
                    paid > 0 ? { deposit: depositChoice, refundMethod } : {},
                    `Pedido ${order.folio} cancelado`
                  )
                }
              >
                {busy === "cancel" ? <Loader2 className="animate-spin" /> : <Ban />}
                Sí, cancelar
              </Button>
            </div>
          </div>
        )}

        {/* Secundarias: editar, imprimir, PDF, ver ticket y cancelar. */}
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {pending && !order.Sale && (
            <Button variant="ghost" size="sm" className="cursor-pointer" disabled={!!busy} onClick={() => onEdit(order)}>
              <Pencil />
              Editar
            </Button>
          )}
          <Button variant="ghost" size="sm" className="cursor-pointer" disabled={!!busy} onClick={handlePrint}>
            {busy === "print" ? <Loader2 className="animate-spin" /> : <Printer />}
            Imprimir ticket
          </Button>
          <Button variant="ghost" size="sm" className="cursor-pointer" disabled={!!busy} onClick={handlePdf}>
            {busy === "pdf" ? <Loader2 className="animate-spin" /> : <FileDown />}
            PDF
          </Button>
          <Button variant="ghost" size="sm" className="cursor-pointer" onClick={() => setShowTicket((v) => !v)}>
            <ChevronDown className={cn("transition-transform", showTicket && "rotate-180")} />
            {showTicket ? "Ocultar ticket" : "Ver ticket"}
          </Button>
          {pending && !order.Sale && panel !== "cancelar" && (
            <Button
              variant="ghost"
              size="sm"
              className="cursor-pointer text-my-red-dark hover:bg-my-red-light hover:text-my-red-dark sm:ml-auto"
              disabled={!!busy}
              onClick={() => openPanel("cancelar")}
            >
              <Ban />
              Cancelar pedido
            </Button>
          )}
          {pending && order.Sale && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground sm:ml-auto">
              Ya pagado: no se edita ni se cancela
              <InfoTip side="left">
                Al quedar pagado completo se creó su venta y ya cuenta en el corte del negocio. Para entregarlo,
                usa &quot;Entregar&quot;.
              </InfoTip>
            </span>
          )}
        </div>

        {/* El ticket siempre está montado (para imprimir); sólo se ve al
            desplegarlo. */}
        <div className={cn(!showTicket && "hidden")}>
          <TicketPreview>
            <ServiceOrderTicket ref={ticketRef} order={ticketData(order)} />
          </TicketPreview>
        </div>

        {order.status === "Entregado" && order.Sale && (
          <p className="text-xs text-muted-foreground">
            Está en el Historial de Ventas con el folio {order.Sale.folio}.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
