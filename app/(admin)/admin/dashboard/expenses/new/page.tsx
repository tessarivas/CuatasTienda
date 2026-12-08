"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardContext } from "../../layout";
import { useUnsavedChangesGuard } from "../../_components/unsaved-changes-guard";
import { CardSkeleton } from "../../_components/skeletons";
import { ExpenseForm } from "../_components/expense-form";
import { type ApiExpense, inventoryPieces } from "../expense-utils";
import { normalizeProducts, type ApiProduct } from "@/lib/products/normalize";
import { toast } from "@/lib/toast";

const LIST = "/admin/dashboard/expenses";

// "Registrar gasto" o, con ?editar={id}, "Editar gasto": página propia
// (antes era un modal y no cabía todo). Con "Registrar otro al terminar" se
// queda aquí, limpia, para el siguiente ticket; si no, regresa a Gastos.
export default function NewExpensePage() {
  const router = useRouter();
  const { products, setProducts, suppliers } = React.useContext(DashboardContext);
  // Con algo capturado, salir (menú, Regresar, Cancelar, cerrar la pestaña)
  // pregunta antes; se perdería el ticket.
  const [dirty, setDirty] = React.useState(false);
  const { confirmLeave, dialog } = useUnsavedChangesGuard(dirty);

  // ?editar= leído ya en el navegador (sin useSearchParams ni Suspense).
  const [editId, setEditId] = React.useState<string | null | undefined>(undefined);
  const [expense, setExpense] = React.useState<ApiExpense | null>(null);
  React.useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("editar");
    setEditId(id);
    if (!id) return;
    fetch(`/api/expenses/${id}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).error);
        return res.json();
      })
      .then((data: ApiExpense) => {
        if (data.cancelledAt) {
          toast.warning("Este gasto está anulado; ya no se edita");
          router.replace(LIST);
          return;
        }
        setExpense(data);
      })
      .catch(() => {
        toast.error("No se pudo cargar el gasto");
        router.replace(LIST);
      });
  }, [router]);

  const isEdit = !!editId;
  const ready = editId !== undefined && (!isEdit || expense !== null);

  // Las piezas que entraron cambian el inventario que ya está cargado en el
  // panel (caja, inventario): se vuelve a pedir.
  const reloadProducts = async () => {
    try {
      const res = await fetch("/api/products?include=all");
      if (!res.ok) return;
      const data: ApiProduct[] = await res.json();
      setProducts(normalizeProducts(data));
    } catch (error) {
      console.error("Error recargando productos", error);
    }
  };

  const handleSaved = (saved: ApiExpense, another: boolean) => {
    if (isEdit) {
      toast.success("Gasto actualizado");
      router.push(LIST);
      return;
    }
    const pieces = inventoryPieces(saved);
    if (pieces > 0) reloadProducts();
    toast.success(
      pieces > 0
        ? `Gasto registrado. Entraron ${pieces} ${pieces === 1 ? "pieza" : "piezas"} al inventario.`
        : "Gasto registrado"
    );
    if (!another) router.push(LIST);
  };

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="cursor-pointer"
          aria-label="Regresar a Gastos"
          onClick={() => confirmLeave(LIST)}
        >
          <ArrowLeft />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">{isEdit ? "Editar gasto" : "Registrar gasto"}</h1>
          <p className="text-sm text-muted-foreground">
            {isEdit
              ? "Lo que ya entró al inventario no cambia aquí; para eso, anula el gasto y regístralo de nuevo."
              : "Una factura o ticket. Lo que es para revender puede entrar directo al inventario."}
          </p>
        </div>
      </div>

      {ready ? (
        <ExpenseForm
          products={products}
          suppliers={suppliers}
          expense={expense}
          onSaved={handleSaved}
          onCancel={() => confirmLeave(LIST)}
          onProductCreated={(product) => setProducts((prev) => [product, ...prev])}
          onDirtyChange={setDirty}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <CardSkeleton rows={3} />
            <CardSkeleton rows={5} />
          </div>
          <CardSkeleton rows={5} />
        </div>
      )}
      {dialog}
    </div>
  );
}
