"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ClipboardList,
  Facebook,
  Instagram,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  Shirt,
  Store,
  Trash2,
  User,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { type Product, type Supplier } from "@/lib/data";
import { storeDateString } from "@/lib/store-time";
import { cn } from "@/lib/utils";
import { InfoTip } from "../../_components/info-tip";
import {
  FABRICS,
  FITS,
  GARMENTS,
  KID_SIZES,
  NECKS,
  SIZES,
  SLEEVES,
  materialLine,
  type MaterialFields,
} from "@/lib/services/materials";
import {
  type ApiServiceOrder,
  type OrderChannel,
  CHANNELS,
  CHANNEL_LABEL,
  orderPaid,
} from "../service-order-utils";

type Method = "Efectivo" | "Tarjeta" | "Transferencia";
// Anticipo al registrar: la tienda pide la mitad; se puede dejar sin
// anticipo, pagado completo u otro monto.
type DepositMode = "mitad" | "completo" | "ninguno" | "otro";

type Charge = { key: number; description: string; sign: "+" | "-"; amount: string };
type Row = {
  key: number;
  productId: string;
  description: string;
  quantity: string;
  basePrice: string;
  // Material a pedir (sólo negocios con orderMaterials).
  materialKind: "Prenda" | "Otro";
  garment: string;
  fabric: string;
  neck: string;
  sleeve: string;
  fit: string;
  material: string;
  size: string;
  color: string;
  notes: string;
  charges: Charge[];
};

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
let nextKey = 1;
const emptyRow = (): Row => ({
  key: nextKey++,
  productId: "",
  description: "",
  quantity: "1",
  basePrice: "",
  materialKind: "Prenda",
  garment: "",
  fabric: "",
  neck: "",
  sleeve: "",
  fit: "Unisex",
  material: "",
  size: "",
  color: "",
  notes: "",
  charges: [],
});

const CHANNEL_ICON: Record<OrderChannel, LucideIcon> = {
  WhatsApp: MessageCircle,
  Facebook: Facebook,
  Instagram: Instagram,
  EnTienda: Store,
};

const money = (n: number) =>
  `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cents = (s: string) => (MONEY_PATTERN.test(s.trim()) ? Math.round(Number(s) * 100) : null);

// Los campos de material de un renglón, como los lee materialLine.
const rowMaterial = (r: Row): MaterialFields => ({
  kind: r.materialKind,
  garment: r.garment || null,
  fabric: r.fabric || null,
  neck: r.neck || null,
  sleeve: r.sleeve || null,
  fit: r.fit || null,
  material: r.material.trim() || null,
  size: r.size || null,
  color: r.color.trim() || null,
});

// Lista de opciones del material; vacía = sin elegir.
function MaterialSelect({
  label,
  value,
  options,
  placeholder,
  help,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  placeholder: string;
  help?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="gap-1.5">
        {label}
        {help && <InfoTip>{help}</InfoTip>}
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full cursor-pointer">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map((o) => (
            <SelectItem key={o} value={o} className="cursor-pointer">
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// Precio por pieza de un servicio: base + ajustes (null si algo no es válido).
function unitCents(r: Row): number | null {
  const base = cents(r.basePrice);
  if (base === null) return null;
  let total = base;
  for (const c of r.charges) {
    const v = cents(c.amount);
    if (v === null || !c.description.trim()) return null;
    total += c.sign === "-" ? -v : v;
  }
  return total;
}

interface OrderFormProps {
  suppliers: Supplier[];
  products: Product[];
  // Con pedido: se edita (sólo si está "Por entregar"); sin él, uno nuevo.
  order?: ApiServiceOrder | null;
  // Pedido nuevo desde "Registrar" del inventario: ese servicio ya puesto.
  initialServiceId?: string | null;
  onSaved: (order: ApiServiceOrder) => void;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

// "Nuevo pedido" / "Editar pedido" de servicio (página propia; en modal no
// cabía). Cliente, por dónde llegó y para cuándo; los servicios de un negocio,
// cada uno con lo que dirá el ticket, cantidad, talla y color, precio base
// por pieza más ajustes (cargos extra o descuentos que ve el cliente) y
// notas; y el anticipo, que por regla de la tienda es la mitad.
export function OrderForm({
  suppliers,
  products,
  order,
  initialServiceId,
  onSaved,
  onCancel,
  onDirtyChange,
}: OrderFormProps) {
  const isEdit = !!order;
  const [supplierId, setSupplierId] = React.useState("");
  const [customerName, setCustomerName] = React.useState("");
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [channel, setChannel] = React.useState<OrderChannel | null>(null);
  const [promisedDate, setPromisedDate] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>(() => [emptyRow()]);
  const [depositMode, setDepositMode] = React.useState<DepositMode>("mitad");
  const [otherDeposit, setOtherDeposit] = React.useState("");
  const [depositMethod, setDepositMethod] = React.useState<Method>("Efectivo");
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pendingSupplier, setPendingSupplier] = React.useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState<number | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const today = React.useMemo(() => storeDateString(), []);

  // Carga inicial: el pedido a editar o el servicio que llegó del inventario.
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    if (order) {
      loaded.current = true;
      setSupplierId(String(order.Supplier.id));
      setCustomerName(order.customerName);
      setCustomerPhone(order.customerPhone ?? "");
      setChannel(order.channel);
      setPromisedDate(order.promisedDate ? order.promisedDate.slice(0, 10) : "");
      setRows(
        order.ServiceOrderItem.map((i) => ({
          key: nextKey++,
          productId: String(i.productId),
          description: i.description,
          quantity: String(i.quantity),
          basePrice: String(Number(i.basePrice ?? i.price)),
          materialKind: i.ServiceOrderItemMaterial?.kind ?? "Prenda",
          garment: i.ServiceOrderItemMaterial?.garment ?? "",
          fabric: i.ServiceOrderItemMaterial?.fabric ?? "",
          neck: i.ServiceOrderItemMaterial?.neck ?? "",
          sleeve: i.ServiceOrderItemMaterial?.sleeve ?? "",
          fit: i.ServiceOrderItemMaterial?.fit ?? "Unisex",
          material: i.ServiceOrderItemMaterial?.material ?? "",
          size: i.ServiceOrderItemMaterial?.size ?? "",
          color: i.ServiceOrderItemMaterial?.color ?? "",
          notes: i.notes ?? "",
          charges: i.ServiceOrderItemCharge.map((c) => ({
            key: nextKey++,
            description: c.description,
            sign: Number(c.amount) < 0 ? "-" : "+",
            amount: String(Math.abs(Number(c.amount))),
          })),
        }))
      );
    } else if (initialServiceId) {
      const initial = products.find((p) => p.id === initialServiceId);
      if (!initial) return; // los productos todavía no llegan
      loaded.current = true;
      setSupplierId(initial.supplierId);
      setRows([{ ...emptyRow(), productId: initial.id, description: initial.title, basePrice: String(initial.price) }]);
    } else {
      loaded.current = true;
    }
  }, [order, initialServiceId, products]);

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const touch = () => !dirty && setDirty(true);

  // Sólo los servicios marcados "Se hace por pedido" (más los que ya están en
  // el pedido, aunque no lo estén).
  const isOrderService = (p: Product) => p.type === "SERVICE" && p.status !== "Retirado" && !!p.byOrder;
  const services = products.filter(
    (p) =>
      p.type === "SERVICE" &&
      p.status !== "Retirado" &&
      p.supplierId === supplierId &&
      (p.byOrder || rows.some((r) => r.productId === p.id))
  );
  // El negocio del pedido pide "material a pedir" (prendas lisas…).
  const withMaterials = order
    ? !!order.Supplier.orderMaterials
    : !!suppliers.find((s) => String(s.id) === supplierId)?.orderMaterials;
  const suppliersWithServices = suppliers.filter(
    (s) => String(s.id) === supplierId || products.some((p) => isOrderService(p) && p.supplierId === String(s.id))
  );

  const updateRow = (key: number, patch: Partial<Row>) => {
    touch();
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  const updateCharge = (rowKey: number, chargeKey: number, patch: Partial<Charge>) =>
    updateRow(rowKey, {
      charges: rows.find((r) => r.key === rowKey)!.charges.map((c) => (c.key === chargeKey ? { ...c, ...patch } : c)),
    });

  const chooseService = (row: Row, productId: string) => {
    const product = services.find((p) => p.id === productId);
    const previous = services.find((p) => p.id === row.productId);
    updateRow(row.key, {
      productId,
      // Propone el nombre y precio del catálogo; si ya se escribió otro, se respeta.
      description: !row.description || row.description === previous?.title ? product?.title ?? "" : row.description,
      basePrice: row.basePrice && row.productId ? row.basePrice : product ? String(product.price) : "",
    });
  };

  const rowTotal = (r: Row) => {
    const unit = unitCents(r);
    const q = Number(r.quantity);
    return unit !== null && Number.isInteger(q) && q > 0 ? (unit * q) / 100 : 0;
  };
  const total = rows.reduce((sum, r) => sum + rowTotal(r), 0);
  const alreadyPaid = order ? orderPaid(order) : 0;

  // Anticipo según la opción: la mitad (redondeada a centavos), todo, nada u otro.
  const depositValue =
    depositMode === "mitad"
      ? Math.round((total * 100) / 2) / 100
      : depositMode === "completo"
        ? total
        : depositMode === "otro"
          ? Number(otherDeposit) || 0
          : 0;
  const otherValid = depositMode !== "otro" || (MONEY_PATTERN.test(otherDeposit.trim()) && Number(otherDeposit) > 0);

  const handleSave = async () => {
    if (isSaving) return;
    setError(null);
    if (!supplierId) return setError("Elige el negocio del servicio.");
    if (!customerName.trim()) return setError("Escribe el nombre del cliente.");
    for (const [i, r] of rows.entries()) {
      const n = i + 1;
      if (!r.productId) return setError(`Servicio ${n}: elige cuál es.`);
      if (!r.description.trim()) return setError(`Servicio ${n}: escribe lo que dirá el ticket.`);
      if (!(Number.isInteger(Number(r.quantity)) && Number(r.quantity) > 0)) {
        return setError(`Servicio ${n}: la cantidad debe ser 1 o más.`);
      }
      if (cents(r.basePrice) === null) return setError(`Servicio ${n}: revisa el precio base.`);
      for (const c of r.charges) {
        if (!c.description.trim()) return setError(`Servicio ${n}: cada ajuste necesita qué es.`);
        if (!cents(c.amount)) return setError(`Servicio ${n}: revisa el monto de los ajustes.`);
      }
      if ((unitCents(r) ?? 0) < 0) return setError(`Servicio ${n}: con los descuentos el precio queda en negativo.`);
      if (withMaterials && r.materialKind === "Prenda" && !r.garment) {
        return setError(`Servicio ${n}: elige el tipo de prenda a pedir.`);
      }
      if (withMaterials && r.materialKind === "Otro" && !r.material.trim()) {
        return setError(`Servicio ${n}: escribe el material a pedir.`);
      }
    }
    if (!isEdit) {
      if (!otherValid) return setError("Revisa el monto del anticipo.");
      if (depositValue > total) return setError("El anticipo no puede ser mayor al total.");
    }

    setIsSaving(true);
    try {
      const body = {
        supplierId: Number(supplierId),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || null,
        channel,
        promisedDate: promisedDate || null,
        items: rows.map((r) => ({
          productId: Number(r.productId),
          description: r.description.trim(),
          quantity: Number(r.quantity),
          basePrice: r.basePrice.trim(),
          // Sin material en negocios que no lo usan.
          material: withMaterials ? rowMaterial(r) : null,
          notes: r.notes.trim() || null,
          charges: r.charges.map((c) => ({
            description: c.description.trim(),
            amount: `${c.sign === "-" ? "-" : ""}${c.amount.trim()}`,
          })),
        })),
        deposit:
          !isEdit && depositValue > 0 ? { amount: depositValue.toFixed(2), method: depositMethod } : null,
      };
      const res = await fetch(isEdit ? `/api/service-orders/${order!.id}` : "/api/service-orders", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "No se pudo guardar el pedido");
        return;
      }
      setDirty(false);
      onSaved(data);
    } catch {
      setError("No se pudo guardar el pedido");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
      <div className="min-w-0 space-y-4 lg:col-span-2">
        {/* Cliente */}
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <User className="h-5 w-5" />
              Cliente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="order-name">Nombre</Label>
                <Input
                  id="order-name"
                  value={customerName}
                  onChange={(e) => {
                    touch();
                    setCustomerName(e.target.value);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="order-phone" className="gap-1.5">
                  Teléfono
                  <InfoTip>Con el teléfono, el pedido tiene botón para avisarle por WhatsApp cuando esté listo.</InfoTip>
                </Label>
                <Input
                  id="order-phone"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => {
                    touch();
                    setCustomerPhone(e.target.value);
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>¿Por dónde lo pidió?</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CHANNELS.map((c) => {
                    const Icon = CHANNEL_ICON[c];
                    const active = channel === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          touch();
                          setChannel(active ? null : c);
                        }}
                        className={cn(
                          "flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                          active ? "border-foreground bg-foreground text-background" : "hover:bg-muted"
                        )}
                      >
                        <Icon className="size-4" />
                        {CHANNEL_LABEL[c]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="order-promised">
                  Para cuándo <span className="font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Input
                  id="order-promised"
                  type="date"
                  min={isEdit ? undefined : today}
                  value={promisedDate}
                  onChange={(e) => {
                    touch();
                    setPromisedDate(e.target.value);
                  }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Servicios */}
        <Card className="gap-4">
          <CardHeader className="flex flex-wrap items-center gap-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <ClipboardList className="h-5 w-5" />
              Servicios
            </CardTitle>
            <div className="w-full space-y-1 sm:ml-auto sm:w-64">
              <Select
                value={supplierId}
                onValueChange={(v) => {
                  if (v === supplierId) return;
                  if (rows.some((r) => r.productId || r.description.trim())) setPendingSupplier(v);
                  else {
                    touch();
                    setSupplierId(v);
                    setRows([emptyRow()]);
                  }
                }}
                disabled={isEdit || suppliersWithServices.length === 0}
              >
                <SelectTrigger className="w-full cursor-pointer" aria-label="Negocio">
                  <SelectValue
                    placeholder={suppliersWithServices.length === 0 ? "Sin servicios por pedido" : "Elige el negocio"}
                  />
                </SelectTrigger>
                <SelectContent position="popper">
                  {suppliersWithServices.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {s.businessName || s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {suppliersWithServices.length === 0 && (
              <p className="text-xs text-my-red-dark">
                Ningún servicio está marcado &quot;Se hace por pedido&quot;. En Inventario → Servicios, abre el servicio,
                dale Editar y marca esa casilla.
              </p>
            )}
            {pendingSupplier && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-my-red bg-my-red-light/40 p-2 text-xs text-my-red-dark">
                <span className="mr-auto">Cambiar de negocio borra los servicios que ya pusiste.</span>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 cursor-pointer bg-my-red-dark text-white hover:bg-my-red-dark/90"
                  onClick={() => {
                    setSupplierId(pendingSupplier);
                    setRows([emptyRow()]);
                    setPendingSupplier(null);
                  }}
                >
                  Cambiar
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-7 cursor-pointer" onClick={() => setPendingSupplier(null)}>
                  No
                </Button>
              </div>
            )}

            {rows.map((r, idx) => {
              const unit = unitCents(r);
              const product = services.find((p) => p.id === r.productId);
              return (
                <div key={r.key} className="overflow-hidden rounded-xl border">
                  <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
                    <Select value={r.productId} onValueChange={(v) => chooseService(r, v)} disabled={!supplierId}>
                      <SelectTrigger className="min-w-0 flex-1 cursor-pointer bg-background" aria-label={`Servicio ${idx + 1}`}>
                        <SelectValue placeholder={supplierId ? "Elige el servicio" : "Primero elige el negocio"} />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        {services.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.title} · desde {money(p.price)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {rows.length > 1 &&
                      (confirmRemove === r.key ? (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 cursor-pointer bg-my-red-dark text-white hover:bg-my-red-dark/90"
                            onClick={() => {
                              touch();
                              setRows((prev) => prev.filter((x) => x.key !== r.key));
                              setConfirmRemove(null);
                            }}
                          >
                            Quitar
                          </Button>
                          <Button type="button" size="sm" variant="ghost" className="h-8 cursor-pointer" onClick={() => setConfirmRemove(null)}>
                            No
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 shrink-0 cursor-pointer text-muted-foreground hover:bg-background hover:text-my-red-dark"
                          aria-label="Quitar este servicio"
                          onClick={() => setConfirmRemove(r.key)}
                        >
                          <Trash2 />
                        </Button>
                      ))}
                  </div>

                  <div className="space-y-4 p-4">
                    <div className="space-y-1.5">
                      <Label htmlFor={`order-desc-${r.key}`} className="gap-1.5">
                        Lo que dirá el ticket
                        <InfoTip>
                          El nombre corto del trabajo, así sale en el ticket y en la nota. Los detalles (dónde va cada
                          parte del diseño, la tela…) van abajo en Notas.
                        </InfoTip>
                      </Label>
                      <Input
                        id={`order-desc-${r.key}`}
                        placeholder={product ? `${product.title}…` : "Qué se va a hacer"}
                        value={r.description}
                        onChange={(e) => updateRow(r.key, { description: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor={`order-qty-${r.key}`}>Cantidad</Label>
                        <Input
                          id={`order-qty-${r.key}`}
                          inputMode="numeric"
                          value={r.quantity}
                          onChange={(e) => updateRow(r.key, { quantity: e.target.value })}
                        />
                      </div>
                    </div>

                    {/* Material a pedir (sólo negocios que lo usan, p. ej. Cuatas
                        Personalizados): la prenda lisa o el material sobre el que
                        se personaliza. Con esto se arma la Lista para pedir. */}
                    {withMaterials && (
                      <div className="space-y-3 rounded-lg border p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex items-center gap-1.5 text-sm font-medium">
                            <Shirt className="size-4" />
                            Material a pedir
                            <InfoTip>
                              Lo que hay que comprar liso para hacer este trabajo (no lo personalizado). Sale en la
                              &quot;Lista para pedir&quot;, juntando lo que sea igual. No cambia lo que se le cobra al
                              cliente.
                            </InfoTip>
                          </span>
                          <div className="ml-auto flex rounded-lg bg-muted p-0.5 text-xs font-medium">
                            {(["Prenda", "Otro"] as const).map((k) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() => updateRow(r.key, { materialKind: k })}
                                className={cn(
                                  "cursor-pointer rounded-md px-3 py-1 transition-colors",
                                  r.materialKind === k
                                    ? "bg-background text-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                {k === "Prenda" ? "Prenda" : "Otro material"}
                              </button>
                            ))}
                          </div>
                        </div>

                        {r.materialKind === "Prenda" ? (
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <MaterialSelect
                              label="Tipo"
                              value={r.garment}
                              options={GARMENTS}
                              placeholder="Camiseta…"
                              onChange={(v) => updateRow(r.key, { garment: v })}
                            />
                            <MaterialSelect
                              label="Tela"
                              value={r.fabric}
                              options={FABRICS}
                              placeholder="Algodón…"
                              onChange={(v) => updateRow(r.key, { fabric: v })}
                            />
                            <MaterialSelect
                              label="Cuello"
                              value={r.neck}
                              options={NECKS}
                              placeholder="Redondo…"
                              onChange={(v) => updateRow(r.key, { neck: v })}
                            />
                            <MaterialSelect
                              label="Manga"
                              value={r.sleeve}
                              options={SLEEVES}
                              placeholder="Corta…"
                              onChange={(v) => updateRow(r.key, { sleeve: v })}
                            />
                            <MaterialSelect
                              label="Corte"
                              value={r.fit}
                              options={FITS}
                              placeholder="Unisex"
                              help={'Dama agrega "de dama" a la talla y Juvenil, "juvenil". Infantil (bebé o niño) usa la talla en años.'}
                              onChange={(v) =>
                                // Cambiar entre infantil y los demás cambia la lista de tallas.
                                updateRow(r.key, {
                                  fit: v,
                                  size: (v === "Infantil") === (r.fit === "Infantil") ? r.size : "",
                                })
                              }
                            />
                            <MaterialSelect
                              label="Talla"
                              value={r.size}
                              options={r.fit === "Infantil" ? KID_SIZES : SIZES}
                              placeholder={r.fit === "Infantil" ? "4 años…" : "M…"}
                              onChange={(v) => updateRow(r.key, { size: v })}
                            />
                            <div className="col-span-2 space-y-1.5">
                              <Label htmlFor={`order-color-${r.key}`}>Color</Label>
                              <Input
                                id={`order-color-${r.key}`}
                                placeholder="Negro, blanco, azul marino…"
                                value={r.color}
                                onChange={(e) => updateRow(r.key, { color: e.target.value })}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5 sm:col-span-2">
                              <Label htmlFor={`order-material-${r.key}`}>Material</Label>
                              <Input
                                id={`order-material-${r.key}`}
                                placeholder="Taza blanca 11 oz, rompecabezas 120 piezas…"
                                value={r.material}
                                onChange={(e) => updateRow(r.key, { material: e.target.value })}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`order-color2-${r.key}`}>
                                Color <span className="font-normal text-muted-foreground">(opc.)</span>
                              </Label>
                              <Input
                                id={`order-color2-${r.key}`}
                                value={r.color}
                                onChange={(e) => updateRow(r.key, { color: e.target.value })}
                              />
                            </div>
                          </div>
                        )}
                        {materialLine(rowMaterial(r)) && (
                          <p className="text-xs text-muted-foreground">
                            En la lista: {r.quantity || 1} × {materialLine(rowMaterial(r))}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Precio por pieza: base + ajustes. */}
                    <div className="space-y-2 rounded-lg bg-muted/40 p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <Label htmlFor={`order-base-${r.key}`} className="gap-1.5">
                          Precio base por pieza
                          <InfoTip>
                            El precio de partida (p. ej. camiseta desde $180). Si es mayoreo o lleva más
                            personalización, agrega un ajuste abajo: el precio por pieza se calcula solo.
                          </InfoTip>
                        </Label>
                        <Input
                          id={`order-base-${r.key}`}
                          inputMode="decimal"
                          placeholder="0.00"
                          value={r.basePrice}
                          onChange={(e) => updateRow(r.key, { basePrice: e.target.value })}
                          className="ml-auto w-32 bg-background text-right"
                        />
                      </div>
                      {r.charges.map((c) => (
                        <div key={c.key} className="flex flex-wrap items-center gap-2">
                          <div className="flex rounded-md bg-background p-0.5 ring-1 ring-border">
                            {(["+", "-"] as const).map((s) => (
                              <button
                                key={s}
                                type="button"
                                aria-label={s === "+" ? "Cargo extra" : "Descuento"}
                                onClick={() => updateCharge(r.key, c.key, { sign: s })}
                                className={cn(
                                  "flex size-7 cursor-pointer items-center justify-center rounded",
                                  c.sign === s
                                    ? s === "+"
                                      ? "bg-my-green-dark text-white"
                                      : "bg-my-red-dark text-white"
                                    : "text-muted-foreground"
                                )}
                              >
                                {s === "+" ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}
                              </button>
                            ))}
                          </div>
                          <Input
                            aria-label="Qué es el ajuste"
                            placeholder={c.sign === "+" ? "Estampado en la espalda" : "Mayoreo"}
                            value={c.description}
                            onChange={(e) => updateCharge(r.key, c.key, { description: e.target.value })}
                            className="min-w-40 flex-1 bg-background"
                          />
                          <Input
                            aria-label="Monto por pieza"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={c.amount}
                            onChange={(e) => updateCharge(r.key, c.key, { amount: e.target.value })}
                            className="w-28 bg-background text-right"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 cursor-pointer text-muted-foreground hover:text-my-red-dark"
                            aria-label="Quitar ajuste"
                            onClick={() => updateRow(r.key, { charges: r.charges.filter((x) => x.key !== c.key) })}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 cursor-pointer px-2 text-xs"
                          onClick={() =>
                            updateRow(r.key, {
                              charges: [...r.charges, { key: nextKey++, description: "", sign: "+", amount: "" }],
                            })
                          }
                        >
                          <Plus />
                          Agregar cargo extra o descuento
                        </Button>
                        <span className="text-sm">
                          Precio por pieza:{" "}
                          <span className="font-semibold tabular-nums">{unit !== null ? money(unit / 100) : "—"}</span>
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={`order-notes-${r.key}`}>
                        Notas <span className="font-normal text-muted-foreground">(opcional)</span>
                      </Label>
                      <Textarea
                        id={`order-notes-${r.key}`}
                        rows={2}
                        placeholder="Dónde va cada parte del diseño, tamaño del logo, tela (algodón, poliéster)…"
                        value={r.notes}
                        onChange={(e) => updateRow(r.key, { notes: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end border-t px-4 py-2.5 text-sm">
                    <span className="font-semibold tabular-nums">Subtotal {money(rowTotal(r))}</span>
                  </div>
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              className="w-full cursor-pointer border-dashed"
              disabled={!supplierId}
              onClick={() => {
                touch();
                setRows((prev) => [...prev, emptyRow()]);
              }}
            >
              <Plus />
              Agregar otro servicio
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Cobro (fijo en computadora). */}
      <div className="space-y-4 lg:sticky lg:top-4">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wallet className="h-5 w-5" />
              Cobro
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex items-center justify-between border-b-2 border-foreground pb-2 text-base font-bold">
              <span>Total</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>

            {!isEdit ? (
              <div className="space-y-2">
                <Label className="gap-1.5">
                  Anticipo
                  <InfoTip>
                    La tienda pide la mitad al hacer el pedido; ya viene calculada. Si no dejó nada o pagó todo,
                    cámbialo aquí. Cuenta en el corte de caja de hoy.
                  </InfoTip>
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["mitad", "La mitad"],
                      ["completo", "Pagó todo"],
                      ["ninguno", "Sin anticipo"],
                      ["otro", "Otro monto"],
                    ] as [DepositMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setDepositMode(mode)}
                      className={cn(
                        "cursor-pointer rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                        depositMode === mode ? "border-foreground bg-foreground text-background" : "hover:bg-muted"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {depositMode === "otro" && (
                  <Input
                    inputMode="decimal"
                    placeholder="0.00"
                    value={otherDeposit}
                    onChange={(e) => setOtherDeposit(e.target.value)}
                    className="text-right"
                    autoFocus
                  />
                )}
                {depositValue > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>Deja hoy</span>
                      <span className="font-semibold tabular-nums">{money(depositValue)}</span>
                    </div>
                    <Select value={depositMethod} onValueChange={(v) => setDepositMethod(v as Method)}>
                      <SelectTrigger className="w-full cursor-pointer" aria-label="Cómo pagó el anticipo">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        <SelectItem value="Efectivo">Efectivo</SelectItem>
                        <SelectItem value="Tarjeta">Tarjeta</SelectItem>
                        <SelectItem value="Transferencia">Transferencia</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                )}
                <div className="flex justify-between text-muted-foreground">
                  <span>Resta al recoger</span>
                  <span className="tabular-nums">{money(Math.max(0, total - depositValue))}</span>
                </div>
              </div>
            ) : (
              alreadyPaid > 0 && (
                <p className="text-xs text-muted-foreground">
                  Ya dejó {money(alreadyPaid)}. El total no puede quedar abajo de eso.
                </p>
              )
            )}

            {error && <p className="text-sm text-my-red-dark">{error}</p>}

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="cursor-pointer" disabled={isSaving} onClick={onCancel}>
                Cancelar
              </Button>
              <Button className="cursor-pointer" disabled={isSaving} onClick={handleSave}>
                {isSaving && <Loader2 className="animate-spin" />}
                {isEdit ? "Guardar cambios" : "Guardar pedido"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
