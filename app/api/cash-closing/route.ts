import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import {
  requireUser,
  isUnsyncedUserError,
  unsyncedUserResponse,
} from "@/lib/auth/require-user";
import { storeDayRange, storeDateString } from "@/lib/store-time";

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;
const MAX_MONEY = 100_000_000;

// "YYYY-MM-DD" → valor para la columna @db.Date (medianoche UTC de ese día).
const toDbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

const closingInclude = { User: { select: { name: true } } } as const;

// Cobros de una ventana [from, to): ventas de caja (con método de pago),
// abonos de clientes y anticipos/pagos de pedidos de servicio. Las
// liquidaciones de apartados no entran: no traen dinero nuevo, ese dinero
// entró antes como abono. La venta de un pedido de servicio tampoco: su
// dinero entró con cada anticipo o pago (ServiceOrderPayment).
// Los gastos pagados con el efectivo de la caja (Expense.source = Caja, no
// anulados) salen de la caja principal; se ubican en la ventana por la hora
// en que se registraron. Los de ahorros o banco no pasan por la caja.
async function collect(from: Date, to: Date) {
  const [sales, payments, orderPayments, expenses] = await Promise.all([
    prisma.sale.findMany({
      where: {
        cancelledAt: null,
        date: { gte: from, lt: to },
        paymentMethod: { not: null },
        ServiceOrder: { is: null },
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        folio: true,
        date: true,
        total: true,
        discount: true,
        paymentMethod: true,
        receiptUrl: true,
        // Para repartir la venta por negocio (ver byBusiness en GET).
        SaleItem: {
          select: {
            quantity: true,
            finalPrice: true,
            discount: true,
            Product: { select: { supplierId: true } },
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: { date: { gte: from, lt: to } },
      orderBy: { date: "asc" },
      select: {
        id: true,
        date: true,
        amount: true,
        method: true,
        kind: true,
        receiptUrl: true,
        Client: { select: { id: true, name: true } },
      },
    }),
    prisma.serviceOrderPayment.findMany({
      where: { date: { gte: from, lt: to } },
      orderBy: { date: "asc" },
      select: {
        id: true,
        date: true,
        amount: true,
        method: true,
        kind: true,
        receiptUrl: true,
        ServiceOrder: { select: { folio: true, customerName: true, supplierId: true } },
      },
    }),
    prisma.expense.findMany({
      where: { source: "Caja", cancelledAt: null, createdAt: { gte: from, lt: to } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        createdAt: true,
        vendor: true,
        category: true,
        total: true,
        ExpenseItem: { select: { description: true }, orderBy: { id: "asc" }, take: 1 },
      },
    }),
  ]);

  const zero = new Prisma.Decimal(0);
  let cashSales = zero;
  let cashPayments = zero;
  let bankTotal = zero;
  for (const s of sales) {
    if (s.paymentMethod === "Efectivo") cashSales = cashSales.plus(s.total);
    else bankTotal = bankTotal.plus(s.total);
  }
  // Una devolución de saldo (kind "Devolucion") es dinero que sale: resta
  // de la caja de apartados si fue en efectivo, o del banco si no.
  for (const p of payments) {
    const amount = p.kind === "Devolucion" ? p.amount.negated() : p.amount;
    if (p.method === "Efectivo") cashPayments = cashPayments.plus(amount);
    else bankTotal = bankTotal.plus(amount);
  }
  // Pedidos de servicio: el efectivo va a la caja principal, como una venta
  // (decidido con la tienda); una devolución de anticipo resta.
  for (const p of orderPayments) {
    const amount = p.kind === "Devolucion" ? p.amount.negated() : p.amount;
    if (p.method === "Efectivo") cashSales = cashSales.plus(amount);
    else bankTotal = bankTotal.plus(amount);
  }
  let cashExpenses = zero;
  for (const e of expenses) cashExpenses = cashExpenses.plus(e.total);
  return {
    sales,
    payments,
    orderPayments,
    expenses,
    cashSales,
    cashPayments,
    bankTotal,
    cashExpenses,
  };
}

// Dónde empieza el corte abierto: donde terminó el último corte. Si nunca
// se ha cerrado uno, desde el primer cobro registrado (venta de caja o
// abono) — empezar "hoy" dejaría fuera de todo corte lo cobrado antes del
// primer cierre. Sin cobros, al inicio del día de hoy. Si se olvidó cerrar
// algún día, sus cobros quedan en este corte (no se pierden).
async function openPeriodStart(today: string) {
  const last = await prisma.cashClosing.findFirst({
    orderBy: { periodEnd: "desc" },
    select: { periodEnd: true },
  });
  if (last) return last.periodEnd;

  const [firstSale, firstPayment] = await Promise.all([
    prisma.sale.findFirst({
      where: { paymentMethod: { not: null }, cancelledAt: null },
      orderBy: { date: "asc" },
      select: { date: true },
    }),
    prisma.payment.findFirst({
      orderBy: { date: "asc" },
      select: { date: true },
    }),
  ]);
  const firsts = [firstSale?.date, firstPayment?.date].filter(
    (d): d is Date => !!d
  );
  return firsts.length
    ? new Date(Math.min(...firsts.map((d) => d.getTime())))
    : storeDayRange(today)!.from;
}

// Ventas del corte repartidas por negocio: cada negocio "Cuatas …" (la tienda
// misma) por separado y todos los demás juntos en "Resto del colectivo". Una
// venta se reparte por renglón (precio × piezas − descuento); el descuento al
// ticket va al negocio del ticket (sólo se permite con uno solo). Los pagos de
// pedidos de servicio van al negocio del pedido (una devolución resta). Los
// abonos no entran: son saldo de clientes, no venta de un negocio. La suma da
// lo cobrado en ventas y pedidos (efectivo + banco).
async function byBusiness(day: Awaited<ReturnType<typeof collect>>) {
  const suppliers = await prisma.supplier.findMany({
    select: { id: true, name: true, businessName: true },
    orderBy: { id: "asc" },
  });
  const cuatas = suppliers.filter((s) =>
    (s.businessName || s.name).trim().toLowerCase().startsWith("cuatas")
  );
  const isCuatas = new Set(cuatas.map((s) => s.id));
  const REST = "resto";
  const keyOf = (supplierId: number | null | undefined) =>
    supplierId != null && isCuatas.has(supplierId) ? String(supplierId) : REST;

  const totals = new Map<string, { cents: number; tickets: Set<string> }>();
  const add = (key: string, cents: number, ticket: string) => {
    const t = totals.get(key) ?? { cents: 0, tickets: new Set<string>() };
    t.cents += cents;
    t.tickets.add(ticket);
    totals.set(key, t);
  };
  const toCents = (d: Prisma.Decimal) => Math.round(Number(d) * 100);

  for (const sale of day.sales) {
    for (const item of sale.SaleItem) {
      add(
        keyOf(item.Product.supplierId),
        toCents(item.finalPrice) * item.quantity - toCents(item.discount),
        `venta-${sale.id}`
      );
    }
    const ticketDiscount = toCents(sale.discount);
    if (ticketDiscount > 0 && sale.SaleItem[0]) {
      add(keyOf(sale.SaleItem[0].Product.supplierId), -ticketDiscount, `venta-${sale.id}`);
    }
  }
  for (const p of day.orderPayments) {
    const cents = toCents(p.amount) * (p.kind === "Devolucion" ? -1 : 1);
    add(keyOf(p.ServiceOrder.supplierId), cents, `pedido-${p.id}`);
  }

  const row = (key: string, name: string) => ({
    key,
    name,
    total: ((totals.get(key)?.cents ?? 0) / 100).toFixed(2),
    count: totals.get(key)?.tickets.size ?? 0,
  });
  return [
    ...cuatas.map((s) => row(String(s.id), s.businessName || s.name)),
    row(REST, "Resto del colectivo"),
  ];
}

// GET /api/cash-closing?date=YYYY-MM-DD (por defecto, hoy en la tienda)
//   - Día con corte: sus cobros en la ventana guardada [periodStart, periodEnd).
//   - Hoy sin corte: el corte abierto, desde el último cierre hasta ahora.
//   - Día pasado sin corte: closing null y sin cobros (sus cobros quedaron en
//     el siguiente corte que se cerró).
// `lateCount`: cobros hechos después de este cierre (si es el último corte);
// entran al corte siguiente.
export async function GET(req: Request) {
  const today = storeDateString();
  const date = new URL(req.url).searchParams.get("date") ?? today;
  if (!storeDayRange(date)) {
    return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  }

  try {
    const closing = await prisma.cashClosing.findUnique({
      where: { date: toDbDate(date) },
      include: closingInclude,
    });

    let periodStart: Date | null = null;
    let periodEnd: Date | null = null;
    if (closing) {
      periodStart = closing.periodStart;
      periodEnd = closing.periodEnd;
    } else if (date === today) {
      periodStart = await openPeriodStart(today);
      periodEnd = new Date();
    }

    const day = periodStart && periodEnd ? await collect(periodStart, periodEnd) : null;

    let lateCount = 0;
    if (closing) {
      const isLatest = !(await prisma.cashClosing.findFirst({
        where: { periodEnd: { gt: closing.periodEnd } },
        select: { id: true },
      }));
      if (isLatest) {
        const late = await collect(closing.periodEnd, new Date());
        lateCount =
          late.sales.length +
          late.payments.length +
          late.orderPayments.length +
          late.expenses.length;
      }
    }

    return NextResponse.json({
      date,
      isToday: date === today,
      periodStart,
      periodEnd: closing ? periodEnd : null,
      // Sin los renglones: sólo sirven para byBusiness.
      sales: (day?.sales ?? []).map((s) => ({
        id: s.id,
        folio: s.folio,
        date: s.date,
        total: s.total,
        paymentMethod: s.paymentMethod,
        receiptUrl: s.receiptUrl,
      })),
      byBusiness: day ? await byBusiness(day) : [],
      payments: day?.payments ?? [],
      orderPayments: day?.orderPayments ?? [],
      expenses: (day?.expenses ?? []).map((e) => ({
        id: e.id,
        date: e.createdAt,
        vendor: e.vendor,
        category: e.category,
        total: e.total,
        description: e.ExpenseItem[0]?.description ?? null,
      })),
      summary: {
        cashSales: (day?.cashSales ?? new Prisma.Decimal(0)).toFixed(2),
        cashPayments: (day?.cashPayments ?? new Prisma.Decimal(0)).toFixed(2),
        bankTotal: (day?.bankTotal ?? new Prisma.Decimal(0)).toFixed(2),
        cashExpenses: (day?.cashExpenses ?? new Prisma.Decimal(0)).toFixed(2),
      },
      closing,
      lateCount,
    });
  } catch (err) {
    console.error("GET corte de caja falló", err);
    return NextResponse.json(
      { error: "No se pudo cargar el corte de caja" },
      { status: 500 }
    );
  }
}

// PUT /api/cash-closing — { date, openingCash, countedCash, notes? }
//   - Hoy sin corte: lo cierra. Ventana = [inicio del corte abierto, ahora).
//   - Día con corte: lo corrige (es de admin). La ventana no se mueve; se
//     recalcula el resumen dentro de ella.
//   - Día pasado sin corte: no se puede cerrar (sus cobros ya están en otro).
// closedBy es quien lo cerró la primera vez (de la sesión).
export async function PUT(req: Request) {
  const { user: sessionUser, response } = await requireUser();
  if (response) return response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  const input = body as {
    date?: unknown;
    openingCash?: unknown;
    countedCash?: unknown;
    notes?: unknown;
  };

  const date = typeof input.date === "string" ? input.date : "";
  if (!storeDayRange(date)) {
    return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  }

  const parseMoney = (value: unknown) => {
    const text = typeof value === "number" ? String(value) : value;
    if (typeof text !== "string" || !MONEY_PATTERN.test(text.trim())) return null;
    const n = Number(text);
    return n <= MAX_MONEY ? new Prisma.Decimal(n.toFixed(2)) : null;
  };
  const openingCash = parseMoney(input.openingCash);
  const countedCash = parseMoney(input.countedCash);
  if (!openingCash || !countedCash) {
    return NextResponse.json(
      { error: "El fondo inicial y el efectivo contado deben ser montos válidos" },
      { status: 400 }
    );
  }
  let notes: string | null = null;
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== "string") {
      return NextResponse.json({ error: "Notas inválidas" }, { status: 400 });
    }
    notes = input.notes.trim().slice(0, 1000) || null;
  }

  // Lo que se guarda en ambos casos: resumen de la ventana + conteo. El
  // esperado es sólo la caja principal; los abonos en efectivo van a la
  // caja de apartados.
  const summarize = async (from: Date, to: Date) => {
    const day = await collect(from, to);
    // Gastos pagados con el efectivo de la caja salen de la caja principal.
    const expectedCash = openingCash.plus(day.cashSales).minus(day.cashExpenses);
    return {
      openingCash,
      cashSales: day.cashSales,
      cashPayments: day.cashPayments,
      bankTotal: day.bankTotal,
      cashExpenses: day.cashExpenses,
      expectedCash,
      countedCash,
      difference: countedCash.minus(expectedCash),
      notes,
    };
  };

  try {
    const existing = await prisma.cashClosing.findUnique({
      where: { date: toDbDate(date) },
    });

    if (existing) {
      const data = await summarize(existing.periodStart, existing.periodEnd);
      const closing = await prisma.cashClosing.update({
        where: { id: existing.id },
        data,
        include: closingInclude,
      });
      return NextResponse.json(closing);
    }

    const today = storeDateString();
    if (date !== today) {
      return NextResponse.json(
        { error: "Sólo se puede cerrar el corte de hoy" },
        { status: 400 }
      );
    }
    const periodStart = await openPeriodStart(today);
    const periodEnd = new Date();
    const data = await summarize(periodStart, periodEnd);
    const closing = await prisma.cashClosing.create({
      data: {
        date: toDbDate(date),
        periodStart,
        periodEnd,
        closedAt: periodEnd,
        closedBy: sessionUser.id,
        ...data,
      },
      include: closingInclude,
    });
    return NextResponse.json(closing, { status: 201 });
  } catch (err) {
    if (isUnsyncedUserError(err)) return unsyncedUserResponse();
    // Dos personas cerrando el mismo día a la vez: el índice único de date
    // rechaza la segunda.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "El corte de hoy ya se cerró; recarga la página" },
        { status: 409 }
      );
    }
    console.error("PUT corte de caja falló", err);
    return NextResponse.json(
      { error: "No se pudo guardar el corte de caja" },
      { status: 500 }
    );
  }
}
