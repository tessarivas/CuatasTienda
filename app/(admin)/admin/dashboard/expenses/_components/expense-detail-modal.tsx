"use client";

import * as React from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Ban, ImageIcon, ImagePlus, Loader2, PackagePlus, Pencil, Receipt } from "lucide-react";
import { CATEGORY_LABEL, SOURCE_LABEL } from "@/lib/expenses";
import { compressImage } from "@/lib/images/compress";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { formatMoney } from "../../sales/sales-utils";
import { ReceiptDialog } from "../../sales/_components/receipt-dialog";
import { type ApiExpense, formatExpenseDate, inventoryPieces, itemQuantityLabel } from "../expense-utils";

interface ExpenseDetailModalProps {
  expense: ApiExpense | null;
  onClose: () => void;
  // Cambió (comprobante o anulación): el padre reemplaza el renglón.
  onUpdated: (expense: ApiExpense) => void;
  // Al anular un gasto con mercancía, el inventario cambió.
  onInventoryChanged: () => void;
}

// Detalle de un gasto: sus renglones, de dónde salió el dinero, la foto de
// la factura (ver, adjuntar o reemplazar), "Editar" (página de editar) y
// "Anular gasto". La anulación se
// confirma aquí mismo, sin abrir otro diálogo encima.
export function ExpenseDetailModal({
  expense,
  onClose,
  onUpdated,
  onInventoryChanged,
}: ExpenseDetailModalProps) {
  const [confirming, setConfirming] = React.useState(false);
  const [isCancelling, setIsCancelling] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [viewReceipt, setViewReceipt] = React.useState(false);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const [shownId, setShownId] = React.useState<number | null>(null);
  if ((expense?.id ?? null) !== shownId) {
    setShownId(expense?.id ?? null);
    setConfirming(false);
  }

  if (!expense) return null;
  const pieces = inventoryPieces(expense);
  const cancelled = !!expense.cancelledAt;

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      const res = await fetch(`/api/expenses/${expense.id}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "No se pudo anular el gasto");
        return;
      }
      onUpdated(data);
      if (pieces > 0) onInventoryChanged();
      setConfirming(false);
      toast.success("Gasto anulado");
    } catch {
      toast.error("No se pudo anular el gasto");
    } finally {
      setIsCancelling(false);
    }
  };

  const handleUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const form = new FormData();
      form.append("file", await compressImage(file, "receipt"));
      const res = await fetch(`/api/expenses/${expense.id}/receipt`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "No se pudo subir la foto");
        return;
      }
      onUpdated({ ...expense, receiptUrl: data.receiptUrl });
      toast.success("Foto adjuntada");
    } catch {
      toast.error("No se pudo subir la foto");
    } finally {
      setIsUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const title = expense.vendor ? `Compra a ${expense.vendor}` : "Gasto";

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && !isCancelling && onClose()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <Receipt className="h-5 w-5" />
              {title}
              {cancelled && (
                <span className="rounded bg-my-red-light px-1.5 py-px text-xs font-semibold text-my-red-dark">
                  Anulado
                </span>
              )}
            </DialogTitle>
            <DialogDescription>
              {formatExpenseDate(expense.date)} · {CATEGORY_LABEL[expense.category]}
              {expense.invoiceFolio ? ` · Factura ${expense.invoiceFolio}` : " · Sin factura"}
            </DialogDescription>
          </DialogHeader>

          {/* Renglones como en la cuenta del cliente: texto plano, total abajo. */}
          <div className={cn("space-y-1.5 text-sm", cancelled && "text-muted-foreground line-through")}>
            {expense.ExpenseItem.length === 0 && (
              <p className="text-muted-foreground">Sin artículos.</p>
            )}
            {expense.ExpenseItem.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate">
                    {itemQuantityLabel(item) && (
                      <span className="tabular-nums">{itemQuantityLabel(item)} </span>
                    )}
                    {item.description}
                  </p>
                  {item.productId && (
                    <p className="flex items-center gap-1 text-xs text-my-green-dark">
                      <PackagePlus className="size-3.5" />
                      Al inventario: {item.quantity * item.packSize}{" "}
                      {item.quantity * item.packSize === 1 ? "pieza" : "piezas"} de {item.Product?.title ?? "producto"}
                    </p>
                  )}
                </div>
                <span className="shrink-0 tabular-nums">
                  {item.unitCost !== null ? formatMoney(Number(item.unitCost) * item.quantity) : ""}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between border-t-2 border-foreground pt-2 text-base font-bold">
              <span>Total pagado</span>
              <span className="tabular-nums">{formatMoney(Number(expense.total))}</span>
            </div>
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Pagado con</dt>
            <dd>{SOURCE_LABEL[expense.source]}</dd>
            <dt className="text-muted-foreground">Registró</dt>
            <dd>{expense.User?.name ?? "—"}</dd>
            {expense.notes && (
              <>
                <dt className="text-muted-foreground">Notas</dt>
                <dd className="whitespace-pre-wrap">{expense.notes}</dd>
              </>
            )}
          </dl>

          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUpload(file);
            }}
          />
          <div className="flex flex-wrap gap-2">
            {expense.receiptUrl && (
              <Button variant="outline" className="cursor-pointer" onClick={() => setViewReceipt(true)}>
                <ImageIcon />
                Ver factura
              </Button>
            )}
            <Button
              variant="outline"
              className="cursor-pointer"
              disabled={isUploading}
              onClick={() => fileInput.current?.click()}
            >
              {isUploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
              {isUploading ? "Subiendo..." : expense.receiptUrl ? "Reemplazar foto" : "Adjuntar foto"}
            </Button>
          </div>

          {confirming && (
            <div className="space-y-2 rounded-lg border border-my-red bg-my-red-light p-3 text-sm text-my-red-dark">
              <p className="font-semibold">¿Anular este gasto?</p>
              <p>
                Deja de contar en Gastos
                {expense.source === "Caja" ? " y el corte vuelve a esperar ese efectivo" : ""}.
                {pieces > 0 &&
                  ` Se sacan del inventario las ${pieces} ${pieces === 1 ? "pieza" : "piezas"} que entraron.`}{" "}
                Queda en la lista, tachado.
              </p>
            </div>
          )}

          {!cancelled && (
            <DialogFooter className="grid grid-cols-2 sm:flex">
              {confirming ? (
                <>
                  <Button
                    variant="outline"
                    className="cursor-pointer"
                    disabled={isCancelling}
                    onClick={() => setConfirming(false)}
                  >
                    Regresar
                  </Button>
                  <Button
                    variant="destructive"
                    className="cursor-pointer"
                    disabled={isCancelling}
                    onClick={handleCancel}
                  >
                    {isCancelling ? <Loader2 className="animate-spin" /> : <Ban />}
                    {isCancelling ? "Anulando..." : "Sí, anular"}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    className="cursor-pointer text-my-red-dark hover:bg-my-red-light hover:text-my-red-dark sm:mr-auto"
                    onClick={() => setConfirming(true)}
                  >
                    <Ban />
                    Anular gasto
                  </Button>
                  {/* Editar: todo menos lo que ya entró al inventario. */}
                  <Button variant="outline" className="cursor-pointer" asChild>
                    <Link href={`/admin/dashboard/expenses/new?editar=${expense.id}`}>
                      <Pencil />
                      Editar
                    </Link>
                  </Button>
                </>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
      <ReceiptDialog
        url={viewReceipt ? expense.receiptUrl : null}
        title={title}
        onClose={() => setViewReceipt(false)}
      />
    </>
  );
}
