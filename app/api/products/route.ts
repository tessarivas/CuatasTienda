import { prisma } from "@/lib/db/client";
import { NextResponse } from "next/server";
import {
  uploadProductImage,
  deleteProductImage,
} from "@/lib/cloudinary/product";
import { imageFileError } from "@/lib/cloudinary/upload";
import { isAdminRole } from "@/lib/auth/roles";
import { randomBytes } from "crypto";
import { servicePrefixFor } from "@/lib/services/folio";
import { Prisma } from "@/generated/prisma/client";
import { supabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/require-user";

// Proyección para consumidores anónimos (catálogo público). Deja fuera
// supplierId, soldCount, code, quantity y reservedCount: son datos internos.
// Sí lleva el nombre comercial del proveedor (`supplier`): la página pública
// filtra "Marcas locales" por proveedor, y ese nombre ya es público.
function toPublicProduct(p: {
  id: number;
  title: string;
  price: Prisma.Decimal;
  picture: string | null;
  type: string;
  Supplier: { businessName: string | null } | null;
}) {
  return {
    id: p.id,
    title: p.title,
    price: p.price,
    picture: p.picture,
    type: p.type,
    supplier: p.Supplier?.businessName ?? null,
  };
}

// GET: el POS usa la variante por defecto — sólo productos "Disponible" con
// stock libre (quantity > reservedCount). Admin (`?include=all`) devuelve
// todo excepto "Retirado" con el conteo de reservas para que el UI muestre
// disponibilidad. Cada producto incluye `reservedCount` = LayawayItem en
// Layaways activos.
//
// Esta ruta es la única de /api que proxy.ts deja pasar sin sesión (y sin
// revisar el rol), para servir de catálogo público. Por eso el rol se revisa
// aquí: sólo un ADMIN recibe el payload completo y puede pedir
// `?include=all`; cualquier otro (sin sesión o USER) ve la proyección
// recortada.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const includeAll = url.searchParams.get("include") === "all";
    // La página pública pide `?view=public` para recibir siempre la
    // proyección recortada, aunque quien la visite tenga sesión de ADMIN.
    const forcePublic = url.searchParams.get("view") === "public";

    const supabase = await supabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const dbUser = user
      ? await prisma.user.findUnique({
          where: { id: user.id },
          select: { role: true },
        })
      : null;
    const isAdmin = isAdminRole(dbUser?.role);

    if (includeAll && !user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }
    if (includeAll && !isAdmin) {
      return NextResponse.json(
        { error: "Tu cuenta no tiene acceso al panel" },
        { status: 403 }
      );
    }

    const where = includeAll
      ? { status: { not: "Retirado" } }
      : { status: "Disponible" };

    const products = await prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        Supplier: { select: { businessName: true } },
        _count: {
          select: {
            LayawayItem: {
              where: { status: "Activo", Layaway: { status: "Activo" } },
            },
          },
        },
      },
    });

    const withCount = products.map(({ _count, ...p }) => ({
      ...p,
      reservedCount: _count.LayawayItem,
    }));

    // El POS sólo quiere items vendibles. Los servicios (quantity = null)
    // no tienen inventario: siempre están disponibles. Los productos sólo
    // pasan si hay unidades libres (quantity - reservedCount > 0).
    const filtered = includeAll
      ? withCount
      : withCount.filter((p) =>
          p.type === "SERVICE"
            ? true
            : (p.quantity ?? 0) - p.reservedCount > 0
        );

    // La misma URL responde distinto con y sin sesión: que ningún caché
    // (CDN del hosting) guarde una y se la sirva al otro.
    const noStore = { headers: { "Cache-Control": "private, no-store" } };
    if (!isAdmin || (forcePublic && !includeAll)) {
      // Los marcados "no mostrar en la página de la tienda" se siguen
      // vendiendo, pero no salen en el catálogo público.
      return NextResponse.json(
        filtered.filter((p) => p.showOnLanding).map(toPublicProduct),
        noStore
      );
    }

    // `lastSoldAt`: cuándo se vendió por última vez (caja, liquidación o
    // pedido), para que la caja abra con lo recién vendido primero. El
    // SaleItem con el id más alto de cada producto es su venta más reciente
    // (los ids crecen con el tiempo); de ahí se toma la fecha de su Sale.
    const latest = await prisma.saleItem.groupBy({
      by: ["productId"],
      _max: { id: true },
    });
    const latestIds = latest
      .map((l) => l._max.id)
      .filter((id): id is number => id !== null);
    const latestItems = latestIds.length
      ? await prisma.saleItem.findMany({
          where: { id: { in: latestIds } },
          select: { productId: true, Sale: { select: { date: true } } },
        })
      : [];
    const lastSoldAt = new Map(
      latestItems.map((i) => [i.productId, i.Sale.date.toISOString()])
    );

    return NextResponse.json(
      filtered.map((p) => ({ ...p, lastSoldAt: lastSoldAt.get(p.id) ?? null })),
      noStore
    );
  } catch (err) {
    console.error("GET productos falló", err);
    return NextResponse.json(
      { error: "No se pudieron cargar los productos" },
      { status: 500 }
    );
  }
}

const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/;

// Alfabeto sin caracteres ambiguos (0/O, 1/I/L).
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

// Código del producto: letras del proveedor (las mismas del folio de sus
// pedidos de servicio, p. ej. CU para Cuatas) + 8 caracteres al azar:
// CU-PAV6ANCG. No cambia nunca, aunque después cambien las letras del
// proveedor o el producto pase a otro: ya puede estar impreso en etiquetas.
// (Antes de 2026-10-08 todos empezaban con "CT-"; se cambiaron una vez.)
function generateProductCode(prefix: string): string {
  const bytes = randomBytes(8);
  let suffix = "";
  for (let i = 0; i < 8; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${prefix}-${suffix}`;
}

// POST: crear producto. Flujo:
//   1. Validar input + existencia del proveedor (404 temprano).
//   2. Generar un código único (letras del proveedor + 8 al azar).
//   3. Si hay imagen, subirla a Cloudinary (`products/{code}`, en la carpeta
//      visible del proveedor).
//   4. Insertar la fila con la URL de la imagen ya poblada.
//   5. Si la inserción colisiona en `code` (P2002), borrar la imagen huérfana
//      y reintentar con otro código.
export async function POST(req: Request) {
  // Quién lo da de alta, para el "Alta inicial" del historial del negocio.
  // Sale de la sesión, nunca del formulario.
  const { user: sessionUser, response } = await requireUser();
  if (response) return response;

  try {
    const formData = await req.formData();

    const title = (formData.get("title") as string | null)?.trim() ?? "";
    const rawPrice = formData.get("price");
    const rawQuantity = formData.get("quantity");
    const supplierId = Number(formData.get("supplierId"));
    const rawType = (formData.get("type") as string | null) ?? "PRODUCT";
    const image = formData.get("image") as File | null;

    // (#1) `status` siempre se fuerza a "Disponible" al crear — los demás
    // estados sólo se alcanzan por flujos de negocio (apartado, venta, retiro).
    const status = "Disponible";

    // (#1) `type` debe ser uno de los dos valores del enum de Prisma.
    if (rawType !== "PRODUCT" && rawType !== "SERVICE") {
      return NextResponse.json(
        { error: "Tipo de producto inválido" },
        { status: 400 }
      );
    }
    const type: "PRODUCT" | "SERVICE" = rawType;
    const isService = type === "SERVICE";

    const priceStr = typeof rawPrice === "string" ? rawPrice.trim() : "";
    if (!MONEY_PATTERN.test(priceStr)) {
      return NextResponse.json(
        { error: "El precio debe tener hasta dos decimales" },
        { status: 400 }
      );
    }
    if (Number(priceStr) >= 100_000_000) {
      return NextResponse.json(
        { error: "El precio excede el máximo permitido" },
        { status: 400 }
      );
    }
    const price = Number(priceStr).toFixed(2);

    // Los servicios no tienen inventario. Ignoramos cualquier `quantity`
    // enviado y persistimos `null`. Los productos sí exigen cantidad > 0,
    // salvo los que se crean desde una compra en Gastos (`fromPurchase`):
    // nacen en 0 porque sus piezas las sube el gasto al guardarse (con su
    // StockMovement); si nacieran con piezas, se contarían dos veces.
    const fromPurchase = formData.get("fromPurchase") === "1";
    let quantity: number | null;
    if (isService) {
      quantity = null;
    } else if (fromPurchase) {
      quantity = 0;
    } else {
      const parsed = Number(rawQuantity);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: "La cantidad debe ser un entero positivo" },
          { status: 400 }
        );
      }
      quantity = parsed;
    }

    if (!title || !supplierId) {
      return NextResponse.json(
        { error: "Título y negocio son obligatorios" },
        { status: 400 }
      );
    }

    const imageError = image ? imageFileError(image) : null;
    if (imageError) {
      return NextResponse.json({ error: imageError }, { status: 400 });
    }

    // (#4) Verificar que el proveedor exista antes de tocar Cloudinary / DB.
    const supplier = await prisma.supplier.findUnique({
      where: { id: supplierId },
      select: { id: true, servicePrefix: true, businessName: true, name: true },
    });
    if (!supplier) {
      return NextResponse.json(
        { error: "Negocio no encontrado" },
        { status: 404 }
      );
    }

    // Leer el buffer una sola vez (cada attempt lo re-sube al folder del nuevo code).
    const imageBuffer = image
      ? Buffer.from(await image.arrayBuffer())
      : null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateProductCode(servicePrefixFor(supplier));
      let pictureUrl: string | null = null;

      if (imageBuffer) {
        const upload = await uploadProductImage(imageBuffer, {
          code,
          title,
          Supplier: supplier,
        });
        pictureUrl = upload.secure_url;
      }

      try {
        const product = await prisma.product.create({
          data: {
            title,
            price,
            quantity,
            status,
            code,
            picture: pictureUrl,
            type,
            Supplier: { connect: { id: supplierId } },
            User: { connect: { id: sessionUser.id } },
          },
        });
        return NextResponse.json(product, { status: 201 });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          // Colisión de código: limpiamos la imagen huérfana y reintentamos.
          if (pictureUrl) {
            await deleteProductImage(code).catch(() => {});
          }
          continue;
        }
        // Cualquier otro error: limpiamos el upload para no dejar huérfanos.
        if (pictureUrl) {
          await deleteProductImage(code).catch(() => {});
        }
        throw err;
      }
    }

    return NextResponse.json(
      { error: "No se pudo generar un código único para el producto" },
      { status: 500 }
    );
  } catch (err) {
    console.error("POST producto falló", err);
    return NextResponse.json(
      { error: "No se pudo crear el producto" },
      { status: 500 }
    );
  }
}
