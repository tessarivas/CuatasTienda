import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { type Client } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Tip } from "../../_components/tip";

interface ClientCardProps {
  client: Client;
  onClick: () => void;
}

// Sólo el nombre y su abono: sin avatar (los clientes nunca tienen foto y
// el ícono le quitaba vista al nombre cuando se busca a alguien). Con abono,
// el pie va en verde (-light de fondo, -dark de texto) para distinguirlos.
export function ClientCard({ client, onClick }: ClientCardProps) {
  const hasBalance = client.balance > 0;

  return (
    <Card
      onClick={onClick}
      className="flex cursor-pointer flex-col gap-0 overflow-hidden py-0 transition-shadow hover:shadow-lg"
    >
      <CardContent className="flex flex-1 items-center justify-center px-4 py-6">
        <Tip content={client.name} delay={300}>
          <p className="truncate text-center text-xl font-semibold">{client.name}</p>
        </Tip>
      </CardContent>
      <CardFooter
        className={cn(
          "justify-center p-2 text-center",
          hasBalance ? "bg-my-green-light text-my-green-dark" : "bg-muted"
        )}
      >
        {hasBalance ? (
          <span className="text-sm font-medium">
            Abono: ${client.balance.toLocaleString("es-MX")}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">Sin abonar</span>
        )}
      </CardFooter>
    </Card>
  );
}
