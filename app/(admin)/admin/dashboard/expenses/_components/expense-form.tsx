"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Armchair,
  FileText,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Package,
  PackagePlus,
  Plus,
  Receipt,
  ShoppingBasket,
  Trash2,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { type Product, type Supplier } from "@/lib/data";
import {
  CATEGORY_HELP,
  CATEGORY_HINT,
  CATEGORY_LABEL,
  EXPENSE_CATEGORIES,
  EXPENSE_SOURCES,
  SOURCE_HINT,
  SOURCE_LABEL,
  sourceAllowedFor,
  type ExpenseCategory,
  type ExpenseSource,
} from "@/lib/expenses";
import { storeDateString } from "@/lib/store-time";
import { compressImage } from "@/lib/images/compress";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { InfoTip } from "../../_components/info-tip";
import { formatMoney } from "../../sales/sales-utils";
import { type ApiExpense, itemQuantityLabel } from "../expense-utils";
import { ProductPicker } from "./product-picker";
import { AddProductModal } from "../../inventory/_components/add-product-modal";
import { normalizeProduct, type ApiProduct } from "@/lib/products/normalize";

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

const CATEGORY_ICON: Record<ExpenseCategory, LucideIcon> = {
  Mercancia: ShoppingBasket,
  Insumos: Package,
  Mobiliario: Armchair,
  Servicios: Zap,
  Otro: MoreHorizontal,
};

type Row = {
  key: number;
  description: string;
  quantity: string;
  // Piezas sueltas o paquetes (un 12 de soda = 1 paquete de 12 piezas).
  unit: "pieza" | "paquete";
  packSize: string;
  unitCost: string;
  toInventory: boolean;
  productId: string;
};

let rowKey = 0;
// En Mercancía los renglones nuevos ya vienen marcados "Entra al inventario".
const emptyRow = (toInventory = false): Row => ({
  key: ++rowKey,
  description: "",
  quantity: "1",
  unit: "pieza",
  packSize: "",
  unitCost: "",
  toInventory,
  productId: "",
});

interface ExpenseFormProps {
  products: Product[];
  suppliers: Supplier[];
  // Se guardó. `another` = "Registrar otro al terminar" estaba marcado: el
  // formulario ya se limpió para el siguiente ticket.
  onSaved: (expense: ApiExpense, another: boolean) => void;
  onCancel: () => void;
  // Se creó un producto desde un artículo ("Crear producto"): el padre lo
  // agrega a la lista del panel para que aparezca en el buscador.
  onProductCreated: (product: Product) => void;
  // Hay algo capturado sin guardar (para el aviso al salir de la página).
  onDirtyChange?: (dirty: boolean) => void;
  // Con gasto: se edita (PATCH). Lo que ya entró al inventario queda fijo.
  expense?: ApiExpense | null;
}

// Formulario de "Registrar gasto" (página propia, no modal: es mucha
// información). Una factura o ticket con sus renglones; los marcados "Entra
// al inventario" suben sus piezas al producto elegido al guardar (ver POST
// /api/expenses). El total se calcula solo cuando todos los renglones traen
// costo, pero se puede escribir a mano: manda lo que dice la factura.
export function ExpenseForm({
  products,
  suppliers,
  onSaved,
  onCancel,
  onProductCreated,
  onDirtyChange,
  expense,
}: ExpenseFormProps) {
  const isEdit = !!expense;
  const today = React.useMemo(() => storeDateString(), []);
  // Al editar: lo que ya entró al inventario no se toca aquí (se anula y se
  // registra de nuevo); el resto viene lleno con lo guardado.
  const lockedItems = expense ? expense.ExpenseItem.filter((i) => i.productId !== null) : [];
  const wasCaja = expense?.source === "Caja";
  const [date, setDate] = React.useState(() => (expense ? expense.date.slice(0, 10) : today));
  const [vendor, setVendor] = React.useState(expense?.vendor ?? "");
  const [invoiceFolio, setInvoiceFolio] = React.useState(expense?.invoiceFolio ?? "");
  const [category, setCategory] = React.useState<ExpenseCategory>(expense?.category ?? "Mercancia");
  const [chosenSource, setSource] = React.useState<ExpenseSource>(expense?.source ?? "Caja");
  const [rows, setRows] = React.useState<Row[]>(() => {
    if (!expense) return [emptyRow(true)];
    const own = expense.ExpenseItem.filter((i) => i.productId === null).map((i) => ({
      ...emptyRow(false),
      description: i.description,
      quantity: String(i.quantity),
      unit: (i.packSize > 1 ? "paquete" : "pieza") as Row["unit"],
      packSize: i.packSize > 1 ? String(i.packSize) : "",
      unitCost: i.unitCost !== null ? String(Number(i.unitCost)) : "",
    }));
    return own.length > 0 || lockedItems.length > 0 ? own : [emptyRow(false)];
  });
  // Al editar el total viene escrito (es lo que dice la factura).
  const [total, setTotal] = React.useState(expense ? String(Number(expense.total)) : "");
  const [totalTouched, setTotalTouched] = React.useState(isEdit);
  const [notes, setNotes] = React.useState(expense?.notes ?? "");
  const [receipt, setReceipt] = React.useState<File | null>(null);
  const [another, setAnother] = React.useState(false);
  const [batchCount, setBatchCount] = React.useState(0);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [vendors, setVendors] = React.useState<string[]>([]);
  // "Crear producto" abierto desde un artículo: a cuál se asigna al crearse
  // y con qué nombre llega escrito.
  const [creating, setCreating] = React.useState<{ rowKey: number; title: string } | null>(null);
  // Artículo que está pidiendo confirmación para quitarse.
  const [confirmRemove, setConfirmRemove] = React.useState<number | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const vendorInput = React.useRef<HTMLInputElement>(null);

  // Nombres ya usados, para sugerirlos en "Comprado a".
  const loadVendors = React.useCallback(() => {
    fetch("/api/expenses/vendors")
      .then((res) => (res.ok ? res.json() : []))
      .then(setVendors)
      .catch(() => setVendors([]));
  }, []);
  React.useEffect(loadVendors, [loadVendors]);

  // "Caja del día" sólo para hoy (el corte va por la hora en que se
  // registra); con otra fecha, la "Caja" elegida pasa a "Ahorros".
  const cajaAllowed = isEdit ? wasCaja : sourceAllowedFor("Caja", date, today);
  const source: ExpenseSource = !cajaAllowed && chosenSource === "Caja" ? "Ahorros" : chosenSource;

  const chooseCategory = (c: ExpenseCategory) => {
    setCategory(c);
    // Un renglón todavía vacío sigue a la categoría: en Mercancía entra al
    // inventario, en las demás no.
    if (isEdit) return; // al editar los artículos sólo son gasto
    setRows((prev) =>
      prev.map((r) =>
        !r.description.trim() && !r.productId && !r.unitCost ? { ...r, toInventory: c === "Mercancia" } : r
      )
    );
  };

  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  // Piezas por cada cosa comprada (1 si son sueltas); null si no es válido.
  const rowPackSize = (r: Row) => {
    if (r.unit === "pieza") return 1;
    const n = Number(r.packSize);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  // Piezas que suma el renglón: cantidad × piezas por paquete.
  const rowPieces = (r: Row) => {
    const q = Number(r.quantity);
    const size = rowPackSize(r);
    return Number.isInteger(q) && q > 0 && size ? q * size : 0;
  };

  const rowAmount = (r: Row) => {
    const q = Number(r.quantity);
    if (!r.unitCost || !MONEY_PATTERN.test(r.unitCost) || !Number.isInteger(q) || q <= 0) return null;
    return q * Number(r.unitCost);
  };
  // Filas con algo escrito (una vacía al final no cuenta).
  const filledRows = rows.filter((r) => r.description.trim() || r.productId || r.unitCost);
  const computedTotal =
    filledRows.length > 0 && filledRows.every((r) => rowAmount(r) !== null)
      ? filledRows.reduce((sum, r) => sum + (rowAmount(r) ?? 0), 0)
      : null;
  const totalText = totalTouched ? total : computedTotal !== null ? computedTotal.toFixed(2) : total;
  const inventoryPieces = filledRows.reduce(
    (sum, r) => sum + (r.toInventory && r.productId ? rowPieces(r) : 0),
    0
  );

  // ¿Hay algo capturado? La fecha, la categoría y "pagado con" no cuentan:
  // traen valores por defecto.
  // Al editar: cambió algo respecto a lo guardado.
  const snapshot = JSON.stringify({ date, vendor, invoiceFolio, category, chosenSource, rows, total, notes });
  const initialSnapshot = React.useRef(snapshot);
  const dirty = isEdit
    ? snapshot !== initialSnapshot.current
    : !!vendor.trim() ||
      !!invoiceFolio.trim() ||
      !!notes.trim() ||
      !!receipt ||
      (totalTouched && !!total.trim()) ||
      filledRows.length > 0;
  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Siguiente ticket de la tanda: se conservan la fecha, la categoría y de
  // dónde salió el dinero (suelen repetirse); lo demás se limpia.
  const resetForNext = () => {
    setVendor("");
    setInvoiceFolio("");
    setRows([emptyRow(category === "Mercancia")]);
    setTotal("");
    setTotalTouched(false);
    setNotes("");
    setReceipt(null);
    if (fileInput.current) fileInput.current.value = "";
    setError(null);
    loadVendors();
    vendorInput.current?.focus();
  };

  const handleSave = async () => {
    setError(null);
    if (!date || date > today) return setError("Elige una fecha de hoy o anterior.");
    for (const [i, r] of filledRows.entries()) {
      const q = Number(r.quantity);
      if (!Number.isInteger(q) || q <= 0) return setError(`Artículo ${i + 1}: la cantidad debe ser un número entero.`);
      if (rowPackSize(r) === null) return setError(`Artículo ${i + 1}: escribe cuántas piezas trae cada paquete.`);
      if (r.unitCost && !MONEY_PATTERN.test(r.unitCost)) return setError(`Artículo ${i + 1}: el costo no es válido.`);
      if (r.toInventory && !r.productId) return setError(`Artículo ${i + 1}: elige a qué producto entran las piezas.`);
      if (!r.toInventory && !r.description.trim()) return setError(`Artículo ${i + 1}: escribe qué se compró.`);
    }
    if (filledRows.length === 0 && lockedItems.length === 0 && !notes.trim()) {
      return setError("Escribe qué se compró (un artículo o una nota).");
    }
    if (!MONEY_PATTERN.test(totalText) || Number(totalText) <= 0) {
      return setError("Escribe el total que se pagó.");
    }

    setIsSaving(true);
    try {
      const res = await fetch(isEdit ? `/api/expenses/${expense!.id}` : "/api/expenses", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          vendor: vendor.trim() || null,
          invoiceFolio: invoiceFolio.trim() || null,
          category,
          source,
          total: totalText,
          notes: notes.trim() || null,
          items: filledRows.map((r) => ({
            // Para vender, el servidor usa el nombre del producto.
            description: r.toInventory ? null : r.description.trim() || null,
            quantity: Number(r.quantity),
            packSize: rowPackSize(r) ?? 1,
            unitCost: r.unitCost || null,
            productId: r.toInventory && r.productId ? Number(r.productId) : null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "No se pudo guardar el gasto");
        return;
      }
      let saved: ApiExpense = data;
      if (isEdit) {
        onSaved(saved, false);
        return;
      }
      // La foto se sube ya con el gasto creado (su id es el nombre del
      // archivo). Si falla, el gasto queda y se puede adjuntar después.
      if (receipt) {
        try {
          const form = new FormData();
          form.append("file", await compressImage(receipt, "receipt"));
          const up = await fetch(`/api/expenses/${saved.id}/receipt`, { method: "POST", body: form });
          if (up.ok) saved = { ...saved, receiptUrl: (await up.json()).receiptUrl };
          else toast.warning("El gasto se guardó, pero la foto no se pudo subir. Adjúntala desde el detalle.");
        } catch {
          toast.warning("El gasto se guardó, pero la foto no se pudo subir. Adjúntala desde el detalle.");
        }
      }
      if (another) {
        setBatchCount((n) => n + 1);
        resetForNext();
      }
      onSaved(saved, another);
    } catch {
      setError("No se pudo registrar el gasto");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
      {/* Izquierda: datos de la compra y renglones. */}
      <div className="min-w-0 space-y-4 lg:col-span-2">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileText className="h-5 w-5" />
              Datos de la compra
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="expense-date">Fecha</Label>
                <Input
                  id="expense-date"
                  type="date"
                  max={today}
                  value={date}
                  // Un gasto de la caja del día cuenta en el corte de ese día.
                  disabled={isEdit && wasCaja}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="expense-vendor" className="gap-1.5">
                  Comprado a
                  <InfoTip>
                    A quién se le pagó: el distribuidor (Coca-Cola, Bimbo, Sabritas), la tienda o el servicio
                    (CFE, Telmex). Escríbelo igual cada vez; te sugerimos los que ya usaste para que el reporte
                    los junte.
                  </InfoTip>
                </Label>
                <Input
                  id="expense-vendor"
                  ref={vendorInput}
                  list="expense-vendors"
                  placeholder="Coca-Cola, Bimbo, CFE…"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
                <datalist id="expense-vendors">
                  {vendors.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="expense-folio" className="gap-1.5">
                  Folio de factura
                  <span className="font-normal text-muted-foreground">(opcional)</span>
                  <InfoTip>
                    El número o folio que trae la factura. Si no les dieron factura o la hacen a mano después,
                    déjalo vacío: en el reporte saldrá &quot;Sin factura&quot;.
                  </InfoTip>
                </Label>
                <Input
                  id="expense-folio"
                  placeholder="Sin factura"
                  value={invoiceFolio}
                  onChange={(e) => setInvoiceFolio(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="gap-1.5">
                ¿Qué tipo de gasto es?
                <InfoTip>
                  La categoría sirve para el reporte y la declaración; por sí sola no cambia el inventario. Lo
                  único que sube piezas es marcar &quot;Entra al inventario&quot; en un artículo, y eso sólo
                  tiene sentido en Mercancía.
                </InfoTip>
              </Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
                {EXPENSE_CATEGORIES.map((c) => {
                  const Icon = CATEGORY_ICON[c];
                  const active = category === c;
                  return (
                    <div
                      key={c}
                      role="button"
                      tabIndex={0}
                      onClick={() => chooseCategory(c)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && chooseCategory(c)}
                      className={cn(
                        "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm transition-colors",
                        active ? "border-foreground bg-muted" : "hover:bg-muted/50"
                      )}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Icon className="size-4 shrink-0" />
                        <span className="flex-1">{CATEGORY_LABEL[c]}</span>
                        <InfoTip label={`Qué es ${CATEGORY_LABEL[c]}`}>{CATEGORY_HELP[c]}</InfoTip>
                      </span>
                      <span className="text-xs text-muted-foreground">{CATEGORY_HINT[c]}</span>
                      {c === "Mercancia" && (
                        <span className="text-xs font-medium text-my-green-dark">Puede subir piezas</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Receipt className="h-5 w-5" />
              Qué se compró
              <InfoTip>
                Un artículo por cada cosa de la factura o ticket. La cantidad y el costo son opcionales si sólo
                saben el total. En gastos como luz o renta pueden dejar el artículo vacío y escribir el total
                en Pago.
              </InfoTip>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Al editar: lo que ya entró al inventario, fijo. */}
            {lockedItems.length > 0 && (
              <div className="space-y-2 rounded-xl border-2 border-my-green bg-my-green-light/40 p-3 text-sm">
                <p className="flex items-center gap-1.5 font-medium text-my-green-dark">
                  <PackagePlus className="size-4" />
                  Ya entraron al inventario
                  <InfoTip>
                    Estas piezas ya se sumaron a sus productos. Para cambiarlas, anula este gasto (las saca) y
                    regístralo de nuevo.
                  </InfoTip>
                </p>
                {lockedItems.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">
                      {itemQuantityLabel(i) && <span className="tabular-nums">{itemQuantityLabel(i)} </span>}
                      {i.description}
                    </span>
                    <span className="shrink-0 text-xs text-my-green-dark">
                      {i.quantity * i.packSize} {i.quantity * i.packSize === 1 ? "pieza" : "piezas"}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {rows.map((r, idx) => (
              // Cada artículo en su tarjeta. Arriba se elige para qué es, y la
              // tarjeta entera cambia de aspecto: "Para vender" en verde (entra
              // al inventario), "Sólo gasto" en gris con borde punteado. Según
              // eso, el primer campo es el producto o qué se compró.
              <div
                key={r.key}
                className={cn(
                  "overflow-hidden rounded-xl border-2 transition-colors",
                  r.toInventory ? "border-my-green" : "border-dashed border-border"
                )}
              >
                <div
                  className={cn(
                    "flex flex-wrap items-center gap-2 px-4 py-2.5",
                    r.toInventory ? "bg-my-green-light text-my-green-dark" : "bg-muted/60"
                  )}
                >
                  {/* Al editar, los artículos nuevos o propios sólo son gasto: lo que
                      entra al inventario se registra en un gasto nuevo. */}
                  {!isEdit ? (
                  <div
                    role="radiogroup"
                    aria-label={`Para qué es el artículo ${idx + 1}`}
                    className="flex rounded-lg bg-background p-1 text-sm font-medium shadow-xs ring-1 ring-border"
                  >
                    {([
                      { value: true, label: "Para vender", icon: PackagePlus },
                      { value: false, label: "Sólo gasto", icon: Receipt },
                    ] as const).map((opt) => {
                      const active = r.toInventory === opt.value;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateRow(r.key, { toInventory: opt.value })}
                          className={cn(
                            "flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors",
                            active
                              ? opt.value
                                ? "bg-my-green-dark text-white"
                                : "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <opt.icon className="size-4" />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  ) : (
                    <span className="text-sm font-medium">Sólo gasto</span>
                  )}
                  <span className="hidden text-xs sm:inline">
                    {r.toInventory ? "Sus piezas entran al inventario" : "No toca el inventario"}
                  </span>
                  <InfoTip>
                    &quot;Para vender&quot;: algo que se vende en la caja (coca, sabritas, dulces). Al guardar,
                    sus piezas se suman al producto que elijas, igual que &quot;Agregar unidades&quot;.
                    &quot;Sólo gasto&quot;: lo que usan ustedes (hojas, papel, sillas); no toca el inventario.
                  </InfoTip>
                  {rows.length > 1 && (
                    <div className="ml-auto flex items-center gap-1">
                      {confirmRemove === r.key ? (
                        // Confirmación ahí mismo, en rojo, antes de quitarlo.
                        <>
                          <span className="text-xs font-medium text-my-red-dark">¿Quitar este artículo?</span>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 cursor-pointer bg-my-red-dark text-white hover:bg-my-red-dark/90"
                            onClick={() => {
                              setRows((prev) => prev.filter((x) => x.key !== r.key));
                              setConfirmRemove(null);
                            }}
                          >
                            Quitar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 cursor-pointer"
                            onClick={() => setConfirmRemove(null)}
                          >
                            No
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          // Discreto sobre el verde o el gris del encabezado; rojo
                          // (con fondo blanco) sólo al pasar el mouse.
                          className={cn(
                            "size-8 cursor-pointer hover:bg-background hover:text-my-red-dark",
                            r.toInventory ? "text-my-green-dark/70" : "text-muted-foreground"
                          )}
                          aria-label={`Quitar el artículo ${idx + 1}`}
                          onClick={() => setConfirmRemove(r.key)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-4 p-4">
                  {r.toInventory ? (
                    <div className="space-y-1.5">
                      <Label>Producto del inventario</Label>
                      <ProductPicker
                        products={products}
                        suppliers={suppliers}
                        value={r.productId}
                        onChange={(p) => updateRow(r.key, { productId: p?.id ?? "" })}
                        onCreate={(title) => setCreating({ rowKey: r.key, title })}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor={`expense-desc-${r.key}`}>¿Qué es?</Label>
                      <Input
                        id={`expense-desc-${r.key}`}
                        placeholder="Hojas blancas, papel de baño, recibo de luz…"
                        value={r.description}
                        onChange={(e) => updateRow(r.key, { description: e.target.value })}
                      />
                    </div>
                  )}

                  {/* Cantidad + piezas sueltas o paquetes de N; el costo es por
                      lo que se compró (pieza o paquete), como en la factura. */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor={`expense-qty-${r.key}`}>Cantidad</Label>
                      <Input
                        id={`expense-qty-${r.key}`}
                        inputMode="numeric"
                        value={r.quantity}
                        onChange={(e) => updateRow(r.key, { quantity: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="gap-1.5">
                        Viene en
                        <InfoTip>
                          &quot;Piezas sueltas&quot; si compraron por pieza. &quot;Paquetes&quot; si viene en
                          caja o paquete (un 12 de soda, una caja de 24 sabritas): escribe cuántas piezas trae
                          cada uno y al inventario entran todas.
                        </InfoTip>
                      </Label>
                      <Select
                        value={r.unit}
                        onValueChange={(v) => updateRow(r.key, { unit: v as Row["unit"] })}
                      >
                        <SelectTrigger className="w-full cursor-pointer">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper">
                          <SelectItem value="pieza" className="cursor-pointer">
                            Piezas sueltas
                          </SelectItem>
                          <SelectItem value="paquete" className="cursor-pointer">
                            Paquetes
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`expense-pack-${r.key}`}
                        className={cn(r.unit === "pieza" && "text-muted-foreground")}
                      >
                        Piezas por paquete
                      </Label>
                      <Input
                        id={`expense-pack-${r.key}`}
                        inputMode="numeric"
                        placeholder={r.unit === "paquete" ? "12" : "—"}
                        disabled={r.unit === "pieza"}
                        value={r.unit === "pieza" ? "" : r.packSize}
                        onChange={(e) => updateRow(r.key, { packSize: e.target.value })}
                        className={cn(r.unit === "paquete" && r.packSize && rowPackSize(r) === null && "border-my-red")}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`expense-cost-${r.key}`} className="gap-1.5">
                        {r.unit === "paquete" ? "Costo por paquete" : "Costo por pieza"}
                        <InfoTip>
                          Lo que les costó cada {r.unit === "paquete" ? "paquete" : "pieza"} (no el precio de
                          venta). Es opcional; si lo llenan en todos los artículos, el total se suma solo.
                        </InfoTip>
                      </Label>
                      <Input
                        id={`expense-cost-${r.key}`}
                        inputMode="decimal"
                        placeholder="Opcional"
                        value={r.unitCost}
                        onChange={(e) => updateRow(r.key, { unitCost: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-sm">
                  <span className="text-muted-foreground">
                    {rowPieces(r) > 0 &&
                      `${rowPieces(r)} ${rowPieces(r) === 1 ? "pieza" : "piezas"}${
                        r.toInventory && r.productId ? " al inventario" : ""
                      }`}
                    {r.unit === "paquete" && r.unitCost && MONEY_PATTERN.test(r.unitCost) && rowPackSize(r)
                      ? ` · ${formatMoney(Number(r.unitCost) / rowPackSize(r)!)} c/u aprox.`
                      : ""}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {rowAmount(r) !== null ? `Subtotal ${formatMoney(rowAmount(r)!)}` : "Sin costo"}
                  </span>
                </div>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              className="w-full cursor-pointer border-dashed"
              onClick={() => setRows((prev) => [...prev, emptyRow(!isEdit && category === "Mercancia")])}
            >
              <Plus />
              Agregar otro artículo
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Derecha (fija en computadora): cómo se pagó, total y guardar. */}
      <div className="space-y-4 lg:sticky lg:top-4">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wallet className="h-5 w-5" />
              Pago
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-2">
              <Label className="gap-1.5">
                ¿De dónde salió el dinero?
                <InfoTip>
                  Sólo &quot;Caja del día&quot; cambia el Corte de Caja: el efectivo esperado baja lo que se
                  pagó. Ahorros y tarjeta o transferencia quedan registrados para el reporte pero no tocan la
                  caja. &quot;Caja del día&quot; sólo se puede usar con la fecha de hoy.
                </InfoTip>
              </Label>
              <div className="grid grid-cols-1 gap-2">
                {EXPENSE_SOURCES.map((s) => {
                  // Al editar, uno de caja sigue de caja y uno de ahorros o
                  // banco no pasa a caja (el corte va por la hora de registro).
                  const disabled = isEdit ? wasCaja !== (s === "Caja") : s === "Caja" && !cajaAllowed;
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={disabled}
                      onClick={() => setSource(s)}
                      className={cn(
                        "rounded-lg border p-3 text-left transition-colors",
                        source === s ? "border-foreground bg-muted" : "hover:bg-muted/50",
                        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                      )}
                    >
                      <span className="block font-medium">{SOURCE_LABEL[s]}</span>
                      <span className="block text-xs text-muted-foreground">
                        {disabled
                          ? isEdit
                            ? wasCaja
                              ? "Fue con la caja del día; no cambia."
                              : "Ya no puede pasar a la caja."
                            : "Sólo para gastos de hoy."
                          : SOURCE_HINT[s]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expense-notes">
                Notas <span className="font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <Textarea id="expense-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            {/* Al editar, la foto se cambia desde el detalle del gasto. */}
            {!isEdit && (
            <div className="space-y-1.5">
              <Label className="gap-1.5">
                Foto de la factura o ticket
                <span className="font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
              />
              {receipt ? (
                <div className="flex items-center gap-2 rounded-md border px-3 py-2">
                  <ImagePlus className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{receipt.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 cursor-pointer text-muted-foreground"
                    aria-label="Quitar la foto"
                    onClick={() => {
                      setReceipt(null);
                      if (fileInput.current) fileInput.current.value = "";
                    }}
                  >
                    <X />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full cursor-pointer"
                  onClick={() => fileInput.current?.click()}
                >
                  <ImagePlus />
                  Adjuntar foto
                </Button>
              )}
            </div>
            )}

            <div className="space-y-1 border-t-2 border-foreground pt-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="expense-total" className="gap-1.5 text-base font-bold">
                  Total pagado
                  <InfoTip>
                    Lo que dice la factura o el ticket. Si todos los artículos traen costo se suma solo; si la
                    factura dice otra cantidad (descuentos, impuestos), escríbela aquí.
                  </InfoTip>
                </Label>
                <Input
                  id="expense-total"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={totalText}
                  onChange={(e) => {
                    setTotalTouched(true);
                    setTotal(e.target.value);
                  }}
                  className="w-36 text-right text-base font-bold tabular-nums md:text-base"
                />
              </div>
              {inventoryPieces > 0 && (
                <p className="text-xs text-my-green-dark">
                  Entran {inventoryPieces} {inventoryPieces === 1 ? "pieza" : "piezas"} al inventario.
                </p>
              )}
              {error && <p className="text-sm text-my-red-dark">{error}</p>}
            </div>

            {!isEdit && (
            <>
            <label className="flex cursor-pointer items-start gap-2">
              <Checkbox className="mt-0.5" checked={another} onCheckedChange={(v) => setAnother(v === true)} />
              <span>
                Registrar otro al terminar
                <span className="block text-xs text-muted-foreground">
                  Para varios tickets seguidos: guarda y deja el formulario listo para el siguiente.
                </span>
              </span>
            </label>
            {batchCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {batchCount} {batchCount === 1 ? "gasto registrado" : "gastos registrados"} en esta tanda.
              </p>
            )}
            </>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="cursor-pointer" disabled={isSaving} onClick={onCancel}>
                {batchCount > 0 ? "Terminar" : "Cancelar"}
              </Button>
              <Button className="cursor-pointer" disabled={isSaving} onClick={handleSave}>
                {isSaving ? <Loader2 className="animate-spin" /> : <Receipt />}
                {isSaving ? "Guardando..." : isEdit ? "Guardar cambios" : "Registrar"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    {/* Producto nuevo desde un artículo: nace en 0 piezas (las sube este
        gasto al guardarse) y queda elegido en ese artículo. */}
    <AddProductModal
      isOpen={!!creating}
      onClose={() => setCreating(null)}
      onAdd={(created) => {
        const product = normalizeProduct(created as unknown as ApiProduct);
        onProductCreated(product);
        if (creating) updateRow(creating.rowKey, { productId: product.id });
        setCreating(null);
      }}
      suppliers={suppliers}
      initialTitle={creating?.title ?? ""}
      fromPurchase
    />
    </>
  );
}
