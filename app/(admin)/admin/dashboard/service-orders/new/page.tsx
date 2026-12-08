"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardContext } from "../../layout";
import { useUnsavedChangesGuard } from "../../_components/unsaved-changes-guard";
import { CardSkeleton } from "../../_components/skeletons";
import { OrderForm } from "../_components/order-form";
import { type ApiServiceOrder } from "../service-order-utils";
import { toast } from "@/lib/toast";

const LIST = "/admin/dashboard/service-orders";

// Nuevo pedido de servicio (?servicio={id} lo abre con ese servicio, desde
// Inventario) o editar uno (?editar={id}). Página propia en lugar de modal:
// son varios campos por servicio. Al guardar regresa a la lista con el
// pedido abierto (?ver={id}) para imprimirlo de una vez.
export default function NewServiceOrderPage() {
  const router = useRouter();
  const { suppliers, products } = React.useContext(DashboardContext);
  const [dirty, setDirty] = React.useState(false);
  const { confirmLeave, dialog } = useUnsavedChangesGuard(dirty);

  // Parámetros leídos ya en el navegador (sin useSearchParams ni Suspense).
  const [params, setParams] = React.useState<{ editId: string | null; serviceId: string | null } | null>(null);
  const [order, setOrder] = React.useState<ApiServiceOrder | null>(null);
  React.useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const editId = search.get("editar");
    setParams({ editId, serviceId: search.get("servicio") });
    if (!editId) return;
    fetch(`/api/service-orders/${editId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json()).error);
        return res.json();
      })
      .then((data: ApiServiceOrder) => {
        if (data.status !== "PorEntregar") {
          toast.warning("Este pedido ya no se puede editar");
          router.replace(LIST);
          return;
        }
        setOrder(data);
      })
      .catch(() => {
        toast.error("No se pudo cargar el pedido");
        router.replace(LIST);
      });
  }, [router]);

  const isEdit = !!params?.editId;
  const ready = params !== null && (!isEdit || order !== null);

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="cursor-pointer"
          aria-label="Regresar a Pedidos de servicio"
          onClick={() => confirmLeave(LIST)}
        >
          <ArrowLeft />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">
            {isEdit ? `Editar pedido ${order?.folio ?? ""}` : "Nuevo pedido de servicio"}
          </h1>
          <p className="text-sm text-muted-foreground">
            El cliente deja anticipo y paga lo que resta cuando recoge.
          </p>
        </div>
      </div>

      {ready ? (
        <OrderForm
          suppliers={suppliers}
          products={products}
          order={order}
          initialServiceId={params.serviceId}
          onDirtyChange={setDirty}
          onCancel={() => confirmLeave(LIST)}
          onSaved={(saved) => {
            toast.success(isEdit ? "Pedido actualizado" : `Pedido ${saved.folio} guardado`);
            router.push(`${LIST}?ver=${saved.id}`);
          }}
        />
      ) : (
        // Mientras llega el pedido a editar: la forma de las tarjetas.
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <CardSkeleton rows={3} />
            <CardSkeleton rows={6} />
          </div>
          <CardSkeleton rows={4} />
        </div>
      )}
      {dialog}
    </div>
  );
}
