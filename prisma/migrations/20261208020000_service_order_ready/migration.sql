-- Pedidos de servicio: fecha prometida al cliente y "Listo para recoger".
-- Sólo agrega dos columnas nullable; los pedidos que ya existen quedan sin
-- fecha prometida y sin marcar como listos (siguen "Por entregar").
-- AlterTable
ALTER TABLE "ServiceOrder" ADD COLUMN     "promisedDate" DATE,
ADD COLUMN     "readyAt" TIMESTAMP(3);
