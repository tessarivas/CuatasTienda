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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Ban, Minus, Plus } from "lucide-react";
import { planCancellation } from "@/lib/sales/cancel";
import { toast } from "@/lib/toast";
import { type ApiSaleRow, formatMoney } from "../sales-utils";

export type CancelSaleResult = {
  // La venta como quedó (cancelledAt si se cancelaron todas sus piezas).
  sale: ApiSaleRow;
  // Piezas canceladas por producto, para regresarlas al inventario en pantalla.
  returned: { productId: number; type: "PRODUCT" | "SERVICE"; quantity: number }[];
};

interface CancelSaleDialogProps {
  sale: ApiSaleRow;
  open: boolean;
  onClose: () => void;
  onCancelled: (result: CancelSaleResult) => void;
}

// Cancelar una venta de caja en dos pasos: primero se eligen las piezas
// (todas por defecto = la venta completa) y se ve cuánto se le regresa al
// cliente; luego una confirmación aparte, para que un clic por error no
// cancele nada.
export function CancelSaleDialog({ sale, open, onClose, onCancelled }: CancelSaleDialogProps) {
  const folio = sale.folio ?? `#${sale.id}`;
  const allPieces = React.useCallback(
    () => new Map(sale.SaleItem.map((item) => [item.id, item.quantity])),
    [sale]
  );
  const [selected, setSelected] = React.useState<Map<number, number>>(allPieces);
  const [confirming, setConfirming] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  // Cada vez que se abre empieza con la venta completa elegida.
  React.useEffect(() => {
    if (open) {
      setSelected(allPieces());
      setConfirming(false);
    }
  }, [open, allPieces]);

  const plan = planCancellation(
    sale.SaleItem.map((item) => ({
      id: item.id,
      quantity: item.quantity,
      finalPrice: Number(item.finalPrice),
      discount: Number(item.discount),
    })),
    Number(sale.discount),
    selected
  );
  const isWholeSale = plan.lines.every((line) => line.quantity === 0);

  const setPieces = (itemId: number, quantity: number) =>
    setSelected((prev) => new Map(prev).set(itemId, quantity));

  const close = () => {
    if (!isSaving) onClose();
  };

  const handleConfirm = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/sales/${sale.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [...selected]
            .filter(([, quantity]) => quantity > 0)
            .map(([saleItemId, quantity]) => ({ saleItemId, quantity })),
        }),
      });
      if (!res.ok) {
        const { error: message } = await res.json();
        toast.error(message ?? "No se pudo cancelar la venta");
        setConfirming(false);
        return;
      }
      const { sale: updated }: { sale: ApiSaleRow } = await res.json();
      toast.success(
        !updated.cancelledAt
          ? `Se cancelaron ${plan.pieces} ${plan.pieces === 1 ? "pieza" : "piezas"} de la venta ${folio}`
          : `Venta ${folio} cancelada`
      );
      onCancelled({
        sale: updated,
        returned: sale.SaleItem.filter((item) => (selected.get(item.id) ?? 0) > 0).map((item) => ({
          productId: item.Product.id,
          type: item.Product.type,
          quantity: selected.get(item.id)!,
        })),
      });
    } catch {
      toast.error("No se pudo cancelar la venta");
      setConfirming(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open && !confirming} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ban className="h-5 w-5" />
              Cancelar venta {folio}
            </DialogTitle>
            <DialogDescription>
              Elige qué piezas se cancelan. Regresan al inventario como si no
              se hubieran vendido.
            </DialogDescription>
          </DialogHeader>

          <div className="flex max-h-80 flex-col gap-3 overflow-y-auto">
            {sale.SaleItem.map((item) => {
              const pieces = selected.get(item.id) ?? 0;
              return (
                <div key={item.id} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {item.description ?? item.Product.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {item.quantity} × {formatMoney(Number(item.finalPrice))}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 cursor-pointer"
                      aria-label="Una pieza menos"
                      disabled={pieces === 0}
                      onClick={() => setPieces(item.id, pieces - 1)}
                    >
                      <Minus />
                    </Button>
                    <span className="w-14 text-center text-sm tabular-nums">
                      {pieces} de {item.quantity}
                    </span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 cursor-pointer"
                      aria-label="Una pieza más"
                      disabled={pieces === item.quantity}
                      onClick={() => setPieces(item.id, pieces + 1)}
                    >
                      <Plus />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <Separator />
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>Total cobrado</span>
              <span className="tabular-nums">{formatMoney(Number(sale.total))}</span>
            </div>
            {!isWholeSale && (
              <div className="flex justify-between text-muted-foreground">
                <span>Queda la venta en</span>
                <span className="tabular-nums">{formatMoney(plan.total)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-semibold">
              <span>Regresar al cliente</span>
              <span className="tabular-nums text-my-red-dark">{formatMoney(plan.refund)}</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" className="cursor-pointer" onClick={close}>
              Volver
            </Button>
            <Button
              className="cursor-pointer bg-destructive text-white hover:bg-destructive/90"
              disabled={plan.pieces === 0}
              onClick={() => setConfirming(true)}
            >
              <Ban />
              {isWholeSale ? "Cancelar venta" : "Cancelar piezas"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Segundo paso: confirmación. Mientras guarda no se puede cerrar. */}
      <AlertDialog
        open={open && confirming}
        onOpenChange={(o) => {
          if (!o && !isSaving) setConfirming(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isWholeSale ? `¿Cancelar la venta ${folio}?` : `¿Cancelar piezas de la venta ${folio}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isWholeSale
                ? "La venta quedará como cancelada en el historial y ya no contará en el corte. "
                : `La venta quedará en ${formatMoney(plan.total)}. `}
              {plan.pieces === 1 ? "La pieza regresa" : `Las ${plan.pieces} piezas regresan`} al
              inventario y le devuelves{" "}
              <span className="font-medium text-foreground">{formatMoney(plan.refund)}</span> al
              cliente. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer" disabled={isSaving}>
              No, volver
            </AlertDialogCancel>
            <AlertDialogAction
              className="cursor-pointer bg-destructive text-white hover:bg-destructive/90"
              disabled={isSaving}
              onClick={(e) => {
                e.preventDefault();
                handleConfirm();
              }}
            >
              <Ban />
              {isSaving ? "Cancelando..." : isWholeSale ? "Sí, cancelar venta" : "Sí, cancelar piezas"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
