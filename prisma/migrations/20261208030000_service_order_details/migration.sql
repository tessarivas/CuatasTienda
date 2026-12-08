-- Pedidos de servicio: por dónde llegó el pedido (canal), talla, color y
-- notas por servicio, precio base y ajustes por pieza (cargos extra o
-- descuentos que ve el cliente). Sólo agrega: un enum, columnas nullable y
-- una tabla nueva. Los pedidos que ya existen quedan igual (sin canal, sin
-- ajustes; su precio sigue siendo el que tenían).
-- CreateEnum
CREATE TYPE "OrderChannel" AS ENUM ('WhatsApp', 'Facebook', 'Instagram', 'EnTienda');

-- AlterTable
ALTER TABLE "ServiceOrder" ADD COLUMN     "channel" "OrderChannel";

-- AlterTable
ALTER TABLE "ServiceOrderItem" ADD COLUMN     "basePrice" DECIMAL(10,2),
ADD COLUMN     "color" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "size" TEXT;

-- CreateTable
CREATE TABLE "ServiceOrderItemCharge" (
    "id" SERIAL NOT NULL,
    "itemId" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "ServiceOrderItemCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceOrderItemCharge_itemId_idx" ON "ServiceOrderItemCharge"("itemId");

-- AddForeignKey
ALTER TABLE "ServiceOrderItemCharge" ADD CONSTRAINT "ServiceOrderItemCharge_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ServiceOrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

