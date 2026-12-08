import { cn } from "@/lib/utils";
import {
  type ApiServiceOrder,
  STAGE_LABEL,
  STAGE_TAG,
  isLate,
  isPaidUp,
  orderStage,
} from "../service-order-utils";

// Etiquetas de un pedido: su etapa (En proceso, Listo para recoger,
// Entregado, Cancelado) y, mientras está por entregar, "Pagado" si ya no
// debe nada y "Atrasado" si pasó el día prometido.
export function OrderTags({
  order,
  today,
  className,
}: {
  order: ApiServiceOrder;
  today: string;
  className?: string;
}) {
  const stage = orderStage(order);
  return (
    <span className={cn("flex flex-wrap items-center gap-1", className)}>
      <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", STAGE_TAG[stage])}>
        {STAGE_LABEL[stage]}
      </span>
      {isPaidUp(order) && (
        <span className="rounded-md bg-my-green-light px-2 py-0.5 text-xs font-medium text-my-green-dark">
          Pagado
        </span>
      )}
      {today && isLate(order, today) && (
        <span className="rounded-md bg-my-red-light px-2 py-0.5 text-xs font-medium text-my-red-dark">
          Atrasado
        </span>
      )}
    </span>
  );
}
