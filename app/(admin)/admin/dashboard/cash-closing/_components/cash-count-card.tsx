"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Banknote, Loader2, Lock, Save } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "../../sales/sales-utils";
import { InfoTip } from "../../_components/info-tip";

interface CashCountCardProps {
  isLoading: boolean;
  readOnly: boolean;
  hasClosing: boolean;
  disabled: boolean; // día sin corte: nada que cerrar
  isSaving: boolean;
  openingCash: string;
  openingValid: boolean;
  onOpeningCash: (value: string) => void;
  posCash: number; // ventas de caja en efectivo
  orderCash: number; // pagos de pedidos de servicio en efectivo
  cashExpenses: number; // gastos pagados con la caja
  expectedCash: number;
  countedText: string;
  countedIsExpected: boolean; // el contado viene lleno con el esperado
  countedValid: boolean;
  onCounted: (value: string | null) => void; // null = "usar esperado"
  difference: number | null;
  notes: string;
  onNotes: (value: string) => void;
  onSave: () => void;
  onCancelEdit: () => void;
}

// "Cuadrar caja principal": la cuenta completa de la caja en renglones, de
// arriba abajo como se cuenta a mano (fondo + lo que entró − lo que salió =
// esperado), luego el contado y la diferencia, y el botón para cerrar. En
// computadora va fija a la izquierda mientras se revisa el detalle.
export function CashCountCard(props: CashCountCardProps) {
  const {
    isLoading,
    readOnly,
    hasClosing,
    disabled,
    isSaving,
    openingCash,
    openingValid,
    onOpeningCash,
    posCash,
    orderCash,
    cashExpenses,
    expectedCash,
    countedText,
    countedIsExpected,
    countedValid,
    onCounted,
    difference,
    notes,
    onNotes,
    onSave,
    onCancelEdit,
  } = props;

  const amount = (value: number) =>
    isLoading ? <Skeleton className="inline-block h-4 w-16 align-middle" /> : formatMoney(value);

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Banknote className="h-5 w-5" />
          Cuadrar caja principal
          <InfoTip>
            Esperado = fondo inicial + ventas en efectivo + pedidos de servicio en efectivo − gastos pagados con
            la caja. Luego cuentas lo que hay en el cajón: la diferencia dice si falta o sobra. Los abonos en
            efectivo no entran aquí, van a la caja de apartados.
          </InfoTip>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="opening-cash" className="flex items-center gap-1.5 text-muted-foreground">
            Fondo inicial
            <InfoTip>El cambio con el que se abrió la caja en la mañana (normalmente $200).</InfoTip>
          </label>
          <Input
            id="opening-cash"
            type="text"
            inputMode="decimal"
            value={openingCash}
            disabled={readOnly}
            onChange={(e) => onOpeningCash(e.target.value)}
            className={cn("w-32 text-right", !openingValid && "border-my-red")}
          />
        </div>
        <div className="flex justify-between">
          <span className="flex items-center gap-1.5">
            + Ventas en efectivo
            <InfoTip>
              Ventas de la caja cobradas en efectivo desde el corte anterior. No incluye liquidaciones de
              apartados (ese dinero entró antes como abono) ni ventas canceladas.
            </InfoTip>
          </span>
          <span className="tabular-nums text-my-green-dark">{amount(posCash)}</span>
        </div>
        {(isLoading || orderCash !== 0) && (
          <div className="flex justify-between">
            <span className="flex items-center gap-1.5">
              + Pedidos de servicio en efectivo
              <InfoTip>
                Anticipos y pagos de pedidos de servicio en efectivo, el día que se recibieron. Si se devolvió
                un anticipo, resta.
              </InfoTip>
            </span>
            <span className="tabular-nums text-my-green-dark">{amount(orderCash)}</span>
          </div>
        )}
        {(isLoading || cashExpenses !== 0) && (
          <div className="flex justify-between">
            <span className="flex items-center gap-1.5">
              − Gastos pagados con la caja
              <InfoTip>
                Gastos registrados en Gastos con &quot;Caja del día&quot;. Los pagados con ahorros o banco no salen
                de aquí.
              </InfoTip>
            </span>
            <span className="tabular-nums text-my-red-dark">{amount(cashExpenses)}</span>
          </div>
        )}
        <div className="flex justify-between border-t-2 border-foreground pt-2 text-base font-bold">
          <span>Esperado en caja</span>
          <span className="tabular-nums">{amount(expectedCash)}</span>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3">
          <label htmlFor="counted-cash" className="font-medium">
            Contado
            <span className="block text-xs font-normal text-muted-foreground">
              {countedIsExpected ? "Igual al esperado. Cámbialo si no cuadra." : "Lo que hay en la caja."}
            </span>
          </label>
          <div className="flex items-center gap-2">
            {!countedIsExpected && !readOnly && (
              <Button variant="ghost" size="sm" className="cursor-pointer text-xs" onClick={() => onCounted(null)}>
                Usar esperado
              </Button>
            )}
            <Input
              id="counted-cash"
              type="text"
              inputMode="decimal"
              value={countedText}
              disabled={readOnly}
              onChange={(e) => onCounted(e.target.value)}
              className={cn("w-32 text-right", !countedValid && "border-my-red")}
            />
          </div>
        </div>
        <div className="flex justify-between">
          <span className="flex items-center gap-1.5">
            Diferencia
            <InfoTip>Contado − esperado. Negativo es faltante (rojo); positivo, sobrante (verde).</InfoTip>
          </span>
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
          onChange={(e) => onNotes(e.target.value)}
          className="mt-2"
          rows={2}
        />
        {!readOnly && (
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            {hasClosing && (
              <Button variant="outline" className="cursor-pointer" disabled={isSaving} onClick={onCancelEdit}>
                Cancelar
              </Button>
            )}
            <Button
              className="cursor-pointer"
              disabled={isLoading || isSaving || disabled || !openingValid || !countedValid}
              onClick={onSave}
            >
              {isSaving ? <Loader2 className="animate-spin" /> : hasClosing ? <Save /> : <Lock />}
              {isSaving ? "Guardando..." : hasClosing ? "Guardar corrección" : "Cerrar corte"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
