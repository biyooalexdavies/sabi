-- CreateTable
CREATE TABLE "payment_logs" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT,
    "txRef" TEXT,
    "flwTransactionId" TEXT,
    "event" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT,
    "amountNgn" INTEGER,
    "currency" TEXT,
    "providerCode" TEXT,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_logs_paymentId_createdAt_idx" ON "payment_logs"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "payment_logs_txRef_createdAt_idx" ON "payment_logs"("txRef", "createdAt");

-- CreateIndex
CREATE INDEX "payment_logs_event_createdAt_idx" ON "payment_logs"("event", "createdAt");

-- AddForeignKey
ALTER TABLE "payment_logs" ADD CONSTRAINT "payment_logs_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

