-- AlterTable
ALTER TABLE "payments" ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "checkoutUrl" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotencyKey_key" ON "payments"("idempotencyKey");

