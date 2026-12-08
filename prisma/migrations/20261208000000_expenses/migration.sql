-- Gastos y compras de la tienda. Sólo agrega: dos enums, dos tablas nuevas
-- (Expense + ExpenseItem), una columna nullable en StockMovement (qué compra
-- metió esas piezas) y una en CashClosing con DEFAULT 0 (los cortes ya
-- cerrados quedan igual: no tenían gastos). No toca datos existentes.
-- CreateEnum
CREATE TYPE "ExpenseSource" AS ENUM ('Caja', 'Ahorros', 'Banco');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('Mercancia', 'Insumos', 'Mobiliario', 'Servicios', 'Otro');

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "expenseItemId" INTEGER;

-- AlterTable
ALTER TABLE "CashClosing" ADD COLUMN     "cashExpenses" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Expense" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "vendor" TEXT,
    "invoiceFolio" TEXT,
    "category" "ExpenseCategory" NOT NULL,
    "source" "ExpenseSource" NOT NULL,
    "total" DECIMAL(10,2) NOT NULL,
    "notes" TEXT,
    "receiptUrl" TEXT,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseItem" (
    "id" SERIAL NOT NULL,
    "expenseId" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitCost" DECIMAL(10,2),
    "productId" INTEGER,

    CONSTRAINT "ExpenseItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Expense_date_idx" ON "Expense"("date");

-- CreateIndex
CREATE INDEX "Expense_createdAt_idx" ON "Expense"("createdAt");

-- CreateIndex
CREATE INDEX "ExpenseItem_expenseId_idx" ON "ExpenseItem"("expenseId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_expenseItemId_fkey" FOREIGN KEY ("expenseItemId") REFERENCES "ExpenseItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseItem" ADD CONSTRAINT "ExpenseItem_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseItem" ADD CONSTRAINT "ExpenseItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

