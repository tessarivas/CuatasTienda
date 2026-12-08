-- Material a pedir en los pedidos de servicio (prendas lisas, tazas…) para
-- la "Lista para pedir".
--   - Supplier.orderMaterials: casilla por negocio, apagada para todos
--     (DEFAULT false); se enciende a mano en Editar negocio.
--   - ServiceOrderItemMaterial: el material de un servicio del pedido, 1 a 1
--     con el renglón. Tabla aparte porque casi ningún negocio lo usa: sólo
--     hay fila cuando el negocio tiene la casilla.
--   - Quita size y color de ServiceOrderItem (se agregaron en
--     service_order_details): pasan a la tabla del material. Al escribir esta
--     migración no había ningún renglón de pedido de servicio en la base
--     (0 filas), así que no se pierde nada.
--   - Índices en orderId de renglones y pagos (se leen siempre por pedido).
-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "orderMaterials" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ServiceOrderItem" DROP COLUMN "color",
DROP COLUMN "size";

-- CreateTable
CREATE TABLE "ServiceOrderItemMaterial" (
    "id" SERIAL NOT NULL,
    "itemId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "garment" TEXT,
    "fabric" TEXT,
    "neck" TEXT,
    "sleeve" TEXT,
    "fit" TEXT,
    "material" TEXT,
    "size" TEXT,
    "color" TEXT,

    CONSTRAINT "ServiceOrderItemMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceOrderItemMaterial_itemId_key" ON "ServiceOrderItemMaterial"("itemId");

-- CreateIndex
CREATE INDEX "ServiceOrderItem_orderId_idx" ON "ServiceOrderItem"("orderId");

-- CreateIndex
CREATE INDEX "ServiceOrderPayment_orderId_idx" ON "ServiceOrderPayment"("orderId");

-- AddForeignKey
ALTER TABLE "ServiceOrderItemMaterial" ADD CONSTRAINT "ServiceOrderItemMaterial_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ServiceOrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

