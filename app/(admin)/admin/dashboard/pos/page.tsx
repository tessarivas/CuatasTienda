// app/(admin)/admin/dashboard/pos/page.tsx
"use client";

import * as React from "react";
import { DashboardContext } from "../layout";
import { type CartItem, type PaymentMethod, type Discount, type Product } from "@/lib/data";
import { ProductGrid } from "./_components/product-grid";
import { Cart } from "./_components/cart";
import { SaleCompleteModal } from "./_components/sale-complete-modal";
import { LayawayModal, type LayawayResult } from "./_components/layaway-modal";
import { normalizeClient } from "@/lib/clients/normalize";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { type ActivePromotion, promoAppliesTo, promoUnitDiscount } from "@/lib/promotions";
import { type ApiSaleRow } from "../sales/sales-utils";

// Respuesta de POST /api/sales: la venta con la misma forma que el
// Historial de Ventas (Decimal llega como string), para armar el ticket.
type ApiSale = ApiSaleRow;

export default function POSPage() {
  const { products, setProducts, isLoadingProducts, clients, setClients } =
    React.useContext(DashboardContext);

  const [cart, setCart] = React.useState<CartItem[]>([]);
  const [totalDiscount, setTotalDiscount] = React.useState<Discount | undefined>();
  const [showCompleteModal, setShowCompleteModal] = React.useState(false);
  // Última venta cobrada, para el ticket de "¡Venta completada!".
  const [lastSale, setLastSale] = React.useState<ApiSale | null>(null);
  // Promociones vigentes hoy (una por proveedor). Sólo para mostrar y
  // calcular en pantalla: al cobrar, POST /api/sales las vuelve a leer.
  const [promotions, setPromotions] = React.useState<ActivePromotion[]>([]);
  React.useEffect(() => {
    fetch("/api/promotions/active")
      .then((res) => (res.ok ? res.json() : []))
      .then(setPromotions)
      .catch(() => setPromotions([]));
  }, []);
  const promoFor = React.useCallback(
    (product: Product) =>
      promotions.find((p) =>
        promoAppliesTo(p, { id: Number(product.id), supplierId: Number(product.supplierId) || null })
      ) ?? null,
    [promotions]
  );

  // Hoja del carrito en celular: plegada (sólo total y Cobrar) o desplegada.
  const [isCartExpanded, setIsCartExpanded] = React.useState(false);

  // Unidades libres para vender (descontando las reservadas en apartados).
  // Los servicios no manejan stock: se consideran ilimitados en caja.
  const availableOf = (product: {
    quantity: number;
    reservedCount?: number;
    type?: "PRODUCT" | "SERVICE";
  }) =>
    product.type === "SERVICE"
      ? Infinity
      : product.quantity - (product.reservedCount ?? 0);

  // Agregar producto al carrito
  const handleAddToCart = (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    if (availableOf(product) <= 0) return;

    setCart((prevCart) => {
      const existingItem = prevCart.find((item) => item.product.id === productId);

      if (existingItem) {
        if (existingItem.quantity >= availableOf(product)) {
          return prevCart; // sin stock libre adicional
        }
        return prevCart.map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      } else {
        return [...prevCart, { product, quantity: 1 }];
      }
    });
  };

  // "Vender" desde el Inventario llega como ?vender=12,15,18: en cuanto hay
  // productos, se agrega una pieza de cada uno al carrito (una sola vez) y
  // se limpia la URL para que recargar no los vuelva a meter. Se lee con
  // window.location, como ?nuevo= en Pedidos de servicio, para no necesitar
  // un <Suspense>. Lo que ya no tenga piezas libres (se vendió o apartó
  // mientras tanto) no se agrega y se avisa.
  const sellParamHandled = React.useRef(false);
  // Los que llegaron del Inventario: van primero en la cuadrícula, marcados,
  // hasta cerrar el aviso o cobrar.
  const [broughtIds, setBroughtIds] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    if (sellParamHandled.current || isLoadingProducts) return;
    sellParamHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("vender");
    if (!raw) return;

    const ids = [...new Set(raw.split(",").filter(Boolean))];
    const toAdd = ids
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => !!p && availableOf(p) > 0);
    const skipped = ids.length - toAdd.length;

    if (toAdd.length > 0) {
      setCart((prev) => [
        ...prev,
        ...toAdd
          .filter((p) => !prev.some((item) => item.product.id === p.id))
          .map((product) => ({ product, quantity: 1 })),
      ]);
      setBroughtIds(toAdd.map((p) => p.id));
      // En celular, abrir la hoja del carrito para que se vea lo agregado.
      setIsCartExpanded(true);
    }
    if (skipped > 0) {
      toast.warning(
        skipped === 1
          ? "Un producto ya no tiene piezas libres y no se agregó."
          : `${skipped} productos ya no tienen piezas libres y no se agregaron.`
      );
    }

    params.delete("vender");
    const rest = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
  }, [isLoadingProducts, products]);

  // Actualizar cantidad de un item
  const handleUpdateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      handleRemoveFromCart(productId);
      return;
    }

    const product = products.find((p) => p.id === productId);
    if (!product) return;
    if (quantity > availableOf(product)) return;

    setCart((prevCart) =>
      prevCart.map((item) =>
        item.product.id === productId ? { ...item, quantity } : item
      )
    );
  };

  // Remover item del carrito
  const handleRemoveFromCart = (productId: string) => {
    setCart((prevCart) => prevCart.filter((item) => item.product.id !== productId));
  };

  // Aplicar descuento a un producto
  const handleApplyItemDiscount = (productId: string, discount?: Discount) => {
    setCart((prevCart) =>
      prevCart.map((item) =>
        item.product.id === productId ? { ...item, discount } : item
      )
    );
  };

  // Procesar venta: se guarda en la BD (POST /api/sales), que recalcula
  // precios y descuentos, valida stock y genera el folio DDMMYY-NNN. La
  // pantalla sólo refleja lo que devolvió el servidor.
  const [isProcessing, setIsProcessing] = React.useState(false);
  // Regresa true si la venta se guardó (el carrito cierra su modal de pago).
  const handleProcessSale = async (paymentMethod: PaymentMethod): Promise<boolean> => {
    if (cart.length === 0 || isProcessing) return false;
    setIsProcessing(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((item) => ({
            productId: Number(item.product.id),
            quantity: item.quantity,
            discount: item.discount,
          })),
          totalDiscount,
          paymentMethod,
        }),
      });
      if (!res.ok) {
        const { error: message } = await res.json();
        toast.error(message ?? "No se pudo registrar la venta");
        return false;
      }
      const { sale }: { sale: ApiSale } = await res.json();

      // Reflejar el stock que ya descontó el servidor. Los servicios no
      // descuentan inventario; un producto en 0 pasa a "Vendido". Lo vendido
      // pasa al frente de "Vendidos hace poco" sin recargar.
      const soldAt = new Date().toISOString();
      setProducts((prevProducts) =>
        prevProducts.map((product) => {
          const cartItem = cart.find((item) => item.product.id === product.id);
          if (!cartItem) return product;
          const sold = {
            ...product,
            lastSoldAt: soldAt,
            soldCount: (product.soldCount ?? 0) + cartItem.quantity,
          };
          if (product.type === "SERVICE") return sold;
          const quantity = product.quantity - cartItem.quantity;
          return {
            ...sold,
            quantity,
            status: quantity === 0 ? ("Vendido" as const) : product.status,
          };
        })
      );

      setLastSale(sale);
      setShowCompleteModal(true);
      setBroughtIds(null); // ya se cobró: la cuadrícula vuelve a mostrar todo
      setIsCartExpanded(false);
      setCart([]);
      setTotalDiscount(undefined);
      return true;
    } catch {
      toast.error("No se pudo registrar la venta");
      return false;
    } finally {
      setIsProcessing(false);
    }
  };

  // Apartar el carrito completo (POST /api/layaways). Al terminar se
  // reflejan las piezas reservadas y el cliente (nuevo o con su abono) sin
  // recargar, y el carrito se vacía.
  const [isLayawayOpen, setIsLayawayOpen] = React.useState(false);
  const handleLayawayDone = ({ client, pieces }: LayawayResult) => {
    setProducts((prev) =>
      prev.map((product) => {
        const item = cart.find((i) => i.product.id === product.id);
        return item
          ? { ...product, reservedCount: (product.reservedCount ?? 0) + item.quantity }
          : product;
      })
    );
    const updated = normalizeClient(client);
    setClients((prev) =>
      prev.some((c) => c.id === updated.id)
        ? prev.map((c) => (c.id === updated.id ? updated : c))
        : [...prev, updated]
    );
    setIsLayawayOpen(false);
    setIsCartExpanded(false);
    setCart([]);
    setTotalDiscount(undefined);
    toast.success(
      `${pieces} ${pieces === 1 ? "pieza apartada" : "piezas apartadas"} para ${client.name}`
    );
  };

  // Calcular subtotal sin descuentos
  const calculateSubtotal = () => {
    return cart.reduce((total, item) => {
      return total + item.product.price * item.quantity;
    }, 0);
  };

  // Calcular descuento total de items
  const calculateItemsDiscount = () => {
    return cart.reduce((total, item) => {
      // Sin descuento manual, aplica la promoción del proveedor (por pieza).
      if (!item.discount) {
        const promo = promoFor(item.product);
        return promo ? total + promoUnitDiscount(item.product.price, promo) * item.quantity : total;
      }

      const itemTotal = item.product.price * item.quantity;
      if (item.discount.type === "percentage") {
        return total + itemTotal * (item.discount.value / 100);
      } else {
        return total + item.discount.value;
      }
    }, 0);
  };

  // Calcular total final
  const calculateTotal = () => {
    const subtotal = calculateSubtotal();
    const itemsDiscount = calculateItemsDiscount();
    let finalTotal = subtotal - itemsDiscount;

    if (totalDiscount) {
      if (totalDiscount.type === "percentage") {
        finalTotal -= finalTotal * (totalDiscount.value / 100);
      } else {
        finalTotal -= totalDiscount.value;
      }
    }

    return Math.max(0, finalTotal);
  };

  // Mismo carrito en las dos presentaciones (columna o hoja de celular).
  const renderCart = (sheet?: { expanded: boolean; onToggle: () => void }) => (
    <Cart
      cart={cart}
      onUpdateQuantity={handleUpdateQuantity}
      onRemoveItem={handleRemoveFromCart}
      onApplyItemDiscount={handleApplyItemDiscount}
      totalDiscount={totalDiscount}
      onApplyTotalDiscount={setTotalDiscount}
      subtotal={calculateSubtotal()}
      itemsDiscount={calculateItemsDiscount()}
      total={calculateTotal()}
      onProcessSale={handleProcessSale}
      sheet={sheet}
      promoFor={promoFor}
      onLayaway={() => setIsLayawayOpen(true)}
    />
  );

  return (
    <>
      {/* h-full toma el alto real de <main>; cada columna queda acotada a
          ese alto (min-h-0 + overflow-hidden) y scrollea por dentro, así la
          búsqueda, el encabezado del carrito y los totales nunca se pierden. */}
      <div className="flex h-full min-h-0 flex-col lg:flex-row">
        {/* Grid de Productos: ocupa todo lo que deja el carrito en
            pantallas chicas; 70% a la izquierda en grandes. */}
        <div className="min-h-0 flex-1 overflow-hidden lg:w-[70%] lg:flex-none lg:border-r">
          <ProductGrid
            products={products}
            onAddToCart={handleAddToCart}
            focusIds={broughtIds}
            onClearFocus={() => setBroughtIds(null)}
            promoFor={promoFor}
            // products viene de DashboardContext (fetch en layout.tsx): la
            // caja se dibuja completa desde el inicio y sólo la cuadrícula
            // muestra tarjetas grises mientras llegan.
            loading={isLoadingProducts}
          />
        </div>

        {/* Carrito en pantallas grandes: columna derecha (30%). */}
        <div className="hidden min-h-0 overflow-hidden lg:block lg:w-[30%]">
          {renderCart()}
        </div>

        {/* Carrito en celular/tablet: hoja abajo. Plegada es sólo la barra
            con el total y Cobrar; desplegada sube hasta el 85% del alto
            para ver el carrito completo. */}
        <motion.div
          layout
          transition={{ type: "spring", bounce: 0.1, duration: 0.35 }}
          className={cn(
            "min-h-0 shrink-0 overflow-hidden border-t shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:hidden",
            isCartExpanded && "h-[85%]"
          )}
        >
          {renderCart({
            expanded: isCartExpanded,
            onToggle: () => setIsCartExpanded((v) => !v),
          })}
        </motion.div>
      </div>

      {/* Modal de venta completada */}
      <SaleCompleteModal
        isOpen={showCompleteModal}
        onClose={() => setShowCompleteModal(false)}
        sale={lastSale}
      />

      <LayawayModal
        isOpen={isLayawayOpen}
        onClose={() => setIsLayawayOpen(false)}
        cart={cart}
        hasDiscounts={calculateItemsDiscount() > 0 || !!totalDiscount}
        clients={clients}
        onDone={handleLayawayDone}
      />
    </>
  );
}