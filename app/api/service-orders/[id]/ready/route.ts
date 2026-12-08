import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { ORDER_SELECT } from "@/lib/services/orders";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// POST /api/service-orders/[id]/ready — { ready: boolean }
// Marca (o desmarca) un pedido "Listo para recoger": el trabajo se terminó y
// sólo falta que el cliente pase. No es otro estado: sigue "Por entregar"
// (readyAt), así que cobrar, entregar, editar y cancelar no cambian. Sólo
// tiene sentido mientras está por entregar (409 si ya se entregó o canceló).
export async function POST(req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const ready = (body as { ready?: unknown }).ready;
  if (typeof ready !== "boolean") {
    return NextResponse.json({ error: "Falta indicar si está listo" }, { status: 400 });
  }

  try {
    const order = await prisma.serviceOrder.findUnique({
      where: { id },
      select: { status: true, readyAt: true },
    });
    if (!order) {
      return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    }
    if (order.status !== "PorEntregar") {
      return NextResponse.json(
        { error: "Este pedido ya no está por entregar" },
        { status: 409 }
      );
    }
    const updated = await prisma.serviceOrder.update({
      where: { id },
      // Volver a marcarlo listo conserva la hora original.
      data: { readyAt: ready ? (order.readyAt ?? new Date()) : null },
      select: ORDER_SELECT,
    });
    return NextResponse.json(updated);
  } catch (err) {
    console.error("POST pedido listo falló", err);
    return NextResponse.json(
      { error: "No se pudo actualizar el pedido" },
      { status: 500 }
    );
  }
}
