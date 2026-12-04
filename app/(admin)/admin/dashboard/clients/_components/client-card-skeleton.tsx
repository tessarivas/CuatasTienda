import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Tarjeta de cliente mientras carga: misma estructura que client-card.tsx
// (el nombre y el pie con el saldo).
export function ClientCardSkeleton() {
  return (
    <Card className="flex flex-col gap-0 overflow-hidden py-0">
      <CardContent className="flex flex-1 items-center justify-center px-4 py-6">
        <Skeleton className="h-7 w-3/4" />
      </CardContent>
      <CardFooter className="justify-center bg-muted p-2">
        <Skeleton className="h-5 w-24 bg-stone-200" />
      </CardFooter>
    </Card>
  );
}
