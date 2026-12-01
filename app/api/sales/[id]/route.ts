import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { SALE_ROW_SELECT } from "@/lib/sales/select";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// GET /api/sales/[id] — una sola venta con la misma forma que GET /api/sales
// (SALE_ROW_SELECT), para abrir su ticket desde otro lado: p. ej. al picarle
// a una venta en el Historial de Movimientos de un negocio. Sólo lectura.
export async function GET(_req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  try {
    const sale = await prisma.sale.findUnique({ where: { id }, select: SALE_ROW_SELECT });
    if (!sale) {
      return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
    }
    return NextResponse.json(sale);
  } catch (err) {
    console.error("GET venta falló", err);
    return NextResponse.json({ error: "No se pudo cargar la venta" }, { status: 500 });
  }
}
