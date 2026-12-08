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
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Check, ClipboardCopy, PackageSearch } from "lucide-react";
import { storeDateString } from "@/lib/store-time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { InfoTip } from "../../_components/info-tip";
import { materialLine } from "@/lib/services/materials";
import {
  type ApiServiceOrder,
  type OrderStage,
  STAGE_LABEL,
  orderStage,
  supplierName,
} from "../service-order-utils";

// Qué pedidos entran: los que todavía se trabajan (lo normal: es lo que falta
// comprar), todos los por entregar, o todos los que no estén cancelados.
type Scope = "EnProceso" | "PorEntregar" | "Todos";
const SCOPE_LABEL: Record<Scope, string> = {
  EnProceso: STAGE_LABEL.EnProceso,
  PorEntregar: "En proceso y listos",
  Todos: "Todos (menos cancelados)",
};
const inScope = (stage: OrderStage, scope: Scope) =>
  scope === "EnProceso"
    ? stage === "EnProceso"
    : scope === "PorEntregar"
      ? stage === "EnProceso" || stage === "Listo"
      : stage !== "Cancelado";

// Cómo se arma el texto: juntando lo igual (servicio + color + talla) para
// pedirlo de una vez, o pedido por pedido.
type Mode = "juntar" | "porPedido";

const dayOf = (iso: string) => storeDateString(new Date(iso));
const fmtDay = (ymd: string) => ymd.split("-").reverse().join("/");


interface SupplyListDialogProps {
  open: boolean;
  onClose: () => void;
  orders: ApiServiceOrder[];
}

// "Lista para pedir": arma un texto con lo que hay que comprarle a quien nos
// surte (prendas, tazas, rompecabezas…) a partir de los pedidos de servicio:
// el material liso de cada servicio (prenda: tipo, tela, cuello, manga,
// color y talla; u otro material), sumando lo idéntico. Se elige el negocio,
// qué pedidos (en proceso, por entregar…), desde qué fecha y qué servicios,
// y se copia. No guarda nada.
export function SupplyListDialog({ open, onClose, orders }: SupplyListDialogProps) {
  const [scope, setScope] = React.useState<Scope>("EnProceso");
  const [from, setFrom] = React.useState("");
  const [supplierId, setSupplierId] = React.useState<string>("todos");
  // Servicios excluidos (por id de producto); vacío = todos.
  const [excluded, setExcluded] = React.useState<Set<number>>(new Set());
  const [mode, setMode] = React.useState<Mode>("juntar");
  const [withNotes, setWithNotes] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  // Pedidos que entran por estado, fecha y negocio.
  const scoped = orders.filter(
    (o) =>
      inScope(orderStage(o), scope) &&
      (!from || dayOf(o.createdAt) >= from) &&
      (supplierId === "todos" || String(o.Supplier.id) === supplierId)
  );

  // Negocios que tienen pedidos (para el filtro).
  const suppliers = [...new Map(orders.map((o) => [o.Supplier.id, supplierName(o)])).entries()];

  // Servicios que aparecen en esos pedidos, con cuántas piezas suman.
  const services = new Map<number, { title: string; pieces: number }>();
  for (const o of scoped) {
    for (const i of o.ServiceOrderItem) {
      const s = services.get(i.productId) ?? { title: i.Product.title, pieces: 0 };
      s.pieces += i.quantity;
      services.set(i.productId, s);
    }
  }
  const serviceList = [...services.entries()].sort((a, b) => a[1].title.localeCompare(b[1].title, "es"));

  const text = (() => {
    const lines: string[] = [];
    const items = scoped.flatMap((o) =>
      o.ServiceOrderItem.filter((i) => !excluded.has(i.productId)).map((i) => ({ order: o, item: i }))
    );
    if (items.length === 0) return "";
    type Item = ApiServiceOrder["ServiceOrderItem"][number];
    // Lo que se pide: el material liso si el pedido lo trae ("Camiseta
    // algodón cuello redondo manga corta, negro, talla L juvenil"); si no,
    // el servicio con su color y talla.
    const lineOf = (i: Item) => materialLine(i.ServiceOrderItemMaterial) ?? i.Product.title;
    // Encabezado del grupo: el tipo de prenda, "Otros materiales" o el servicio.
    const groupOf = (i: Item) => {
      const m = i.ServiceOrderItemMaterial;
      return m?.kind === "Prenda" && m.garment ? m.garment : m?.kind === "Otro" ? "Otros materiales" : i.Product.title;
    };

    lines.push(`Pedido ${storeDateString().split("-").reverse().join("/")}`);
    if (from) lines.push(`Pedidos desde el ${fmtDay(from)}`);
    lines.push("");

    if (mode === "juntar") {
      // Por tipo de prenda o material; dentro, lo idéntico sumado.
      const byService = new Map<string, Map<string, number>>();
      for (const { item } of items) {
        const group = byService.get(groupOf(item)) ?? new Map<string, number>();
        const key = lineOf(item);
        group.set(key, (group.get(key) ?? 0) + item.quantity);
        byService.set(groupOf(item), group);
      }
      let total = 0;
      for (const [title, group] of [...byService.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"))) {
        const sum = [...group.values()].reduce((a, b) => a + b, 0);
        total += sum;
        lines.push(`${title} (${sum})`);
        for (const [key, qty] of [...group.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"))) {
          lines.push(`• ${qty} × ${key}`);
        }
        lines.push("");
      }
      lines.push(`Total: ${total} ${total === 1 ? "pieza" : "piezas"}`);
    } else {
      // Pedido por pedido, con su folio y cliente.
      let total = 0;
      for (const o of scoped) {
        const own = items.filter((x) => x.order.id === o.id);
        if (own.length === 0) continue;
        lines.push(`${o.folio} · ${o.customerName}`);
        for (const { item } of own) {
          total += item.quantity;
          lines.push(`• ${item.quantity} × ${lineOf(item)}`);
          if (withNotes && item.notes) lines.push(`  ${item.notes}`);
        }
        lines.push("");
      }
      lines.push(`Total: ${total} ${total === 1 ? "pieza" : "piezas"}`);
    }
    return lines.join("\n");
  })();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Lista copiada");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar; selecciona el texto y cópialo a mano");
    }
  };

  const toggleService = (id: number, on: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageSearch className="h-5 w-5" />
            Lista para pedir
          </DialogTitle>
          <DialogDescription>
            Lo que hay que comprar para los pedidos (prendas, tazas…), listo para copiar y mandar a quien nos
            surte. No guarda nada.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
          {/* Filtros */}
          <div className="space-y-4 text-sm md:col-span-2">
            <div className="space-y-1.5">
              <Label>Negocio</Label>
              <Select value={supplierId} onValueChange={(v) => { setSupplierId(v); setExcluded(new Set()); }}>
                <SelectTrigger className="w-full cursor-pointer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value="todos">Todo el colectivo</SelectItem>
                  {suppliers.map(([id, name]) => (
                    <SelectItem key={id} value={String(id)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="gap-1.5">
                Qué pedidos
                <InfoTip>
                  &quot;En proceso&quot; es lo normal: los que todavía no se hacen y para los que falta material.
                </InfoTip>
              </Label>
              <Select value={scope} onValueChange={(v) => setScope(v as Scope)}>
                <SelectTrigger className="w-full cursor-pointer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {(Object.keys(SCOPE_LABEL) as Scope[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {SCOPE_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="supply-from">
                Registrados desde <span className="font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <Input id="supply-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label>Qué servicios</Label>
              {serviceList.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hay pedidos con estos filtros.</p>
              ) : (
                <div className="space-y-1.5 rounded-lg border p-2">
                  {serviceList.map(([id, s]) => (
                    <label key={id} className="flex cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={!excluded.has(id)}
                        onCheckedChange={(v) => toggleService(id, v === true)}
                      />
                      <span className="min-w-0 flex-1 truncate">{s.title}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{s.pieces}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Cómo se ve la lista</Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["juntar", "Juntar iguales"],
                    ["porPedido", "Por pedido"],
                  ] as [Mode, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "cursor-pointer rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                      mode === m ? "border-foreground bg-foreground text-background" : "hover:bg-muted"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {mode === "juntar"
                  ? "Suma lo del mismo color y talla: lo que se le pide a quien surte."
                  : "Cada pedido con su folio y cliente: para revisar o repartir el trabajo."}
              </p>
              {mode === "porPedido" && (
                <label className="flex cursor-pointer items-center gap-2 pt-1">
                  <Checkbox checked={withNotes} onCheckedChange={(v) => setWithNotes(v === true)} />
                  Incluir las notas de cada servicio
                </label>
              )}
            </div>
          </div>

          {/* Vista previa del texto, tal cual se copia. */}
          <div className="flex min-w-0 flex-col gap-2 md:col-span-3">
            <Textarea
              readOnly
              value={text || "No hay nada que pedir con estos filtros."}
              className="min-h-72 flex-1 resize-none font-mono text-xs md:text-xs"
              aria-label="Lista para pedir"
            />
            <div>
              <Button className="w-full cursor-pointer" disabled={!text} onClick={copy}>
                {copied ? <Check /> : <ClipboardCopy />}
                {copied ? "Copiado" : "Copiar texto"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
