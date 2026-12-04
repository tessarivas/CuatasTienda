"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Ban, ImageIcon, Loader2, Printer, Receipt } from "lucide-react";
import { ReceiptDialog } from "./receipt-dialog";
import { CancelSaleDialog, type CancelSaleResult } from "./cancel-sale-dialog";
import { isCancellableSale } from "@/lib/sales/cancel";
import {
  type ApiSaleRow,
  cancelledAmount,
  formatMoney,
  formatSaleDate,
  methodLabel,
  saleOrigin,
} from "../sales-utils";
import { SaleTicket, TicketPreview } from "../../_components/ticket";
import { printTicket } from "@/lib/print-ticket";
import { toast } from "@/lib/toast";

interface SaleDetailModalProps {
  sale: ApiSaleRow | null;
  onClose: () => void;
  // Sin esto (p. ej. el ticket abierto desde los movimientos de un negocio)
  // no se ofrece "Cancelar venta": esa pantalla no sabría actualizarse.
  onCancelled?: (result: CancelSaleResult) => void;
}

// Ticket de una venta del historial: la misma vista que "¡Venta
// completada!" en la caja (y que la impresión), más el proveedor de cada
// producto, que sólo se ve aquí y no se imprime. Se puede reimprimir, y una
// venta de caja del mes en curso o el anterior se puede cancelar (toda o
// algunas piezas).
export function SaleDetailModal({ sale, onClose, onCancelled }: SaleDetailModalProps) {
  const [showReceipt, setShowReceipt] = React.useState(false);
  const [isPrinting, setIsPrinting] = React.useState(false);
  const [isCancelOpen, setIsCancelOpen] = React.useState(false);
  const ticketRef = React.useRef<HTMLDivElement>(null);
  if (!sale) return null;
  const canCancel = !!onCancelled && isCancellableSale(sale);

  const handlePrint = async () => {
    if (!ticketRef.current || isPrinting) return;
    setIsPrinting(true);
    try {
      await printTicket(ticketRef.current);
    } catch (err) {
      console.error("Imprimir ticket falló", err);
      toast.error("No se pudo imprimir el ticket");
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <>
      <Dialog
        open={!!sale && !isCancelOpen}
        onOpenChange={(open) => {
          if (!open) {
            setShowReceipt(false);
            setIsCancelOpen(false);
            onClose();
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Venta {sale.folio ?? `#${sale.id}`}
            </DialogTitle>
            <DialogDescription>
              {formatSaleDate(sale.date)} · {sale.Client ? `Apartado de ${sale.Client.name}` : saleOrigin(sale)} ·{" "}
              {methodLabel(sale.paymentMethod)}
            </DialogDescription>
          </DialogHeader>

          {sale.cancelledAt ? (
            // Cancelada completa: ya no tiene renglones; se muestra lo que
            // se canceló, cuándo, quién y cuánto se regresó. Sin ticket.
            <div className="flex flex-col gap-3 text-sm">
              <span className="w-fit rounded bg-my-red-light px-1.5 py-px text-xs font-semibold text-my-red-dark">
                Cancelada
              </span>
              {sale.SaleCancellation.map((c, idx) => (
                <div key={idx} className="flex flex-col gap-1">
                  {c.Items.map((item, i) => (
                    <div key={i} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {item.quantity} × {item.Product.title}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatMoney(Number(item.finalPrice) * item.quantity)}
                      </span>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    Cancelado el {formatSaleDate(c.createdAt)} por {c.User.name}
                  </p>
                </div>
              ))}
              <div className="flex justify-between border-t-2 border-foreground pt-2 font-semibold">
                <span>Regresado al cliente</span>
                <span className="tabular-nums">{formatMoney(cancelledAmount(sale))}</span>
              </div>
            </div>
          ) : (
            <TicketPreview>
              <SaleTicket ref={ticketRef} sale={sale} showSuppliers />
            </TicketPreview>
          )}

          <DialogFooter>
            {canCancel && (
              <Button
                variant="outline"
                className="cursor-pointer text-my-red-dark hover:text-my-red-dark sm:mr-auto"
                onClick={() => setIsCancelOpen(true)}
              >
                <Ban />
                Cancelar venta
              </Button>
            )}
            {/* Comprobante de tarjeta/transferencia, adjuntado en el Corte
                de Caja. Sin comprobante (pendiente o efectivo) no se ve. */}
            {sale.receiptUrl && (
              <Button
                variant="outline"
                className={canCancel ? "cursor-pointer" : "cursor-pointer sm:mr-auto"}
                onClick={() => setShowReceipt(true)}
              >
                <ImageIcon />
                Ver comprobante adjunto
              </Button>
            )}
            {!sale.cancelledAt && (
              <Button onClick={handlePrint} disabled={isPrinting} className="cursor-pointer">
                {isPrinting ? <Loader2 className="animate-spin" /> : <Printer />}
                Reimprimir ticket
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ReceiptDialog
        url={showReceipt ? sale.receiptUrl : null}
        title={`Venta ${sale.folio ?? `#${sale.id}`}`}
        onClose={() => setShowReceipt(false)}
      />
      {canCancel && (
        <CancelSaleDialog
          sale={sale}
          open={isCancelOpen}
          onClose={() => setIsCancelOpen(false)}
          onCancelled={(result) => {
            setIsCancelOpen(false);
            onCancelled?.(result);
          }}
        />
      )}
    </>
  );
}
