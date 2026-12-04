-- Cancelar piezas de una venta de caja (o la venta completa). Sale.cancelledAt
-- marca la venta que quedó sin piezas: deja de listarse pero conserva su folio.
-- SaleCancellation(+Item) registra qué se quitó, cuánto se regresó y quién.
-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "cancelledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SaleCancellation" (
    "id" SERIAL NOT NULL,
    "saleId" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledBy" UUID NOT NULL,

    CONSTRAINT "SaleCancellation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleCancellationItem" (
    "id" SERIAL NOT NULL,
    "cancellationId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "finalPrice" DECIMAL(10,2) NOT NULL,
    "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,

    CONSTRAINT "SaleCancellationItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SaleCancellation_saleId_idx" ON "SaleCancellation"("saleId");

-- AddForeignKey
ALTER TABLE "SaleCancellation" ADD CONSTRAINT "SaleCancellation_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleCancellation" ADD CONSTRAINT "SaleCancellation_cancelledBy_fkey" FOREIGN KEY ("cancelledBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleCancellationItem" ADD CONSTRAINT "SaleCancellationItem_cancellationId_fkey" FOREIGN KEY ("cancellationId") REFERENCES "SaleCancellation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleCancellationItem" ADD CONSTRAINT "SaleCancellationItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

