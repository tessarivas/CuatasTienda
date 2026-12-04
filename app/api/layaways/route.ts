import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { PaymentMethod, Prisma } from "@/generated/prisma/client";
import {
  requireUser,
  isUnsyncedUserError,
  unsyncedUserResponse,
} from "@/lib/auth/require-user";
import { lockClient } from "@/lib/clients/lock";

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

const VALID_METHODS: ReadonlyArray<PaymentMethod> = [
  PaymentMethod.Efectivo,
  PaymentMethod.Tarjeta,
  PaymentMethod.Transferencia,
];

// POST /api/layaways — apartar el carrito de la caja. Payload:
//   {
//     clientId?: number,                          // cliente existente, o
//     newClient?: { name, cellphone? },           // uno nuevo
//     items: [{ productId, quantity }],
//     deposit?: { amount, method }                // primer abono (opcional)
//   }
//
// Es lo mismo que apartar desde Inventario (POST /api/clients/[id]/layaway/
// items) pero de varias piezas a la vez, y todo en una transacción: si una
// pieza ya no está libre no se crea nada (ni el cliente nuevo ni el abono),
// en vez de dejar medio carrito apartado.
//
// Reglas de siempre:
//   - Un LayawayItem por pieza, con el precio de lista de hoy (snapshot). Los
//     apartados no llevan descuentos ni promociones; la caja avisa.
//   - Sólo productos (los servicios no se apartan) con piezas libres
//     (quantity − apartados activos). Product.status no se toca.
//   - El abono es un Payment "Abono" que sube el saldo del cliente; en
//     efectivo va a la caja de apartados en el corte. receivedBy, de la sesión.
export async function POST(req: Request) {
  const { user: sessionUser, response } = await requireUser();
  if (response) return response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const input = body as {
    clientId?: unknown;
    newClient?: unknown;
    items?: unknown;
    deposit?: unknown;
  };

  // Cliente: existente o nuevo, uno de los dos.
  let clientId: number | null = null;
  let newClient: { name: string; cellphone: string | null } | null = null;
  if (input.clientId !== undefined && input.clientId !== null) {
    const id = Number(input.clientId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Cliente inválido" }, { status: 400 });
    }
    clientId = id;
  } else if (input.newClient && typeof input.newClient === "object") {
    const nc = input.newClient as { name?: unknown; cellphone?: unknown };
    if (typeof nc.name !== "string" || nc.name.trim().length === 0) {
      return NextResponse.json(
        { error: "El nombre del cliente es obligatorio" },
        { status: 400 }
      );
    }
    if (nc.name.trim().length > 100) {
      return NextResponse.json(
        { error: "El nombre es demasiado largo" },
        { status: 400 }
      );
    }
    if (nc.cellphone !== undefined && nc.cellphone !== null && typeof nc.cellphone !== "string") {
      return NextResponse.json({ error: "Teléfono inválido" }, { status: 400 });
    }
    newClient = {
      name: nc.name.trim(),
      cellphone: typeof nc.cellphone === "string" && nc.cellphone.trim() ? nc.cellphone.trim() : null,
    };
  } else {
    return NextResponse.json(
      { error: "Elige un cliente o registra uno nuevo" },
      { status: 400 }
    );
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return NextResponse.json(
      { error: "El apartado no tiene productos" },
      { status: 400 }
    );
  }
  const lines: { productId: number; quantity: number }[] = [];
  for (const raw of input.items) {
    const it = raw as { productId?: unknown; quantity?: unknown };
    const productId = Number(it.productId);
    const quantity = Number(it.quantity);
    if (
      !Number.isInteger(productId) ||
      productId <= 0 ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      quantity > 1000
    ) {
      return NextResponse.json(
        { error: "Producto inválido en el apartado" },
        { status: 400 }
      );
    }
    if (lines.some((l) => l.productId === productId)) {
      return NextResponse.json(
        { error: "Producto repetido en el apartado" },
        { status: 400 }
      );
    }
    lines.push({ productId, quantity });
  }

  let deposit: { amount: string; method: PaymentMethod } | null = null;
  if (input.deposit !== undefined && input.deposit !== null) {
    const d = input.deposit as { amount?: unknown; method?: unknown };
    const amountStr =
      typeof d.amount === "string" || typeof d.amount === "number"
        ? String(d.amount).trim()
        : "";
    if (!MONEY_PATTERN.test(amountStr) || Number(amountStr) <= 0) {
      return NextResponse.json(
        { error: "El abono debe ser un monto mayor a 0 con hasta dos decimales" },
        { status: 400 }
      );
    }
    if (Number(amountStr) >= 100_000_000) {
      return NextResponse.json(
        { error: "El abono excede el máximo permitido" },
        { status: 400 }
      );
    }
    if (!(VALID_METHODS as readonly unknown[]).includes(d.method)) {
      return NextResponse.json(
        { error: "Método de pago inválido" },
        { status: 400 }
      );
    }
    deposit = { amount: Number(amountStr).toFixed(2), method: d.method as PaymentMethod };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      let client: { id: number } | null;
      if (clientId !== null) {
        client = await tx.client.findUnique({ where: { id: clientId }, select: { id: true } });
        if (!client) return { error: "Cliente no encontrado" as const, status: 404 };
      } else {
        client = await tx.client.create({
          data: { ...newClient!, currentBalance: "0.00" },
          select: { id: true },
        });
      }
      // El abono cambia el saldo: mismo candado que liquidar y devolver.
      await lockClient(tx, client.id);

      // Candado sobre los productos: dos apartados de la última pieza al
      // mismo tiempo leerían las mismas piezas libres.
      const ids = lines.map((l) => l.productId);
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${Prisma.join(ids)}) FOR UPDATE`;
      const products = await tx.product.findMany({
        where: { id: { in: ids } },
        select: { id: true, title: true, status: true, price: true, quantity: true, type: true },
      });

      for (const line of lines) {
        const product = products.find((p) => p.id === line.productId);
        if (!product) {
          return { error: "Alguno de los productos no existe" as const, status: 404 };
        }
        if (product.type === "SERVICE") {
          return { error: "Los servicios no se pueden apartar." as const, status: 400 };
        }
        if (product.status !== "Disponible") {
          return {
            error: `"${product.title}" ya no está disponible para apartar.` as const,
            status: 409,
          };
        }
        const reserved = await tx.layawayItem.count({
          where: { productId: product.id, status: "Activo", Layaway: { status: "Activo" } },
        });
        const available = (product.quantity ?? 0) - reserved;
        if (line.quantity > available) {
          return {
            error: `Sólo quedan ${Math.max(0, available)} piezas libres de "${product.title}"` as const,
            status: 409,
          };
        }
      }

      let layaway = await tx.layaway.findFirst({
        where: { clientId: client.id, status: "Activo" },
        select: { id: true },
      });
      if (!layaway) {
        layaway = await tx.layaway.create({
          data: { clientId: client.id, status: "Activo" },
          select: { id: true },
        });
      }
      const layawayId = layaway.id;

      // Una fila por pieza: así se cuentan las reservas y se liquida o
      // cancela pieza por pieza en la cuenta del cliente.
      await tx.layawayItem.createMany({
        data: lines.flatMap((line) => {
          const product = products.find((p) => p.id === line.productId)!;
          return Array.from({ length: line.quantity }, () => ({
            layawayId,
            productId: product.id,
            price: product.price,
          }));
        }),
      });

      if (deposit) {
        await tx.payment.create({
          data: {
            clientId: client.id,
            amount: deposit.amount,
            method: deposit.method,
            receivedBy: sessionUser.id,
          },
        });
        await tx.client.update({
          where: { id: client.id },
          data: { currentBalance: { increment: deposit.amount } },
        });
      }

      const finalClient = await tx.client.findUniqueOrThrow({ where: { id: client.id } });
      return {
        error: null,
        client: finalClient,
        pieces: lines.reduce((n, l) => n + l.quantity, 0),
      };
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { client: result.client, pieces: result.pieces },
      { status: 201 }
    );
  } catch (err) {
    if (isUnsyncedUserError(err)) return unsyncedUserResponse();
    console.error("POST apartado desde caja falló", err);
    return NextResponse.json(
      { error: "No se pudo crear el apartado" },
      { status: 500 }
    );
  }
}
