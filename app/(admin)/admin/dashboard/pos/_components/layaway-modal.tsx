"use client";

import * as React from "react";
import { type CartItem, type Client, type PaymentMethod } from "@/lib/data";
import { type ApiClient } from "@/lib/clients/normalize";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Check, Loader2, ShoppingBag, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

export type LayawayResult = { client: ApiClient; pieces: number };

interface LayawayModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  // El carrito trae descuentos o promociones: el apartado no los lleva.
  hasDiscounts: boolean;
  clients: Client[];
  onDone: (result: LayawayResult) => void;
}

// Apartar el carrito de la caja (POST /api/layaways): elegir un cliente o
// registrarlo, revisar lo que se aparta (a precio de lista) y, si deja algo,
// el primer abono. Todo se guarda junto o nada.
export function LayawayModal({
  isOpen,
  onClose,
  cart,
  hasDiscounts,
  clients,
  onDone,
}: LayawayModalProps) {
  const [mode, setMode] = React.useState<"existing" | "new">("existing");
  const [search, setSearch] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [newName, setNewName] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [depositAmount, setDepositAmount] = React.useState("");
  const [depositMethod, setDepositMethod] = React.useState<PaymentMethod>("Efectivo");
  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  // Cada vez que se abre empieza limpio.
  React.useEffect(() => {
    if (isOpen) {
      setMode("existing");
      setSearch("");
      setSelectedId(null);
      setNewName("");
      setNewPhone("");
      setDepositAmount("");
      setDepositMethod("Efectivo");
      setError(null);
    }
  }, [isOpen]);

  const filteredClients = clients.filter((c) =>
    c.name.toLowerCase().includes(search.trim().toLowerCase())
  );
  const pieces = cart.reduce((n, item) => n + item.quantity, 0);
  const total = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const handleSubmit = async () => {
    if (isSaving) return;
    setError(null);

    if (mode === "existing" && !selectedId) {
      setError("Elige un cliente");
      return;
    }
    if (mode === "new" && !newName.trim()) {
      setError("Escribe el nombre del cliente");
      return;
    }
    const amount = depositAmount.trim();
    if (amount && (!MONEY_PATTERN.test(amount) || Number(amount) <= 0)) {
      setError("El abono debe ser un monto mayor a 0 con hasta dos decimales");
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/layaways", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "existing"
            ? { clientId: Number(selectedId) }
            : { newClient: { name: newName.trim(), cellphone: newPhone.trim() || null } }),
          items: cart.map((item) => ({
            productId: Number(item.product.id),
            quantity: item.quantity,
          })),
          deposit: amount ? { amount, method: depositMethod } : null,
        }),
      });
      if (!res.ok) {
        const { error: message } = await res.json();
        setError(message ?? "No se pudo crear el apartado");
        return;
      }
      onDone(await res.json());
    } catch {
      toast.error("No se pudo crear el apartado");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    // Mientras guarda no se puede cerrar (ni con Esc ni clic afuera).
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-lg md:max-w-3xl">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5" />
            Apartar para un cliente
          </DialogTitle>
          <DialogDescription>
            {pieces} {pieces === 1 ? "pieza" : "piezas"} · ${total.toFixed(2)}
          </DialogDescription>
        </DialogHeader>

        {/* Dos columnas desde md: (cliente | lo que se aparta + abono) para
            que el modal crezca a lo ancho y no a lo alto. En celular, una. */}
        <div className="-mx-1 grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto px-1 md:grid-cols-2 md:gap-6">
          {/* Cliente */}
          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Cliente</h3>
              <div className="flex rounded-md border p-0.5 text-sm">
                {(["existing", "new"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "cursor-pointer rounded px-3 py-1",
                      mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                    )}
                  >
                    {m === "existing" ? "Existente" : "Nuevo"}
                  </button>
                ))}
              </div>
            </div>

            {mode === "existing" ? (
              <>
                <Input
                  placeholder="Buscar cliente por nombre..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div className="max-h-48 overflow-y-auto rounded-lg border md:max-h-72">
                  {filteredClients.length === 0 ? (
                    <p className="p-4 text-center text-sm text-muted-foreground">
                      No se encontraron clientes.
                    </p>
                  ) : (
                    filteredClients.map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        // Otro clic sobre el elegido lo quita.
                        onClick={() =>
                          setSelectedId((prev) => (prev === client.id ? null : client.id))
                        }
                        aria-pressed={selectedId === client.id}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted/50",
                          selectedId === client.id && "bg-muted"
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">{client.name}</span>
                        <span className="shrink-0 text-muted-foreground">{client.phone}</span>
                        <Check
                          className={cn(
                            "h-4 w-4 shrink-0",
                            selectedId === client.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                      </button>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="layaway-name">Nombre</Label>
                  <Input
                    id="layaway-name"
                    value={newName}
                    maxLength={100}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="layaway-phone">Teléfono (opcional)</Label>
                  <Input
                    id="layaway-phone"
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                  />
                </div>
              </div>
            )}
          </section>

          <div className="flex min-w-0 flex-col gap-5 md:border-l md:pl-6">
          <Separator className="md:hidden" />

          {/* Lo que se aparta, a precio de lista */}
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Se aparta</h3>
            {hasDiscounts && (
              <div className="flex gap-2 rounded-md bg-my-yellow-light p-3 text-sm text-my-yellow-dark">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Los apartados se guardan a precio de lista: no llevan los
                  descuentos ni las promociones del carrito.
                </p>
              </div>
            )}
            {cart.map((item) => (
              <div key={item.product.id} className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  {item.quantity} × {item.product.title}
                </span>
                <span className="shrink-0 tabular-nums">
                  ${(item.product.price * item.quantity).toFixed(2)}
                </span>
              </div>
            ))}
            <div className="flex justify-between border-t-2 border-foreground pt-2 text-sm font-semibold">
              <span>Total del apartado</span>
              <span className="tabular-nums">${total.toFixed(2)}</span>
            </div>
          </section>

          <Separator />

          {/* Primer abono */}
          <section className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold">Primer abono (opcional)</h3>
              <p className="text-xs text-muted-foreground">
                El efectivo va a la caja de apartados.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                inputMode="decimal"
                placeholder="$0.00"
                aria-label="Monto del abono"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
              />
              <Select
                value={depositMethod}
                onValueChange={(v) => setDepositMethod(v as PaymentMethod)}
              >
                <SelectTrigger className="w-full cursor-pointer" aria-label="Método del abono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Efectivo">Efectivo</SelectItem>
                  <SelectItem value="Tarjeta">Tarjeta</SelectItem>
                  <SelectItem value="Transferencia">Transferencia</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </section>

          {error && <p className="text-sm text-my-red-dark">{error}</p>}
          </div>
        </div>

        <DialogFooter className="shrink-0">
          <Button
            variant="outline"
            className="cursor-pointer"
            disabled={isSaving}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button className="cursor-pointer" disabled={isSaving} onClick={handleSubmit}>
            {isSaving ? <Loader2 className="animate-spin" /> : <ShoppingBag />}
            {isSaving ? "Apartando..." : "Apartar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
