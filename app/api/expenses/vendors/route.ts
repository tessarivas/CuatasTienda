import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";

// GET /api/expenses/vendors — nombres a los que ya se les ha comprado
// ("Comprado a"), para sugerirlos al registrar un gasto y que no se escriba
// "Coca Cola", "coca-cola" y "COCA" como si fueran tres distintos.
export async function GET() {
  try {
    const rows = await prisma.expense.findMany({
      where: { vendor: { not: null }, cancelledAt: null },
      distinct: ["vendor"],
      orderBy: { vendor: "asc" },
      select: { vendor: true },
    });
    return NextResponse.json(rows.map((r) => r.vendor));
  } catch (err) {
    console.error("GET nombres de compras falló", err);
    return NextResponse.json({ error: "No se pudieron cargar los nombres" }, { status: 500 });
  }
}
