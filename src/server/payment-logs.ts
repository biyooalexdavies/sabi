import { randomBytes } from "node:crypto";
import { getPrismaClient } from "@/server/db";

export type PaymentLogEvent =
  | "checkout.initiated"
  | "checkout.idempotent"
  | "checkout.link_failed"
  | "checkout.cancelled"
  | "verify.not_found"
  | "verify.idempotent"
  | "verify.activating"
  | "verify.failed"
  | "verify.mismatch"
  | "verify.succeeded"
  | "webhook.received"
  | "webhook.rejected"
  | "plus.activated"
  | "refund.initiated"
  | "refund.partial"
  | "refund.full"
  | "subscription.cancelled"
  | "subscription.upgraded"
  | "subscription.downgraded"
  | "subscription.prorated_cancel"
  | "subscription.grace_started"
  | "receipt.sent"
  | "receipt.failed"
  | "reconcile.started"
  | "reconcile.missing_created"
  | "reconcile.status_fixed"
  | "reconcile.completed"
  | "reconcile.failed";

export type PaymentLogSource = "checkout_api" | "verify_api" | "webhook" | "cron";

export interface PaymentLogRecord {
  id: string;
  paymentId: string | null;
  txRef: string | null;
  flwTransactionId: string | null;
  event: string;
  source: string;
  status: string | null;
  amountMinor: number | null;
  currency: string | null;
  providerCode: string | null;
  message: string | null;
  createdAt: Date;
}

export interface AppendPaymentLogInput {
  paymentId?: string | null;
  txRef?: string | null;
  flwTransactionId?: string | null;
  event: PaymentLogEvent;
  source: PaymentLogSource;
  status?: string | null;
  amountMinor?: number | null;
  currency?: string | null;
  providerCode?: string | null;
  message?: string | null;
}

export interface PaymentLogStore {
  append(input: AppendPaymentLogInput): Promise<PaymentLogRecord>;
  listByTxRef(txRef: string): Promise<PaymentLogRecord[]>;
  listByPaymentId(paymentId: string): Promise<PaymentLogRecord[]>;
}

const ALLOWED_EVENTS: ReadonlySet<PaymentLogEvent> = new Set<PaymentLogEvent>([
  "checkout.initiated",
  "checkout.idempotent",
  "checkout.link_failed",
  "checkout.cancelled",
  "verify.not_found",
  "verify.idempotent",
  "verify.activating",
  "verify.failed",
  "verify.mismatch",
  "verify.succeeded",
  "webhook.received",
  "webhook.rejected",
  "plus.activated",
  "refund.initiated",
  "refund.partial",
  "refund.full",
  "subscription.cancelled",
  "subscription.upgraded",
  "subscription.downgraded",
  "subscription.prorated_cancel",
  "subscription.grace_started",
  "receipt.sent",
  "receipt.failed",
  "reconcile.started",
  "reconcile.missing_created",
  "reconcile.status_fixed",
  "reconcile.completed",
  "reconcile.failed",
]);

const ALLOWED_SOURCES: ReadonlySet<PaymentLogSource> = new Set<PaymentLogSource>([
  "checkout_api",
  "verify_api",
  "webhook",
  "cron",
]);

const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE_PATTERN = /(?:\+234|234|0)[789][01]\d{8}/;
const CARD_DIGIT_PATTERN = /\b(?:\d[ -]*?){13,19}\b/;

function assertNoSensitiveData(value: string | null | undefined, field: string): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (EMAIL_PATTERN.test(trimmed) || PHONE_PATTERN.test(trimmed)) {
    throw new Error(`PaymentLog field "${field}" barred by PRD Q14: no email or phone.`);
  }
  if (CARD_DIGIT_PATTERN.test(trimmed)) {
    throw new Error(`PaymentLog field "${field}" barred by PRD Q3/F12: no card numbers.`);
  }
  return trimmed.slice(0, 240);
}

/**
 * Validates and normalizes a PaymentLog payload against PRD Q3 and Q14 rules.
 */
export function buildValidatedPaymentLog(input: AppendPaymentLogInput) {
  if (!ALLOWED_EVENTS.has(input.event)) {
    throw new Error("Disallowed payment log event.");
  }
  if (!ALLOWED_SOURCES.has(input.source)) {
    throw new Error("Disallowed payment log source.");
  }
  return {
    paymentId: assertNoSensitiveData(input.paymentId, "paymentId"),
    txRef: assertNoSensitiveData(input.txRef, "txRef"),
    flwTransactionId: assertNoSensitiveData(input.flwTransactionId, "flwTransactionId"),
    event: input.event,
    source: input.source,
    status: assertNoSensitiveData(input.status, "status"),
    amountMinor: typeof input.amountMinor === "number" ? input.amountMinor : null,
    currency: assertNoSensitiveData(input.currency, "currency"),
    providerCode: assertNoSensitiveData(input.providerCode, "providerCode"),
    message: assertNoSensitiveData(input.message, "message"),
  };
}

/**
 * Creates an in-memory PaymentLogStore used in unit tests and fallback when DB is unavailable.
 */
export function createInMemoryPaymentLogStore(): PaymentLogStore {
  const entries: PaymentLogRecord[] = [];
  return {
    async append(input) {
      const clean = buildValidatedPaymentLog(input);
      const record: PaymentLogRecord = {
        id: `plog_${randomBytes(8).toString("hex")}`,
        ...clean,
        createdAt: new Date(),
      };
      entries.push(record);
      return record;
    },
    async listByTxRef(txRef) {
      return entries.filter((item) => item.txRef === txRef);
    },
    async listByPaymentId(paymentId) {
      return entries.filter((item) => item.paymentId === paymentId);
    },
  };
}

const globalForPaymentLogs = globalThis as unknown as {
  fallbackPaymentLogStore: PaymentLogStore | undefined;
};

async function tryPrisma<T>(run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    return fb();
  }
}

/**
 * Returns the Prisma-backed PaymentLogStore with automatic in-memory fallback.
 */
export function getDefaultPaymentLogStore(): PaymentLogStore {
  globalForPaymentLogs.fallbackPaymentLogStore ??= createInMemoryPaymentLogStore();
  const fb = globalForPaymentLogs.fallbackPaymentLogStore;
  const prisma = getPrismaClient();
  if (!prisma) return fb;

  return {
    async append(input) {
      const clean = buildValidatedPaymentLog(input);
      return tryPrisma(
        () => prisma.paymentLog.create({ data: clean }),
        () => fb.append(input),
      );
    },
    listByTxRef: (txRef) =>
      tryPrisma(
        () => prisma.paymentLog.findMany({ where: { txRef }, orderBy: { createdAt: "asc" } }),
        () => fb.listByTxRef(txRef),
      ),
    listByPaymentId: (paymentId) =>
      tryPrisma(
        () => prisma.paymentLog.findMany({ where: { paymentId }, orderBy: { createdAt: "asc" } }),
        () => fb.listByPaymentId(paymentId),
      ),
  };
}

/**
 * Single validated door for appending immutable PaymentLog audit entries.
 */
export async function recordPaymentLog(
  input: AppendPaymentLogInput,
  logStore: PaymentLogStore = getDefaultPaymentLogStore(),
): Promise<PaymentLogRecord> {
  return logStore.append(input);
}
