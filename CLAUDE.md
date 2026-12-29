# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Spanish-language (es-MX) retail back-office for a small consignment store: suppliers, inventory,
clients with credit balances, layaways ("apartados"), and a POS screen.

Check `TODO.md` for agreed-but-not-built work. Finished items are marked `- [x]` and moved to
its dated **Completado** section at the bottom (don't just delete them). Currently open: exporting/printing barcode labels (the label itself already renders:
`dashboard/_components/product-label.tsx`, Code 128 via `jsbarcode`, shown in the product detail
modal with the barcode, code, supplier and price), plus "a futuro" ideas under Gastos (drafts,
a vendor catalog, a saved history of the Lista para pedir).

The list pages `suppliers/page.tsx` and `clients/page.tsx` share one layout: title left, search +
primary CTA right on the same row, then a 3-card highlights row, then a `grid-cols-2
md:grid-cols-4` card grid. Keep new list pages consistent with it.

**Highlight cards always use `dashboard/_components/stat-card.tsx` (`StatCard`)** — title + icon,
main value, small hint below — never a hand-built div. Look (the home page's, used everywhere
since 2026-12-03): the whole card in the `-light` tone, no border or header band, everything
centered (small `-dark` title, big value, gray hint) and the icon large and faint in the
bottom-right corner as a watermark. The earlier looks (fully colored, then a colored header band)
felt heavy. Their row uses the `STAT_ROW` class from the
same file: a one-row swipe carousel on mobile, the 3-column grid from `md:`. Used on home, suppliers,
clients, sales history, cash closing, service orders and the supplier cutoff. Colors by position:
the brand's **primary** colors yellow → red → blue on every first row; the **secondary** green /
purple / orange only for the sales-history money row (Efectivo / Banco / Apartados). Hints
are short plain sentences (no em dashes).

## Commands

```bash
npm run dev            # Next.js dev server (localhost:3000)
npm run build          # production build
npm run lint           # eslint (flat config)
npx tsc --noEmit       # typecheck — there is NO npm script for this
```

Never run `npm run build` while `npm run dev` is running (it corrupts the dev cache, see the
Turbopack gotcha below). `next build` typechecks every file, so a type error anywhere — even in an
unused file — fails the deploy: keep `npx tsc --noEmit` at zero. `npm run lint` currently has one
error in the generated `components/ui/sidebar.tsx` (`Math.random()` in render); leave it.

### Database (Prisma 7 — no npm scripts wrap these)

```bash
npx prisma generate                    # REQUIRED after clone and after any schema.prisma edit
npx prisma migrate dev --name <name>   # create + apply a migration
npx prisma migrate deploy              # apply pending migrations
npx prisma studio
```

After `migrate deploy` + `generate`, **restart `npm run dev`**: the running server keeps the old
client in memory and rejects queries that use the new fields (500s) until restarted; touching
`lib/db/client.ts` does not reload it.

Output goes to `generated/prisma/`, which is **gitignored**. `npm install` regenerates it
(`postinstall: prisma generate`), so a fresh clone or a deploy compiles; after editing
`schema.prisma` you still run `npx prisma generate` yourself.

Import the client from `@/generated/prisma/client`, **not** `@prisma/client`.

**Seed:** `prisma/seed/cuatas.sql` loads the store itself (Cuatas, supplier **id 1**, cutoff day 15,
letters CU) with its products and services; idempotent, run it in Supabase's SQL Editor after
emptying the DB. Its photos/logo already live in Cloudinary under the current ids (`products/{code}`,
`suppliers/1`), so the codes and the supplier id are fixed in the file. To empty the DB, `TRUNCATE`
every table except `_prisma_migrations` with `RESTART IDENTITY CASCADE` rather than `prisma migrate
reset`, which can recreate the `public` schema and re-grant Supabase's `anon`/`authenticated` roles
access (today they have none). After emptying it, the first account to log in becomes ADMIN.

### Testing

There is no test framework, no test files, and no test script. Do not invent one unless asked.
Verification is `npm run lint` + `npx tsc --noEmit` + manually exercising the dev server.

## Environment

Config lives in a gitignored `.env` (there is no `.env.example`):

`DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_URL`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`,
`INSTAGRAM_ACCESS_TOKEN` (landing's Instagram row; use the same value locally and in hosting)

Two database URLs, used by different consumers — do not conflate them:
- `DATABASE_URL` — runtime Prisma client (`lib/db/client.ts`, via the `pg` driver adapter)
- `DIRECT_URL` — Prisma CLI / migrations only (`prisma.config.ts`)

## Stack

Next.js 16 App Router · React 19 · TypeScript strict · Tailwind v4 · shadcn/ui (new-york, stone)
· Prisma 7 + driver adapter over Postgres (Supabase) · Supabase Auth · Cloudinary · npm.

Tailwind v4 has **no config file** — theme tokens are declared in CSS in `app/globals.css`
(`@import 'tailwindcss'`, `@custom-variant dark`, oklch vars, plus 7 brand tokens: `--my-blue`,
`--my-yellow`, `--my-red`, `--my-green`, `--my-orange`, `--my-purple`, `--my-pink`). Do not create a
`tailwind.config.*`.

Each brand color has three shades — base, `-light`, `-dark` — chosen to share OKLCH chroma
(~0.17–0.20) so they read as one family. **Status tags use `bg-{color}-light` + `text-{color}-dark`**
(e.g. `bg-my-green-light text-my-green-dark` for "Disponible"); small unlabeled dots (status badges
on thumbnails) use the **base** tone alone, since at that size the light/dark pair doesn't read.
Don't reach for raw Tailwind colors (`bg-green-500`, `text-rose-600`, …) in this app — use these
tokens.

Path alias: `@/*` → repo root.

## Architecture

### Auth

Supabase Auth (`@supabase/ssr`), cookie-based. No NextAuth, no custom JWT.

**`proxy.ts` is the single gate** (Next 16 renamed `middleware.ts` → `proxy.ts`). **On Netlify it
runs as an Edge Function, where `pg` and the Prisma client can't load** — the first deploy failed
with `Failed to load external module pg-…`. So it must never import anything that reaches the DB,
not even indirectly (`lib/db/*`, `lib/auth/roles.ts`, which imports the generated client). It checks
the session with `@supabase/ssr` and asks `GET /api/auth/role` (a normal Node function, forwarding
the request's cookies) whether the user is ADMIN. Its matcher is `["/admin/:path*", "/api/:path*"]`,
it validates the session with `getUser()` (not `getSession()`, which doesn't revalidate the token),
then checks the role, and it branches by route type:

- `/api/*` unauthenticated → `401 { error: "No autenticado" }` as JSON. Never a redirect — a 302
  to HTML breaks `fetch` callers.
- `/admin/*` unauthenticated → redirect to `/admin/login`.
- Authenticated but not `ADMIN` → `/api/*` gets `403 { error: "Tu cuenta no tiene acceso al panel" }`,
  `/admin/*` redirects to `/admin/sin-acceso` (logo, message, "Cerrar sesión").

Because the gate is central, **individual route handlers do not repeat the check**. Do not add a
`getUser()` or role check to a new route just to authenticate it; the proxy already covers it. Call
`requireUser()` only when you need the user *object* (see below).

Public exceptions, all in `isPublicPath()` in `proxy.ts`:

| Path | Why |
|---|---|
| `/admin/login` | avoids a redirect loop |
| `/api/auth` | the login primitive — gating it would deadlock. GET (probe) and DELETE (logout) also pass; the handlers self-check, and 401-ing logout would strand stale cookies. |
| `GET /api/instagram`, `GET /api/instagram/video/{id}/{n}` | landing's Instagram row; never returns the token. The video route is the fallback when an ad blocker stops `fbcdn.net`; it only serves videos of the saved posts, in 2 MB pieces. |
| `GET /api/products` (exact path) | public catalogue. `POST /api/products` and all of `/api/products/[id]` stay protected. |

Session required but **no role check** (`NO_ROLE_PATHS` in `proxy.ts`): `/api/sync-user` (creates the
`User` row at login, before there's a role to read), `/admin/sin-acceso` and `/api/auth/role`
(both would loop). If the role lookup fails, `/api/*` gets `503` and pages go to "Sin acceso".

`GET /api/products` serves three shapes, and since the proxy lets it through it **checks the role
itself**: an `ADMIN` gets the full admin payload; anyone else (anonymous or `USER`) gets a trimmed
projection (`id`, `title`, `price`, `picture`, `type`, `supplier` = the supplier's `businessName`,
never its `name`, which holds the owners' personal names) of available stock (only `showOnLanding = true`, unchecked via "Mostrar en la página de la tienda" in the product modal); `?include=all` is 401
anonymous / 403 for a `USER`. `?view=public` forces the trimmed projection even for an ADMIN — the
public landing (`app/page.tsx`) uses it. Keep internal fields (`supplierId`, `soldCount`, `code`,
`quantity`, `reservedCount`) out of the public branch. It sends `Cache-Control: private, no-store`
because the same URL answers differently per caller.

**Public landing** (`app/page.tsx` + `app/_components/landing/`): the store's showcase at `/`
(outside the proxy matcher, no session). Poppins only there; copy, prices and documents in
`content.ts`; hours/WhatsApp/social in `lib/store-info.ts` (`STORE_HOURS` drives the
open/closed pill, computed in store time after mount). Images are compressed WebP copies in
`public/landing/` — local images aren't resized by the Cloudinary loader, so never point it at
multi-MB originals.

**Instagram row** (`instagram-feed.tsx` → `GET /api/instagram` → `lib/instagram.ts`): official Instagram
API with **Unified Login** (`graph.facebook.com`; Meta no longer offers Instagram Login to new apps),
latest 12 posts cached in the single-row `InstagramFeed` table and re-read at most hourly. The token is
`INSTAGRAM_ACCESS_TOKEN` and is **not** renewed by the app. With no posts the section is hidden.
A post opens in `instagram-post-dialog.tsx` (all carousel slides, video, caption); bump `SHAPE` in
`lib/instagram.ts` when `InstagramPost` changes so the saved copy is re-read.

**There is no account signup.** `PUT /api/auth` was removed (public and unthrottled), and Supabase's
own sign-up is **turned off** in the dashboard (Authentication → Sign In / Providers → "Allow new
users to sign up"): the anon key is public, so with it on anyone could register through Supabase
directly. New users are created from the Supabase dashboard (Authentication → Users → Add user);
they log in with **email** + password ("Correo" in the form). `POST /api/auth` always answers
"Correo o contraseña incorrectos" on failure (Supabase's raw message revealed which emails exist),
429 → "Demasiados intentos…".

`lib/auth/require-user.ts` is the shared helper for handlers that need identity:

```ts
const { user, response } = await requireUser();
if (response) return response;   // 401 already built
```

It also exports `isUnsyncedUserError(err)` (Prisma `P2003`) and `unsyncedUserResponse()` — the
`409 "Tu usuario aún no está sincronizado"` contract. Used by `api/me`, `api/sync-user`,
`clients/[id]/payments`, and `clients/[id]/layaway/liquidate`. Those last two derive
`receivedBy` / `userId` from the session and never from the body — preserve that.

**Roles.** `User.role` is the Postgres enum `UserRole` (`ADMIN` | `USER`, default `USER`; migration
`user_role_enum`), so Supabase's Table Editor shows a dropdown and the DB rejects anything else
(`lib/auth/roles.ts`: `ROLE_ADMIN`, `ROLE_USER`, `isAdminRole()`). Today the
**whole panel** (`/admin/*` and its API) is admin-only; a `USER` can log in but only sees
"Sin acceso" — there are no non-admin pages yet (planned for later). The proxy reads the role from
the DB on every request, so a change applies on the next page load without logging out.
- `sync-user` makes the **first account ever** (empty `User` table, e.g. after a DB reset) `ADMIN`;
  every later account starts as `USER`.
- Promote/demote someone by picking `ADMIN`/`USER` in their `role` cell in Supabase's Table Editor
  (`User` table).
  The row only exists after their first login.
- The only object-level check is a layaway item's `Layaway.clientId` matching the route's client →
  `403`. There are no per-action roles (every ADMIN can do everything).

**Identity bridge:** the Prisma `User.id` is a `@db.Uuid` that *is* the Supabase auth user id.
`app/api/sync-user/route.ts` upserts the Supabase user into the `User` table after login; on
update it syncs `email` only and deliberately never touches `name` (owned by
`PATCH /api/me` once the row exists) or `role` (owned by whoever edits it in Supabase).

Server-side session access: `supabaseServerClient()` in `lib/supabase/server.ts`. There is no
service layer; route handlers call Prisma directly.

### API route conventions

Hand-written REST in `app/api/`, copy-pasted rather than factored into shared helpers. Match the
surrounding style. Reference: `app/api/suppliers/[id]/route.ts`.

- Dynamic params are a Promise in Next 16: `type Ctx = { params: Promise<{ id: string }> }`, then
  `const { id } = await params`. This type is redeclared in every dynamic route.
- A local `parseId` helper is duplicated in ~9 files; returns `null` for non-positive-integer ids
  → `400 { error: "ID inválido" }`.
- **Validation is manual**: `try { await req.json() } catch { 400 "JSON inválido" }`, then
  `body as { field?: unknown }` and per-field `typeof` narrowing. `zod` is a dependency with
  **zero imports** — do not introduce it ad hoc into one route.
- **PATCH semantics:** build a typed `Prisma.XUpdateInput`; `undefined` = leave untouched,
  `null`/`""` = clear to `null`. Strings are always `.trim()`ed. An empty resulting `data` object
  returns `400 "No hay cambios para aplicar"`.
- **Responses** are always `NextResponse.json(...)`. Errors are `{ error: string }` in **Spanish**,
  sometimes with context keys (`productCount`, `reservedCount`, `details`). Success returns the bare
  Prisma entity, an array, `{ success: true }`, or an object for multi-entity mutations
  (`{ payment, client }`, `{ sale, client, layaway }`).
- **Status codes:** `400` invalid input · `401` `"No autenticado"` · `403` cross-client ownership ·
  `404` missing (also from Prisma `P2025`) · `409` **business-rule conflict** (the most distinctive
  one: supplier still has active products, client has non-zero balance, product has active
  reservations, insufficient balance) · `201` creates · `500` after
  `console.error("<VERB> <entidad> falló", err)`.
- **Prisma error mapping** is inline per handler: `P2025` → 404, `P2002` → unique-code collision
  retry, `P2003` → 409 "usuario aún no está sincronizado".
- **Money** is validated with a duplicated `const MONEY_PATTERN = /^\d+(\.\d{1,2})?$/`, capped at
  `100_000_000`, and stored via `Number(x).toFixed(2)` into `Decimal(10,2)`.
- **Multi-step mutations** use `prisma.$transaction(async (tx) => ...)` and return a *discriminated
  result object* — `{ error: "..." as const, status: 4xx }` — instead of throwing; the outer handler
  translates that into the response. See `app/api/clients/[id]/layaway/liquidate/route.ts`.
- **`_count` is flattened before returning** — e.g. `_count.LayawayItem` (filtered to
  `Layaway.status = "Activo"`) becomes a flat `reservedCount`, so the UI never sees `_count`.
- Comments in route files are Spanish and unusually explanatory about *why* a rule exists. Preserve
  that when editing.

### Domain model and its invariants (`prisma/schema.prisma`)

```
Supplier 1──n Product                    (consignment; cutoffDay 1–31 = monthly settlement day)
Client   1──n Layaway 1──n LayawayItem n──1 Product
Client   1──n Payment n──1 User          (receivedBy = cashier)
Client   1──n Sale    1──n SaleItem  n──1 Product
Product  1──n StockMovement n──1 User    (createdBy; Alta/Retiro, not a sale)
```

Enum values are **Spanish**: `LayawayStatus (Activo | Liquidado | Cancelado)`,
`PaymentMethod (Efectivo | Tarjeta | Transferencia)`. `ProductType` is English (`PRODUCT | SERVICE`).

Rules enforced in route handlers, **not** in the schema — preserve them:

- **Reservations are derived from row counts** (`LayawayItem` with `status = "Activo"` whose
  `Layaway.status = "Activo"`), never from `Product.status`. Availability = `quantity - reservedCount`.
  **`LayawayItem` rows are never deleted** (since migration `layaway_item_history`): liquidating sets
  `status = "Liquidado"` + `resolvedAt` + `saleId`, removing an apartado sets `status = "Cancelado"`.
  They're the "+ apartado" lines of the client's history. **Every reservation count or listing must
  filter `status: "Activo"`** — forgetting it counts sold/cancelled items and breaks availability.
  A `Sale` with no linked `LayawayItem` predates this change (its items were deleted); the movements
  endpoint flags it `legacy: true`.
- `Product.status` is a plain `String` (`"Disponible" | "Vendido" | "Retirado"`), never settable via
  API: `POST` forces `"Disponible"`, `PATCH` rejects a `status` key outright, `DELETE` is a **soft
  delete** to `"Retirado"`, and `POST /api/products/[id]/restore` is the only way back. Retired
  products are excluded from listings and don't block supplier deletion.
  A `Disponible` product with 0 pieces is **shown as "Retirado"** (derived, not stored:
  `isWithdrawn` in `lib/products/status.ts`): the owner took her goods back via "Retirar
  mercancía" (a sale to 0 sets `Vendido` instead). Gray tag/dot, its own Inventario filter, and in
  the stock PDF it's grayed with "(retirado)" like a deleted product. An Alta on a `Vendido` or
  withdrawn product makes it `Disponible` again (`POST /api/products/[id]/stock`).
- `price`, `quantity`, and `supplierId` are **frozen while reservations exist** via `PATCH`
  (`RESERVED_BLOCKED_FIELDS` in `app/api/products/[id]/route.ts` → 409). `quantity` has a second,
  looser path: `POST /api/products/[id]/stock` (see below) *does* allow increasing it with active
  reservations — growing stock never invalidates a reservation — but still blocks bringing it below
  the reserved count.
- Every non-sale stock change (receiving inventory, writing off damaged/returned stock) goes through
  `StockMovement` + `POST /api/products/[id]/stock`, never a direct `PATCH` of `quantity`. See
  "Inventory movements" below.
- **Services carry no inventory** — `quantity` is null in the DB and `normalizeProduct` returns `0`,
  so consumers must branch on `type === "SERVICE"` rather than trusting `quantity`.
- `LayawayItem.price` and `SaleItem.finalPrice` are **price snapshots** taken at reservation time,
  not the product's current price.
- `Client.currentBalance` is prepaid credit: incremented by `Payment` ("abono"), decremented on
  liquidation and by a **refund** — a `Payment` with `kind = "Devolucion"` (positive amount, the
  sign comes from `kind`; migration `payment_kind`). `POST /api/clients/[id]/refund` only allows
  refunding the surplus (balance − active apartados). **Every `Payment` sum must branch on `kind`**:
  the cash closing subtracts refunds (cash → caja de apartados, otherwise banco), and receipt
  counts/lists only consider `kind: "Abono"` (refunds never carry a comprobante). Deleting a client requires **no history at all** (no `Payment`, `Layaway` or `Sale`
  rows) — its sales feed suppliers' monthly cutoffs, so clients with history are never deleted (409).
- `POST /api/clients/[id]/layaway/liquidate` accepts an optional `payShortfall: { method }` (used by
  "Liquidar Cuenta"): if the balance doesn't cover the items, it creates a `Payment` for exactly the
  shortfall — computed server-side, never taken from the body — inside the same transaction before
  liquidating. Stock is decremented **per product by unit count**, since several items can share a
  product.
- Product `code` is unique: **supplier letters + 8 random chars** (`CU-PAV6ANCG`), the same letters as
  the supplier's service-order folios (`servicePrefixFor`). Creation retries on `P2002` with a new
  code. Codes never change afterwards (they may be printed on labels), even if the supplier's letters
  change or the product moves supplier. Until 2026-10-08 all codes were `CT-…`; they were rewritten
  once (keeping the random part).

All money is `Decimal @db.Decimal(10, 2)` and serializes to a **string** over JSON — always
`Number(...)` it at the boundary (the normalize helpers already do).

**Glossary:** apartado = layaway · abono = deposit into client credit · liquidar = settle a layaway
against that credit · proveedor = supplier · saldo = balance · corte = billing cutoff.

### Inventory movements (`StockMovement`)

A bitácora for stock changes that are **not** sales: receiving new inventory ("Alta") and writing
stock off — damage, return-to-supplier, shrinkage ("Retiro"). `Product.quantity` only ever holds
the current balance, so without this table the history is unrecoverable.

`POST /api/products/[id]/stock` — `{ type: "Alta" | "Retiro", quantity: number, reason?: string,
pickedUpBy?: string }` — is a dedicated endpoint, not a `PATCH` of `quantity`, for three reasons
(spelled out in the file): it's a **delta** so two concurrent altas add instead of clobbering each
other; adjusting the balance and writing the bitácora row have to be **atomic**; and it needs its
own rule for reservations (see above) instead of the blanket `PATCH` freeze. `pickedUpBy` (who
physically picked up the withdrawn goods, e.g. a courier) only makes sense for `Retiro` — the API
silently drops it if sent on an `Alta` rather than rejecting the request.

`GET /api/products/[id]/stock` returns one product's movements, newest first, `User` included.

**Per-supplier history** (`supplier-movements.tsx`, below Corte Mensual + Productos in
`suppliers/[id]`): `GET /api/suppliers/[id]/movements` merges `StockMovement` altas/retiros with
`SaleItem` sales of all the supplier's products, newest first; filters are client-side. It does
**not** filter by `Product.status` — retired products must stay in the record. Creating a product
writes no `StockMovement` for its initial pieces, so each product gets a reconstructed
"Alta inicial" row at `createdAt` (current quantity + sold + retirados − altas). Its "Registró" is
`Product.createdBy` (set from the session in `POST /api/products`; null for products created before
2026-10-26). Altas (initial and later) carry `value` = current price × pieces, shown **gray** in the
Monto column because it's not money collected (consignment); `amount` stays sales-only.

UI: `stock-movement-modal.tsx`, one component for both directions, opened from "Agregar unidades" /
"Retirar mercancía" in `product-details-modal.tsx`. Those buttons — and the quantity field itself —
only show once you're editing, only for `type !== "SERVICE"`, and quantity is **never** directly
editable; it only moves through this endpoint. Don't add a quantity `<Input>` back into that modal.

**Permanent delete** (`/api/products/[id]/permanent`, GET = eligibility, DELETE = delete + drop
the Cloudinary photo): only for products with **no history at all** (no `SaleItem`, `LayawayItem`
of any status, or `StockMovement`) — i.e. created by mistake. It lives inside the same "Eliminar
producto" dialog, below the soft delete, and requires typing the product name.

Naming trap: the modal's destructive button reads **"Eliminar producto"**, not "Retirar" — it does
a full soft-delete (`status → "Retirado"`, see above), a different action from "Retirar mercancía"
(`StockMovementType.Retiro`, just decrements quantity). Two different Spanish verbs for two
unrelated actions was confusing; keep them distinct in any new copy.

### The mock-data legacy shape and the normalize boundary

`lib/data.ts` holds the app's shared UI type vocabulary *and* leftover mock seed arrays
(`initialProducts`, `initialClients`, `initialSuppliers`, `initialSales`, `initialTransactions`),
still imported as context defaults. Components are written against these legacy shapes, which
differ from the DB: string ids vs numeric, `photoUrl` vs the DB column `picture`, `barcode` vs
`code`, `phone` vs `cellphone`, `balance` vs `currentBalance`, numeric price vs `Decimal`-string.

`lib/products/normalize.ts` and `lib/clients/normalize.ts` are the seam that bridges them.
**Call these on API responses instead of teaching components DB column names.** This is a migration
in progress; `lib/data.ts` also contains stale fields that no longer match its own types.

### Client-heavy rendering

`app/layout.tsx` is marked `"use client"`, so effectively the whole tree renders client-side despite
`components.json` declaring `rsc: true`. There are **no server actions** and no `error.tsx`. One
`dashboard/loading.tsx` (generic: title, 3 stat cards, a list card) covers page-to-page navigation:
without it, in prod the old page froze 1–2 s while the next page's JS downloaded, because each page's
own skeleton only shows once its code has loaded. `app/not-found.tsx` is the one 404 for the whole app; it renders in the root layout
(no sidebar), so it carries its own logo and a link back to `/admin/dashboard`.

`app/(admin)/admin/dashboard/layout.tsx` is the de-facto app root: it owns the global store
(clients, products, suppliers, sales, transactions, `searchTerm`, `reloadSuppliers`), fetches
`/api/clients`, `/api/products?include=all` and `/api/suppliers` in `useEffect`s, and renders the
sidebar shell.

Data fetching is plain `fetch("/api/...")` in `useEffect` + `useState`. Mutations are followed by
manual `reload*()` calls or local `setState` patching, so cache coherence is hand-managed.
`@tanstack/react-query` is still in `package.json` but has **zero usages** and no provider is
mounted. Don't assume it's wired up.

### Two different `DashboardContext` exports — a real trap

- `app/layout.tsx` exports a `DashboardContext` seeded from mock data (products, transactions only).
- `app/(admin)/admin/dashboard/layout.tsx` exports a *different, larger* one — this is the live
  context, imported by relative path (`../layout`, `../../layout`).

Check which one a file already imports before adding a consumer.

### Sales (POS + liquidations)

`POST /api/sales` persists a POS checkout (migration `sale_folio_and_pos`): it re-reads prices from
the DB (never trusts the client's), checks free units (`quantity − active reservations`), applies
per-item discounts, and creates `Sale` + `SaleItem` + stock decrement in one transaction (a guarded
`updateMany ... quantity >= n` rolls the sale back if stock changed mid-sale). Services carry no
stock. The cart/discount UI still lives in `DashboardContext`, but checkout writes to the DB.

- **Folio** `DDMMYY-NNN` (`lib/sales/folio.ts`): date in `America/Tijuana` (store is in Baja California, Pacific time) + per-day sequence,
  **shared by POS sales and layaway liquidations**. Unique index on `Sale.folio`; callers retry the
  whole transaction on a folio `P2002` (`isFolioCollision`, `FOLIO_RETRIES`).
- **Totals:** `SaleItem.finalPrice` is the unit price snapshot; line = `finalPrice × quantity −
  SaleItem.discount`; `Sale.total` = Σ lines − `Sale.discount`.
- **Ticket-level discount (`Sale.discount`) is only allowed when every item belongs to one supplier**
  — the store doesn't split discounts across consignment suppliers. Enforced in the cart UI (button
  disabled + tooltip) and in `POST /api/sales` (400). So the whole ticket discount is charged to that
  one supplier, which is how `GET /api/suppliers/sales` attributes it.
- `Sale.paymentMethod` is null for liquidations (paid from the client's credit).
- The POS product grid opens on **"Todo el colectivo"**, products and services, sorted by
  **"Vendidos hace poco"** (`lastSoldAt`, the date of each product's latest `SaleItem`, added only
  to the admin branch of `GET /api/products`; the POS bumps it locally after a sale). "Más
  vendidos" (`Product.soldCount`, all time) is still an option. Its filter `Select`s use
  `position="popper"` so the list opens below the button. The payment modal has a change
  calculator for cash ("Paga con" → cambio); it's display-only, nothing is stored.
- Below `lg:` the POS cart is a **bottom sheet**: the same `Cart` with a `sheet` prop, collapsed to
  the header (count + total + chevron) and the Cobrar button, expanding to 85% of the height. At
  `lg:` and up it's the usual right-hand 30% column. Both render from `renderCart()` in
  `pos/page.tsx`; the sheet collapses after a completed sale.
- `GET /api/sales?from&to` lists a period's sales (POS + liquidations) for the "Historial de Ventas"
  page (`dashboard/sales/`); method/origin/search filters are client-side so the highlight cards
  always summarize the whole period.
- **Cancelling a sale** (`POST /api/sales/[id]/cancel`, `{ items: [{ saleItemId, quantity }] }`,
  migration `sale_cancellation`): only POS sales (not liquidations or service-order sales) of the
  current or previous store month (`lib/sales/cancel.ts`, shared by UI and server). Whole sale or
  some pieces. The sale is **rewritten to what was really sold** — `SaleItem.quantity`/`discount`
  lowered (row deleted at 0), line and ticket discounts prorated, `Sale.total` recomputed — so
  cutoffs, top products and cash closing need no filters; the pieces go back to stock (quantity +,
  soldCount −, `Vendido` → `Disponible`). What was removed and the refund go to `SaleCancellation`
  (+`Item`). With no pieces left the sale gets `cancelledAt` (total 0, no rows): **Historial de
  Ventas still lists it** with a red "Cancelada" tag, the refunded amount struck through, and its
  cancelled pieces in the detail modal (`SALE_ROW_SELECT` carries `cancelledAt` + `SaleCancellation`),
  but its cards and PDF skip it; every other query that *lists or counts* sales (corte, Inicio,
  receipts) must filter `cancelledAt: null`. A partly cancelled sale just shows its new total. A sale inside an already closed corte
  adjusts that corte like "Corregir" (cash → cashSales/expected/difference, else bankTotal). The
  refund is cash handed back; it never shows as a separate line. UI: "Cancelar venta" in the sale
  detail modal → pick pieces → a second confirmation (`cancel-sale-dialog.tsx`).
- **Selling from Inventario**: a checkbox column in `inventory/_components/products-table.tsx`
  (only what `canSell` allows, `lib/products/status.ts`) + a green sticky bar "N seleccionados ·
  $X · Vender", and a "Vender" button in the product detail (`showSell`). Both go to
  `/admin/dashboard/pos?vender=12,15,18`: the POS adds one piece of each once products load
  (read from `window.location`, then the param is cleared), pins them first in the grid with a
  green border and a dismissable notice (`focusIds` in `product-grid.tsx`) until the sale.
- **Apartar from the POS** (`POST /api/layaways`): "Apartar" next to "Cobrar" reserves the whole
  cart for an existing or new client, with an optional first abono, in one transaction (all or
  nothing). One `LayawayItem` per piece at list price; disabled if the cart has a service; warns
  that discounts/promotions don't carry over (`pos/_components/layaway-modal.tsx`).

### Service orders ("Pedidos de servicio")

Two ways to sell a service: **quick ones** (copies) go through the POS like any product; **by-order
ones** (installs, maintenance) use a *pedido de servicio* (`ServiceOrder` + `ServiceOrderItem`,
migration `service_orders`, page `dashboard/service-orders/`, routes `/api/service-orders/*`). A
pedido has the customer's name/phone and one supplier's services, each with its own description,
quantity and price for this job. It starts **"Por entregar"** (`PorEntregar`).

**Money** (migration `service_order_payments`): every anticipo/pago is a `ServiceOrderPayment`
(`kind` Abono; refunds `Devolucion`) and counts in the cash closing **the day it's received** —
cash into the **main drawer** (like a sale), card/transfer into banco with a comprobante
(`POST /api/service-order-payments/[id]/receipt`). The `Sale` (day folio, `SaleItem.description`
carries the job text) is created the moment the pedido becomes **fully paid** (`settleIfPaid` in
`lib/services/orders.ts`) — decided: the service counts for the supplier's cutoff when paid in
full, not when delivered. That sale is **excluded from cash closing and receipt counts**
(`ServiceOrder: { is: null }`), because its money already came in through the payments; every
sale/receipt query that sums cash must keep that filter. Routes: `POST /api/service-orders` (optional
`deposit`), `…/[id]/payments` (anticipo, ≤ what's left), `…/[id]/deliver` (charges what's left, if
anything, then `Entregado`), `…/[id]/cancel` (with an anticipo the UI asks every time: refund it →
`Devolucion` payment, or the store keeps it; a fully paid pedido can't be cancelled). `PATCH` edits
only while "Por entregar" and not fully paid, and never below what's been paid.

- **Folio per supplier letters**: `CO-001` (Compuservi), `CU-001` (Cuatas), `FM-001` (Full Moons).
  `lib/services/folio.ts`: default letters = initials of the first two words, else first two
  letters; overridable per supplier (`Supplier.servicePrefix`, "Letras del folio" in Editar
  proveedor). The sequence is per letters (unique `folio`, retry on `P2002`).
- `Product.byOrder` ("Se hace por pedido", checkbox in the service's detail modal, only while
  editing) is the **only** way a service shows in the new-pedido form: unmarked ones never list
  (no "none marked → show all" fallback), except one already on the order (from "Registrar" or an
  old pedido). Suppliers with no marked service don't appear in its supplier select.
- **New/edit is its own page**, `service-orders/new` (`?servicio={id}` from Inventario →
  Servicios → "Registrar", `?editar={id}` from the detail), form in `_components/order-form.tsx`
  with the unsaved-changes guard. Saving returns to the list with `?ver={id}`, which opens that
  order (Inicio → Pendientes links there too). Old `?nuevo=1` links redirect to it.
- **Per order**: `channel` (enum `OrderChannel`: WhatsApp / Facebook / Instagram / EnTienda),
  `promisedDate` (`@db.Date`, "Para cuándo"; past it and still pending = "Atrasado") and
  `readyAt` = **"Listo para recoger"**: a sub-state of `PorEntregar`, *not* an enum value, so
  pay/deliver/edit/cancel rules don't change (`POST …/[id]/ready { ready }`). UI stages come from
  `orderStage()` in `service-order-utils.ts` (En proceso / Listo / Entregado / Cancelado); "Pagado"
  tag = pending with a `Sale`. The detail has phone/WhatsApp links (`whatsappLink`, 10 digits →
  +52), the payments with who received them, Marcar listo → Avisar → Anticipo → Entregar y cobrar,
  and **Cancelar pedido confirmed inline** (no dialog on top of a dialog).
- **Per service line**: `price` is still the final unit price used for every total; `basePrice` +
  `ServiceOrderItemCharge` rows (signed amount **per piece**: "+$60 estampado", "−$20 mayoreo") are
  the breakdown; `parseOrderBody` computes `price = base + charges` server-side. `notes` for
  design details. The deposit defaults to half the total (La mitad / Pagó todo / Sin anticipo /
  Otro monto).
- **Material a pedir** (only suppliers with `Supplier.orderMaterials`, checkbox in Editar negocio,
  off by default; e.g. Cuatas Personalizados): a 1:1 `ServiceOrderItemMaterial` row per line —
  `kind` "Prenda" (garment, fabric, neck, sleeve, fit Unisex/Dama/Juvenil/Infantil, size, color)
  or "Otro" (free text + color). Lists and the one-line wording ("Camiseta algodón cuello redondo
  manga corta, negro, talla L juvenil"; sizes "M de dama", "4 años") live in
  `lib/services/materials.ts`. The server drops the material if the supplier doesn't have the flag.
  It never changes what's charged.
- **"Lista para pedir"** (`_components/supply-list-dialog.tsx`): builds, client-side from the loaded
  orders, the text of blank materials to order (by supplier, stage, "desde" date and service;
  "Juntar iguales" or "Por pedido"), copy only. **Nothing is saved.**
- Printing: `ServiceOrderTicket` (58 mm, `dashboard/_components/ticket.tsx`) and a letter PDF
  (`lib/pdf/service-order-report.tsx`); both carry promised date, channel and each line's
  `itemDetailLines` (material, charges, notes). Pendientes on the home page lists "Servicios por
  entregar", ready ones first, with Listo/Atrasado tags.
- A supplier with pedidos can't be deleted (409); a service used in a pedido can't be
  permanently deleted. UI copy uses store words ("Por entregar", "Entregar y cobrar", "Letras del
  folio"), never system terms.

### Gastos y compras (`dashboard/expenses/`, `/api/expenses/*`)

Migrations `expenses` + `expense_pack_size`. One `Expense` per invoice/ticket: `date` (`@db.Date`),
`vendor` ("Comprado a"; never "proveedor" in UI), optional `invoiceFolio`, `category`
(`ExpenseCategory`: Mercancia / Insumos / Mobiliario / Servicios / Otro), `source`
(`ExpenseSource`: **Caja** = cash from the day's drawer, Ahorros, Banco), `total` (what the invoice
says; per-line costs are optional), `receiptUrl` (`comprobantes/gastos/{id}`), `createdBy` from the
session. Lines (`ExpenseItem`): `quantity` × `packSize` pieces (a "12 de soda" = 1 × 12),
`unitCost` per piece or per pack, and **`productId` only for "Para vender" lines**, which add
stock in the same transaction (a `StockMovement` Alta with `expenseItemId`, like "Agregar
unidades"; `Vendido` → `Disponible`). A product can be created from a line (`AddProductModal`
with `fromPurchase`: `POST /api/products` allows quantity 0 then, so pieces aren't counted twice).
Shared validation: `lib/expenses-parse.ts`; labels/rules: `lib/expenses.ts`.

- **Cash closing:** only `source = Caja`, not cancelled, placed in the window by `createdAt`;
  `expectedCash = openingCash + cashSales − cashExpenses` (`CashClosing.cashExpenses`, default 0).
  "Caja" is only allowed for today's date (a back-dated cash expense would land in today's corte).
  Sale cancellation and expense edit/cancel re-adjust an already closed corte.
- **Never deleted, only cancelled** (`POST …/[id]/cancel`): takes back the pieces it added (409 if
  they were sold/reserved) and fixes a closed corte. **Edit** (`PATCH …/[id]`, page
  `expenses/new?editar={id}`): everything except inventory lines (shown locked; cancel and
  re-register to change those); a Caja expense keeps its source and date; non-Caja can't become Caja.
- UI: list page with period/category/source filters and PDF (`lib/pdf/expenses-report.tsx`);
  "Registrar gasto" is its own page (`expenses/new`) with category cards, "Para vender / Sólo
  gasto" per article, "i" help, "Registrar otro al terminar" and the unsaved-changes guard.

### Supplier promotions ("Promociones")

`SupplierPromotion` (migrations `supplier_promotions`, `promotion_products`): a discount on one
supplier's products — **all of them** (`allProducts`) or **only the chosen ones**
(`SupplierPromotionProduct`) — for a date range (`startsOn`/`endsOn`, `@db.Date`, store days, both
inclusive), `Porcentaje` (1–99) or `CantidadFija` (**pesos off per piece**). Never deleted, only
cancelled (`cancelledAt`). **"One at a time" is per product**: `POST /api/suppliers/[id]/promotions`
rejects (409) a promotion whose dates overlap another non-cancelled one of the supplier if either
is "all products" or they share a product; a supplier can run several at once on different
products. Only that supplier's products can be chosen. Which promotion applies to a product:
`promoAppliesTo` in `lib/promotions.ts`. Card "Promociones" in `suppliers/[id]`
(`supplier-promotions.tsx`).

- The POS applies it automatically: `GET /api/promotions/active` (today's) feeds the product cards
  (struck-through price + "Promo") and the cart; **`POST /api/sales` re-reads active promotions
  itself** and writes the discount into `SaleItem.discount` + `SaleItem.promotionId`, so the
  supplier cutoff already reflects it. A **manual line discount replaces** the promotion (one
  discount per line). The ticket labels the line "Promoción".
- **Not applied** to layaways (they keep the price at reservation) nor to service orders.
- Shared math/labels in `lib/promotions.ts` (`promoUnitDiscount`, `promoLabel`) — used by both
  the POS screen and the server so what's shown is what's charged.

### Supplier monthly cutoff

Suppliers rent shelf space; the store takes **no commission**, so a supplier's "ganancia" for a
period is simply the total sold of their products. `GET /api/suppliers/[id]/cutoff?from&to`
(read-only, inclusive store dates; defaults to the current period) powers the "Corte Mensual" card
in `suppliers/[id]`. Period rules live in `lib/suppliers/cutoff.ts` (pure, tested by hand):

- `cutoffDay` defaults to the store day the supplier was created (set on `POST /api/suppliers`;
  `effectiveCutoffDay` falls back to `createdAt` if it's ever null).
- A period runs from the cutoff day to the day before the next one (day 16 → 16 sep – 15 oct).
- If a month lacks the day (29/30/31), that month's cutoff moves to the **1st of the next month**.

### Home dashboard (`dashboard/page.tsx`)

The "Inicio" page reads everything from one read-only endpoint, `GET /api/dashboard` (store days via
`lib/store-time.ts`): today vs. yesterday sales, active layaways, free stock, a 30-day series split
by where the money went (efectivo / banco / apartados), "Ventas de Cuatas" (each supplier whose name
starts with "Cuatas" — the store's own businesses — with its total, Hoy/7/30 días; a new "Cuatas …"
supplier shows up on its own), a recent-activity timeline
(sales, abonos, apartados, altas/retiros) and **pendientes** — today's cash closing (open, or
closed with late cobros), card/transfer receipts without image, supplier cutoffs that just ended
("listo", last 3 days) or end within 7 days (each downloads its PDF right there), clients whose
balance already covers an apartado, and service orders to deliver. (No "por agotarse" list: many
products are one-of-a-kind, so it would always list them all.) Its cards live in
`dashboard/_components/home/`. Animations use `motion` (`motion/react`), already a dependency:
sliding tab pill (`layoutId`), Apple-style rings, disclosure rows, self-drawing check. Keep motion
subtle and colors on the `my-*` tokens.

### Printed tickets (58 mm thermal printer)

The store prints on an **EC Line EC-PM-58110** (58 mm thermal paper, ~48 mm printable, ESC/POS,
USB, Windows driver). `dashboard/_components/ticket.tsx` (`SaleTicket`, `PaymentTicket`,
`TicketPreview`) is both the on-screen preview and what gets printed: `lib/print-ticket.ts` copies
that DOM node (minus `[data-print-hide]` nodes, e.g. the supplier shown only in the sales-history
preview) into a hidden iframe with the page's styles and an `@page` of **58 mm × the ticket's
measured height** — `size: 58mm auto` is invalid CSS and Chrome silently falls back to Letter.
Tickets are deliberately black-on-white (paper), not app tokens. Printing is manual (button), never
automatic: "¡Venta completada!" in the POS, "Reimprimir ticket" in Historial de Ventas, and a
comprobante de abono (account status at print time) from each abono row in `clients/[id]`.
`POST /api/sales` returns the same `SALE_ROW_SELECT` shape as `GET /api/sales` so one component
serves both. To skip the print dialog on the register PC, launch Chrome with `--kiosk-printing`.

### PDF reports

Letter-size PDFs generated **in the browser** with `@react-pdf/renderer`, loaded via dynamic
`import()` only when the user clicks "Exportar" (keeps it out of page bundles). Every report wraps
its content in `ReportDocument` from `lib/pdf/report-layout.tsx` — shared header (logo
`public/LOGO_CUATAS.png`, a PNG rendered once from the SVG since react-pdf can't draw the SVG file;
store data from `lib/store-info.ts`) and footer ("Generado el … por {usuario}", page numbers) — plus
its `TableHeader`/`TableRow`/`SummaryBoxes`/`SignatureLines` pieces. Helvetica has accents and ñ but
**no U+2212 minus**: use "-" for negative amounts (`pdfMoney`). No CSV exports (decided).

Built: supplier cutoff (`supplier-cutoff-report.tsx`), supplier stock (`supplier-stock-report.tsx`,
"Existencias" on the Productos card, data from `GET /api/suppliers/[id]/stock-report` with the
period shown in Corte Mensual: stock always shows, sales only within the period, retired products
included and greyed out, no services, rows with neither stock nor sales omitted), cash closing (`cash-closing-report.tsx`,
from what's on screen, so it works on an open corte too), sales history (`sales-history-report.tsx`,
exactly the filtered table rows; summary recomputed from them so totals match) and client statement
(`client-statement-report.tsx`, "Exportar" on the Historial de Movimientos card). Each page loads its
`export*Pdf` with dynamic `import()`. `TableRow` takes `muted` for rows that don't move the account.

To preview a report outside the browser, bundle it with esbuild to ESM
(`--platform=node --format=esm --packages=external`) and `renderToFile` from Node — `tsx` can't load
`@react-pdf/*` (CJS export-map error).

### Store day, cash closing and receipts

- **"What day is it" for the store** goes through `lib/store-time.ts` (`America/Tijuana`):
  `storeDayRange("YYYY-MM-DD")` → UTC `[from, to)` (DST-safe), `storeDateString()`. The server may
  run in UTC, so never derive the store's day from `new Date()` server-side. Client titles use
  `hooks/use-today-label.ts`, which computes the date **after mount** to avoid hydration mismatches.
- **Corte de Caja** (`dashboard/cash-closing/`, `GET/PUT /api/cash-closing`,
  `GET /api/cash-closing/history?from&to` — "Cortes anteriores" sums a period's closed cortes:
  total cobrado, efectivo (cashSales, never the summed floats) and banco): one `CashClosing` row per store day (`date` is `@db.Date`,
  unique), but it covers a **time window**, not the calendar day: `[periodStart, periodEnd)` = from
  the previous closing's `periodEnd` (or start of today if none) to the moment it was closed. So a
  sale made after closing lands in the next corte automatically. Only **today** can be closed; any
  closed corte can be **corrected** (admin-only) — the window never moves, totals are re-snapshotted
  inside it. A past day with no corte has no data (its cobros went to the next one).
- **Layout** (`cash-closing/page.tsx` + `_components/`): "Cuadrar caja principal" sticky on the left
  (fondo + ventas en efectivo + pedidos en efectivo − gastos de caja = esperado → contado →
  diferencia, with "i" help), the "Caja de apartados" card below it, and "Detalle del corte" on the
  right with tabs (Por negocio · Abonos · Banco · Gastos). "Cortes anteriores" shows Diferencia.
- **Two cash boxes:** the main drawer expects opening float (default $200, editable) + POS cash sales.
  **Cash abonos go to a separate "caja de apartados"**, shown on its own line and not added to the
  main expected cash or counted. Layaway liquidations are excluded entirely (that money already came
  in as an abono).
- **Receipts (comprobantes)**: images only, for card/transfer `Sale`s and `Payment`s (`receiptUrl`).
  Uploaded from the cash closing — never at checkout — via `POST /api/sales/[id]/receipt` and
  `POST /api/payments/[id]/receipt` (multipart `file`), to Cloudinary
  `comprobantes/{ventas|abonos}/{folio|id}` (overwrite-in-place). A day can be closed with receipts
  still pending. The sales ticket shows "Ver comprobante adjunto".

### Images

Cloudinary, with **deterministic overwrite-in-place public ids** so re-uploading replaces the asset
instead of accumulating copies. The account is in **dynamic folder mode**: the public id (what's in
the URL) is independent of the folder and name shown in the Media Library, so ids are built from
things that never change and the visible folder/name follow renames without breaking stored URLs:

| Image | public id | Shown in Media Library as |
|---|---|---|
| Product photo (`lib/cloudinary/product.ts`) | `products/{code}` | `products/{Proveedor}/` + product title |
| Supplier logo (`lib/cloudinary/supplier.ts`) | `suppliers/{id}` | `suppliers/` + supplier name |
| Receipt (`lib/cloudinary/receipt.ts`) | `comprobantes/{ventas\|abonos\|pedidos}/{folio\|id}` | same folder + folio/id |

`{Proveedor}` is `businessName`, else `name`, cleaned by `cloudinaryLabel`. `PATCH` on a product
(title or supplier) calls `relabelProductImage`; `PATCH` on a supplier's name calls
`relabelSupplierImages` (renames its products folder + logo label). Both are best-effort: a
Cloudinary failure is logged and never fails the request. Deleting a supplier also deletes its logo.
Uploads arrive as `multipart/form-data` via `POST` to the entity route
(e.g. `POST /api/suppliers/[id]` with a `file` field), which writes `secure_url` to the DB. Product
creation uploads *before* insert and cleans up orphans on code collision.
`next.config.ts` allowlists `res.cloudinary.com` for `next/image`.

**Size (free plan, 25 credits/month):** every upload is shrunk twice. The browser runs
`compressImage(file, kind)` (`lib/images/compress.ts`, `browser-image-compression`; WebP, or JPEG where the canvas can't encode WebP, i.e. Safari/iPhone, which silently returns PNG and made the library shrink photos) before appending
it to the `FormData`; the server checks it with `imageFileError` (image type, ≤ 4 MB — under the
~4.5 MB serverless body limit) and uploads through `uploadImage` in `lib/cloudinary/upload.ts`, whose
incoming transformation stores only a resized WebP. Max side per kind lives in `lib/images/sizes.ts`
(product 1200, logo 800, receipt 2000), shared by both sides. **Display** never loads the stored
image as-is: `next/image` goes through the global custom loader `lib/images/cloudinary-loader.ts`
(`f_auto,q_auto,c_limit,w_{width}`, so Next/the host doesn't optimize), and a plain `<img>` with a
Cloudinary URL uses `cloudinaryUrl(src, width)` from the same file. A `fill` image needs `sizes`, or
the browser picks a screen-wide variant. New upload or image spots must follow both rules.

## Conventions

- **Visual reference pages** — when building or restyling any page, match
  `clients/[id]/page.tsx` and `suppliers/[id]/page.tsx` rather than inventing new styling:
  `Card`/`CardHeader` (icon + title, neutral `variant="secondary"` count `Badge`), ledger rows
  (Historial de Movimientos) as **plain text colored `text-my-{color}-dark` — no background box,
  no per-row badge** — with the total below a `border-t-2` in foreground color, empty states as a
  `bg-muted` circle around a
  `text-muted-foreground` icon, sober buttons (`cursor-pointer`, bare icons), and for a
  fixed-height scroll area `flex-1 min-h-0 overflow-y-auto` on the growing region with
  `shrink-0` on pinned headers/footers (`min-h-0` needed at every ancestor flex/grid level).
- **Spanish-first**: UI copy, API error messages, commit messages, and most comments are Spanish.
  Identifiers and Prisma model/field names are English (except the Spanish enum values). Write
  user-facing strings and API errors in Spanish; keep new identifiers English.
- **Never "proveedor" in visible text** (UI, toasts, API errors, PDFs): the owners found it
  confusing. The group is **"Colectivo"** ("Todo el colectivo" in filters), each supplier is a
  **"Negocio"** (`businessName`), and `Supplier.name` (the person) is **"Responsable"**. Code
  identifiers and routes (`supplier`, `/suppliers`) stay as they are.
- Prisma relation fields are PascalCase and singular (`Product`, `LayawayItem`), so they appear
  capitalized in JSON payloads.
- Route-local components live in `_components/` beside the page; modals dominate
  (`add-*-modal`, `edit-*-modal`, `*-details-modal`, `delete-*-dialog`). Files are kebab-case.
- shadcn/ui primitives in `components/ui/` are generated — prefer `npx shadcn@latest add <x>` over
  hand-writing them, and avoid editing them directly.
- `next.config.ts` sets `serverExternalPackages: ["@prisma/client"]`; keep Prisma out of client
  components.
- `lib/db/client.ts` instantiates `PrismaClient` at module scope with **no global singleton guard**,
  so dev HMR can leak connections. If you touch that file, consider the standard `globalThis` guard.
- `CardActionButton` (`suppliers/_components/card-action-button.tsx`) is the shared corner-action
  button for cards in `suppliers/[id]/page.tsx` (Corte Mensual, Productos, Detalles del Proveedor).
  Use it for any new card-corner action there instead of styling a `Button` ad hoc.
- Editing a supplier is a modal (`edit-supplier-modal.tsx`), not inline in the card anymore —
  `supplier-details-form.tsx` is read-only and only takes `supplier` + `onEdit`. Don't reintroduce
  an `isEditing` prop there.

- **Loading states are skeletons, not page spinners.** Render the real page frame (title, filters,
  buttons, card headers) right away and put gray placeholders only where data goes, shaped like
  the real thing so nothing jumps when it arrives. Shared pieces live in
  `dashboard/_components/skeletons/` (`TableRowsSkeleton` with per-column `cells`,
  `ListRowsSkeleton`, `CardSkeleton`, `PageHeaderSkeleton`); a component- or page-specific skeleton
  goes in its own `*-skeleton.tsx` beside the real component (`client-card-skeleton.tsx`,
  `product-card-skeleton.tsx`, `supplier-detail-skeleton.tsx`, `home/home-skeleton.tsx`, …).
  `StatCard` takes `loading` (gray bars, hint hidden). A full-page skeleton is only
  for detail pages whose header comes from the data (`clients/[id]`, `suppliers/[id]`). Spinners
  stay for button actions (`Loader2` + "Guardando…") and small loads inside modals. Login keeps
  "Entrando…" until the dashboard opens. Cloudinary photos/logos render with `FadeInImage`
  (`dashboard/_components/fade-in-image.tsx`), not bare `next/image`.
- **Every click that waits on the network shows a loader right away**, even if it usually takes a
  fraction of a second (the owners asked for it): a `Loader2` spinner **on the thing that was
  clicked** (button, row, card), with further clicks ignored until it finishes. Never open a modal or
  change the screen with no feedback in between. E.g. a sale row in Historial de Movimientos swaps
  its "Venta" tag for a spinner while `GET /api/sales/[id]` loads, then the ticket modal opens.
  **Never on the mouse cursor**: no `cursor-wait` / `cursor-progress` (the owners said no).
- **Tooltips are ours, never the native `title`** (gray, different per browser):
  `dashboard/_components/tip.tsx` (`<Tip content=…>`, `wrap` for disabled buttons, `delay` for
  truncated names). Field help is `InfoTip` (`_components/info-tip.tsx`, an "i" that opens on hover
  *and* tap, since Radix tooltips never open on touch).
- **Long forms on their own page** (Registrar gasto, Nuevo pedido) use
  `useUnsavedChangesGuard(dirty)` (`_components/unsaved-changes-guard.tsx`): beforeunload + a
  capture-phase click listener on `<a>` (the App Router can't block navigation), with
  `confirmLeave(href)` for the page's own buttons. It doesn't cover the browser's back button.
- **Destructive actions confirm**, inline when possible (red, "¿Quitar…?" Quitar / No), not a
  dialog over another dialog. Trash icons are neutral and turn red on hover.
- **Table pagination**: `TablePagination` takes `sizeOptions={PAGE_SIZE_OPTIONS}` (10/25/50/100) on
  tables; card grids don't.
- **Notifications are toasts, never `alert()`.** `toast.success / error / warning / info(message)`
  from `lib/toast.ts` — a tiny store outside React, so it can be called from any handler without
  hooks. `<Toaster />` (`components/smoothui/basic-toast`, SmoothUI's Basic Toast adapted to the
  `my-*` tokens and stacked) is mounted once in `app/layout.tsx`, above dialogs (`z-[100]`).
  Failures → `error`, validation → `warning`, completed actions → a short `success`. Inline form
  errors inside a modal (`setError`) stay inline.

### UI gotchas already paid for once

- **New theme token not showing up in dev:** after adding a token to `app/globals.css` (e.g.
  `--my-pink`), the dev server kept serving the old CSS — same chunk hash — even after a restart,
  because Next 16's Turbopack dev cache lives on disk in `.next/dev`. Fix: stop `npm run dev`,
  delete `.next`, start again. Also **don't run `npm run build` while the dev server is running**;
  that's what left it stale the first time. It also happens with existing tokens: brand classes
  (`bg-my-green-light`, `bg-my-pink-light`, …) suddenly missing from the served CSS chunk. Lighter
  fix that worked: append a comment to `app/globals.css`, wait a few seconds, revert it — Tailwind
  rescans without a server restart.

- **Page "cut off" after scrolling (fixed 2026-12-08):** an `absolute` descendant (the `sr-only` of the
  pagination "…") escaped the unpositioned scroll container, made the document taller than the
  screen and the whole page scrolled. `dashboard/layout.tsx` now has `SidebarInset h-svh
  overflow-hidden` and the scroll container is `<div class="relative flex-1 min-h-0 overflow-auto">`
  — keep it `relative`.
- **Mobile overflow:** the scroll container is `overflow-auto`, so anything wider than the screen makes the
  whole page scroll sideways instead of wrapping. Rows of header buttons/filters need `flex-wrap`;
  `table-fixed` tables with % widths need a `min-w-[…rem]` so they slide sideways inside their
  container instead of overlapping columns; full-height "app-like" layouts (`clients/[id]`, POS)
  only lock to the viewport at `lg:` and stack or grow naturally below it. Two subtler causes
  that also bit us: a responsive grid with no base column count (`grid lg:grid-cols-2`) gets an
  implicit `auto` column that grows to its longest text — always add `grid-cols-1`; and shadcn's
  `CardHeader` is itself a grid with an `auto` column, so wide content in it (filter rows) needs
  `<CardHeader className="grid-cols-1">`. Check at 375px by comparing `main.scrollWidth` with
  `clientWidth` (headless Chrome via DevTools protocol works on this machine).
- **Icon-button spacing:** `Button` (and anything built on `buttonVariants()`, including
  `AlertDialogAction`/`AlertDialogCancel`) already has `gap-2` between children. Pass icons bare —
  `<Trash2 />` — never `<Trash2 className="mr-2 h-4 w-4" />`; the manual margin stacks on top of the
  gap and visibly doubles the spacing next to every other icon button in the app.
- **Overriding an `<Input>`'s font size:** the shadcn `Input` base class is `text-base ... md:text-sm`.
  An override like `className="text-2xl"` does **not** win at ≥768px — `text-2xl` and `md:text-sm`
  aren't the same Tailwind-merge group (one has a `md:` modifier, one doesn't), so both survive and
  `md:text-sm` wins in the cascade. Always pair the override with its own `md:` variant, e.g.
  `"text-2xl md:text-2xl"`.
- **`ScrollArea` content getting cut off / not truncating:** Radix wraps `ScrollArea` children in an
  inner `<div style="display:table; min-width:100%">`, which sizes content to its natural width
  instead of the viewport's — rows overflow past the right edge and `truncate` never has a width to
  respect. Fix with `[&>[data-slot=scroll-area-viewport]>div]:block!` on the `ScrollArea`, and keep
  right padding (`pr-4`) on the *inner* content div (not the `ScrollArea` root) so the scrollbar
  doesn't sit on top of it. See `supplier-products-list.tsx`.

## Known leftovers (do not copy)

The broken/dead files (`hooks/use-auth.ts`, `providers.tsx`, `context/`, `modules/`,
`types/global.d.ts`, unused modals) were deleted on 2026-10-10. Still left:

- `app/layout.tsx` exports a mock-seeded `DashboardContext` and `lib/data.ts` still has mock arrays
  (`initialClients`, `initialProducts`, `initialTransactions`) used as context defaults; the live
  context is the dashboard one (see "Two different `DashboardContext` exports").
- Dependencies with zero imports: `zod`, `@tanstack/react-query`, `next-cloudinary`,
  `@supabase/auth-helpers-nextjs`, `lucide` (only `lucide-react` is used), `radix-ui`,
  `@base-ui/react`.

## Highest-signal files to read first

- `prisma/schema.prisma` — the domain
- `app/api/clients/[id]/layaway/liquidate/route.ts` — the core business transaction, fully commented
- `app/api/products/[id]/route.ts` — reservation and soft-delete invariants
- `app/(admin)/admin/dashboard/layout.tsx` — the client-side app shell and global store
- `proxy.ts` + `lib/auth/roles.ts` + `lib/supabase/server.ts` — the entire auth surface

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
