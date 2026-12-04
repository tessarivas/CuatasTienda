"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { DashboardContext } from "../layout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AddClientModal } from "./_components/add-client-modal";
import { ClientCard } from "./_components/client-card";
import { ClientCardSkeleton } from "./_components/client-card-skeleton";
import { Search, UserCheck, UserPlus, Users, Wallet } from "lucide-react";
import { StatCard, STAT_ROW } from "../_components/stat-card";
import { TablePagination, usePagination } from "../_components/table-pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type Client } from "@/lib/data";
import { formatMoney } from "../sales/sales-utils";
import { normalizeClient, type ApiClient } from "@/lib/clients/normalize";
import { toast } from "@/lib/toast";

// Filtro de la lista: unos ordenan (abonos más recientes, recién agregados)
// y otros dejan sólo a algunos clientes. "Recién agregados" usa el id, que
// crece con cada cliente nuevo (Client no guarda fecha de alta).
type ClientFilter =
  | "todos"
  | "abonos-recientes"
  | "recien-agregados"
  | "con-abono"
  | "sin-abonar"
  | "con-apartados"
  | "sin-apartados";

const FILTERS: { value: ClientFilter; label: string }[] = [
  { value: "todos", label: "Todos (A a Z)" },
  { value: "abonos-recientes", label: "Abonos más recientes" },
  { value: "recien-agregados", label: "Recién agregados" },
  { value: "con-abono", label: "Con abono" },
  { value: "sin-abonar", label: "Sin abonar" },
  { value: "con-apartados", label: "Con productos apartados" },
  { value: "sin-apartados", label: "Sin productos apartados" },
];

function applyClientFilter(list: Client[], filter: ClientFilter): Client[] {
  switch (filter) {
    case "abonos-recientes":
      // Los que nunca han abonado van al final, por nombre.
      return [...list].sort((a, b) => (b.lastPaymentAt ?? "").localeCompare(a.lastPaymentAt ?? ""));
    case "recien-agregados":
      return [...list].sort((a, b) => Number(b.id) - Number(a.id));
    case "con-abono":
      return list.filter((c) => c.balance > 0);
    case "sin-abonar":
      return list.filter((c) => c.balance <= 0);
    case "con-apartados":
      return list.filter((c) => (c.reservedCount ?? 0) > 0);
    case "sin-apartados":
      return list.filter((c) => (c.reservedCount ?? 0) === 0);
    default:
      return list;
  }
}

// Tarjetas por página: 4 filas de 4 (en celular, 8 filas de 2).
const CARDS_PER_PAGE = 16;

export default function Page() {
  const router = useRouter();

  const { clients, setClients, isLoadingClients } =
    React.useContext(DashboardContext);

  const [searchTerm, setSearchTerm] = React.useState("");
  const [filter, setFilter] = React.useState<ClientFilter>("todos");
  const [isAddModalOpen, setIsAddModalOpen] = React.useState(false);

  const handleAddClient = async (newClientData: {
    name: string;
    phone: string;
  }) => {
    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newClientData.name,
          cellphone: newClientData.phone,
        }),
      });
      if (!res.ok) {
        const { error: message } = await res.json();
        toast.error(message ?? "No se pudo crear el cliente");
        return;
      }
      const created: ApiClient = await res.json();
      setClients((prev) => [normalizeClient(created), ...prev]);
      setIsAddModalOpen(false);
      toast.success(`Cliente ${created.name} agregado`);
    } catch {
      toast.error("No se pudo crear el cliente");
    }
  };

  const handleCardClick = (clientId: string) => {
    router.push(`/admin/dashboard/clients/${clientId}`);
  };

  const filteredClients = applyClientFilter(
    clients.filter((client) => client.name.toLowerCase().includes(searchTerm.toLowerCase())),
    filter
  );
  const pagination = usePagination(filteredClients, [searchTerm, filter].join("|"), CARDS_PER_PAGE);

  // Calcular estadísticas
  const totalClients = clients.length;
  const clientsWithBalance = clients.filter((c) => c.balance > 0).length;
  const totalBalance = clients.reduce((sum, c) => sum + c.balance, 0);

  return (
    <>
      <div className="p-4 space-y-4">
        <h1 className="text-2xl font-bold">Apartados y Crédito de Clientes</h1>

        {/* Highlights (StatCard), mismo formato en todas las páginas. El
            saldo es dinero a favor, no deuda, así que va en verde. */}
        <div className={STAT_ROW}>
          <StatCard
            color="yellow"
            icon={Users}
            title="Total de Clientes"
            value={totalClients}
            hint="Registrados en la tienda"
            loading={isLoadingClients}
          />
          <StatCard
            color="red"
            icon={UserCheck}
            title="Clientes con Saldo"
            value={clientsWithBalance}
            hint="Con abonos a su favor"
            loading={isLoadingClients}
          />
          <StatCard
            color="blue"
            icon={Wallet}
            title="Saldo Total entre todos los Clientes"
            value={formatMoney(totalBalance)}
            hint="Dinero abonado que la tienda guarda"
            loading={isLoadingClients}
          />
        </div>
        {/* Búsqueda y, a su derecha, el filtro; "Agregar Cliente" hasta la
            derecha. En celular: búsqueda y filtro en un renglón y el botón
            abajo a lo ancho. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <div className="relative sm:w-72">
            <Input
              placeholder="Buscar por nombre..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <Search className="h-5 w-5 text-muted-foreground" />
            </div>
          </div>
          <Select value={filter} onValueChange={(v) => setFilter(v as ClientFilter)}>
            <SelectTrigger className="w-full cursor-pointer sm:w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            className="col-span-2 w-full cursor-pointer sm:ml-auto sm:w-auto"
            onClick={() => setIsAddModalOpen(true)}
          >
            <UserPlus />
            Agregar Cliente
          </Button>
        </div>

        {/* Grid de Clientes. clients viene de DashboardContext (fetch en
            layout.tsx): mientras llega, la página ya está armada y sólo la
            cuadrícula muestra tarjetas grises. */}
        {isLoadingClients ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 8 }, (_, i) => (
              <ClientCardSkeleton key={i} />
            ))}
          </div>
        ) : filteredClients.length > 0 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {pagination.pageItems.map((client) => (
                <ClientCard
                  key={client.id}
                  client={client}
                  onClick={() => handleCardClick(client.id)}
                />
              ))}
            </div>
            <TablePagination
              {...pagination}
              className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 px-4">
            {/* Mismo tratamiento neutral que el estado vacío de
                supplier-products-list.tsx: círculo bg-muted, sin degradado
                morado/rosa ni glow — la app no usa ese acento en ningún
                otro lado. */}
            <div className="rounded-full bg-muted p-6 mb-4">
              <Users className="h-12 w-12 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-2">
              {searchTerm || filter !== "todos"
                ? "No se encontraron clientes"
                : "No hay clientes registrados"}
            </h3>
            <p className="text-sm text-muted-foreground mb-6 text-center max-w-md">
              {searchTerm || filter !== "todos"
                ? "Intenta con otra búsqueda u otro filtro"
                : "Comienza agregando tu primer cliente para llevar el registro de sus compras"}
            </p>
            {!searchTerm && filter === "todos" && (
              <Button
                variant="outline"
                className="cursor-pointer"
                onClick={() => setIsAddModalOpen(true)}
              >
                <UserPlus />
                Agregar Primer Cliente
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Modal para agregar cliente */}
      <AddClientModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAdd={handleAddClient}
      />
    </>
  );
}
