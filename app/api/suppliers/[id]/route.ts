import { prisma } from "@/lib/db/client";
import {
  deleteSupplierImage,
  relabelSupplierImages,
  uploadSupplierImage,
} from "@/lib/cloudinary/supplier";
import { imageFileError } from "@/lib/cloudinary/upload";
import { NextResponse } from "next/server";
import { SERVICE_PREFIX_PATTERN } from "@/lib/services/folio";
import { Prisma } from "@/generated/prisma/client";

type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: {
      Product: {
        where: { status: { not: "Retirado" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          _count: {
            select: {
              LayawayItem: {
                where: { status: "Activo", Layaway: { status: "Activo" } },
              },
            },
          },
        },
      },
    },
  });

  if (!supplier) {
    return NextResponse.json(
      { error: "Negocio no encontrado" },
      { status: 404 }
    );
  }

  // Aplanar el _count a reservedCount para que el UI lo consuma directo.
  const response = {
    ...supplier,
    Product: supplier.Product.map(({ _count, ...p }) => ({
      ...p,
      reservedCount: _count.LayawayItem,
    })),
  };

  return NextResponse.json(response);
}

export async function PATCH(req: Request, { params }: Ctx) {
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

  const input = body as {
    name?: unknown;
    businessName?: unknown;
    cellphone?: unknown;
    email?: unknown;
    cutoffDay?: unknown;
    servicePrefix?: unknown;
    orderMaterials?: unknown;
  };

  const data: Prisma.SupplierUpdateInput = {};

  if (input.name !== undefined) {
    if (typeof input.name !== "string" || input.name.trim().length === 0) {
      return NextResponse.json(
        { error: "El nombre es obligatorio" },
        { status: 400 }
      );
    }
    data.name = input.name.trim();
  }

  if (input.businessName !== undefined) {
    if (input.businessName === null || input.businessName === "") {
      data.businessName = null;
    } else if (typeof input.businessName === "string") {
      data.businessName = input.businessName.trim();
    } else {
      return NextResponse.json(
        { error: "businessName inválido" },
        { status: 400 }
      );
    }
  }

  if (input.cellphone !== undefined) {
    if (input.cellphone === null || input.cellphone === "") {
      data.cellphone = null;
    } else if (typeof input.cellphone === "string") {
      data.cellphone = input.cellphone.trim();
    } else {
      return NextResponse.json(
        { error: "cellphone inválido" },
        { status: 400 }
      );
    }
  }

  if (input.email !== undefined) {
    if (input.email === null || input.email === "") {
      data.email = null;
    } else if (typeof input.email === "string") {
      data.email = input.email.trim();
    } else {
      return NextResponse.json({ error: "email inválido" }, { status: 400 });
    }
  }

  if (input.cutoffDay !== undefined) {
    if (input.cutoffDay === null) {
      data.cutoffDay = null;
    } else {
      const day = Number(input.cutoffDay);
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        return NextResponse.json(
          { error: "cutoffDay debe ser un día válido entre 1 y 31" },
          { status: 400 }
        );
      }
      data.cutoffDay = day;
    }
  }

  // Letras del folio de sus pedidos de servicio (CO → CO-001). Vacío =
  // calcularlas del nombre.
  if (input.servicePrefix !== undefined) {
    if (input.servicePrefix === null || input.servicePrefix === "") {
      data.servicePrefix = null;
    } else {
      const prefix =
        typeof input.servicePrefix === "string" ? input.servicePrefix.trim().toUpperCase() : "";
      if (!SERVICE_PREFIX_PATTERN.test(prefix)) {
        return NextResponse.json(
          { error: "Las letras del folio deben ser de 1 a 4 letras o números" },
          { status: 400 }
        );
      }
      data.servicePrefix = prefix;
    }
  }

  // Sus pedidos de servicio llevan "material a pedir" (prendas lisas…).
  if (input.orderMaterials !== undefined) {
    if (typeof input.orderMaterials !== "boolean") {
      return NextResponse.json({ error: "Valor inválido para el material de pedidos" }, { status: 400 });
    }
    data.orderMaterials = input.orderMaterials;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json(
      { error: "No hay cambios para aplicar" },
      { status: 400 }
    );
  }

  try {
    // Si cambia el nombre, las fotos en Cloudinary siguen al nombre nuevo
    // (carpeta de sus productos y nombre del logo); hace falta el anterior.
    const renaming = data.name !== undefined || data.businessName !== undefined;
    const before = renaming
      ? await prisma.supplier.findUnique({
          where: { id },
          select: { name: true, businessName: true },
        })
      : null;

    const updated = await prisma.supplier.update({ where: { id }, data });
    if (before) await relabelSupplierImages(before, updated);
    return NextResponse.json(updated);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { error: "Negocio no encontrado" },
        { status: 404 }
      );
    }
    console.error("PATCH supplier failed", err);
    return NextResponse.json(
      { error: "No se pudo actualizar el negocio" },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const id = parseId(rawId);
  if (id === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  // Los productos retirados no bloquean el borrado del proveedor.
  const productCount = await prisma.product.count({
    where: { supplierId: id, status: { not: "Retirado" } },
  });
  if (productCount > 0) {
    return NextResponse.json(
      {
        error:
          "No se puede eliminar el negocio porque tiene productos activos asociados",
        productCount,
      },
      { status: 409 }
    );
  }

  // Sus pedidos de servicio (aunque estén entregados) son parte del
  // historial de ventas: un proveedor con pedidos no se borra.
  const orderCount = await prisma.serviceOrder.count({ where: { supplierId: id } });
  if (orderCount > 0) {
    return NextResponse.json(
      {
        error: "No se puede eliminar el negocio porque tiene pedidos de servicio registrados",
        orderCount,
      },
      { status: 409 }
    );
  }

  // Promociones: si alguna ya se usó en una venta, es historial y el
  // proveedor no se borra; las que nunca se usaron se borran con él.
  const usedPromotions = await prisma.supplierPromotion.count({
    where: { supplierId: id, SaleItem: { some: {} } },
  });
  if (usedPromotions > 0) {
    return NextResponse.json(
      { error: "No se puede eliminar el negocio porque tiene ventas con promoción" },
      { status: 409 }
    );
  }

  try {
    await prisma.supplierPromotion.deleteMany({ where: { supplierId: id } });
    const deleted = await prisma.supplier.delete({ where: { id } });
    // Su logo ya no lo usa nadie; si falla sólo queda huérfano en Cloudinary.
    if (deleted.logo) {
      await deleteSupplierImage(id).catch((err) =>
        console.error("No se pudo borrar el logo en Cloudinary", err)
      );
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { error: "Negocio no encontrado" },
        { status: 404 }
      );
    }
    console.error("DELETE supplier failed", err);
    return NextResponse.json(
      { error: "No se pudo eliminar el negocio" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const { id: rawId } = await params;
  const supplierId = parseId(rawId);
  if (supplierId === null) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    return NextResponse.json({ error: "No file" }, { status: 400 });
  }
  const fileError = imageFileError(file);
  if (fileError) {
    return NextResponse.json({ error: fileError }, { status: 400 });
  }

  const supplier = await prisma.supplier.findUnique({
    where: { id: supplierId },
  });

  if (!supplier) {
    return NextResponse.json(
      { error: "Supplier not found" },
      { status: 404 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // 🔁 overwrite same public_id
  const upload = await uploadSupplierImage(buffer, supplier);

  const updated = await prisma.supplier.update({
    where: { id: supplierId },
    data: { logo: upload.secure_url },
  });

  return NextResponse.json(updated);
}
