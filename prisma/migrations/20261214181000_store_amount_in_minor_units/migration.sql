-- AlterTable
ALTER TABLE "payments" RENAME COLUMN "amountNgn" TO "amountMinor";
UPDATE "payments" SET "amountMinor" = "amountMinor" * 100 WHERE UPPER("currency") IN ('NGN', 'USD', 'GBP', 'EUR');

-- AlterTable
ALTER TABLE "payment_logs" RENAME COLUMN "amountNgn" TO "amountMinor";
UPDATE "payment_logs" SET "amountMinor" = "amountMinor" * 100 WHERE "amountMinor" IS NOT NULL AND UPPER(COALESCE("currency", 'NGN')) IN ('NGN', 'USD', 'GBP', 'EUR');

