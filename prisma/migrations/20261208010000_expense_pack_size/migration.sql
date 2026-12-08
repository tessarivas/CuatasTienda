-- Compras por paquete (un 12 de soda): cuántas piezas trae cada cosa
-- comprada. Sólo agrega una columna con DEFAULT 1, así los renglones que ya
-- existen siguen contando como piezas sueltas.
-- AlterTable
ALTER TABLE "ExpenseItem" ADD COLUMN     "packSize" INTEGER NOT NULL DEFAULT 1;
