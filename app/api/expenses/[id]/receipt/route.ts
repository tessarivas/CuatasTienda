import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { uploadReceiptImage, readReceiptFile } from "@/lib/cloudinary/receipt";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// POST /api/expenses/[id]/receipt — multipart con `file` (imagen).
// Adjunta (o reemplaza) la foto de la factura o el ticket de un gasto, sin
// importar cómo se pagó: sirve para la declaración. Mismo public_id cada vez
// (comprobantes/gastos/{id}), así que reemplazar no acumula copias.
export async function POST(req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const expense = await prisma.expense.findUnique({ where: { id }, select: { id: true } });
  if (!expense) {
    return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
  }

  const read = await readReceiptFile(req);
  if ("error" in read) {
    return NextResponse.json({ error: read.error }, { status: 400 });
  }

  try {
    const upload = await uploadReceiptImage(read.buffer, "gastos", String(id));
    const updated = await prisma.expense.update({
      where: { id },
      data: { receiptUrl: upload.secure_url },
      select: { id: true, receiptUrl: true },
    });
    return NextResponse.json(updated);
  } catch (err) {
    console.error("POST comprobante de gasto falló", err);
    return NextResponse.json({ error: "No se pudo subir el comprobante" }, { status: 500 });
  }
}
