import { randomBytes } from "node:crypto";
import { z } from "zod";
import { toMinorUnits } from "@/server/currency";
import { getPrismaClient } from "@/server/db";

export const F12_GRACE_PERIOD_DAYS = 3;

export type PlanCode = "weekly" | "monthly";
export type PaymentStatus =
  "pending" | "successful" | "partially_refunded" | "refunded" | "failed" | "cancelled";
export type SubscriptionTier = "free" | "plus" | "grace";

export interface SabiPlusPlan {
  code: PlanCode;
  name: string;
  amountMinor: number;
  currency: string;
  durationDays: number;
  billingLabel: string;
}

export interface FlutterwaveConfig {
  publicKey: string | null;
  secretKey: string | null;
  encryptionKey: string | null;
  secretHash: string | null;
  appUrl: string;
}

const flwEnvSchema = z.object({
  FLW_PUBLIC_KEY: z.string().trim().optional(),
  FLW_SECRET_KEY: z.string().trim().optional(),
  FLW_ENCRYPTION_KEY: z.string().trim().optional(),
  FLW_SECRET_HASH: z.string().trim().optional(),
  APP_URL: z.string().trim().optional(),
  SABI_PLUS_WEEKLY_NGN: z.string().trim().optional(),
  SABI_PLUS_MONTHLY_NGN: z.string().trim().optional(),
});

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const num = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

/**
 * Returns server-side NGN plans for Sabi Plus (PRD F12, OQ1).
 */
export function getSabiPlusPlans(
  rawEnv: Record<string, string | undefined> = process.env,
): Record<PlanCode, SabiPlusPlan> {
  const parsed = flwEnvSchema.parse(rawEnv);
  const weeklyNgn = parsePositiveInt(parsed.SABI_PLUS_WEEKLY_NGN, 3000);
  const monthlyNgn = parsePositiveInt(parsed.SABI_PLUS_MONTHLY_NGN, 12000);
  return {
    weekly: {
      code: "weekly",
      name: "Sabi Plus Weekly",
      amountMinor: toMinorUnits(weeklyNgn, "NGN"),
      currency: "NGN",
      durationDays: 7,
      billingLabel: "Weekly (7 days)",
    },
    monthly: {
      code: "monthly",
      name: "Sabi Plus Monthly",
      amountMinor: toMinorUnits(monthlyNgn, "NGN"),
      currency: "NGN",
      durationDays: 30,
      billingLabel: "Monthly (30 days)",
    },
  };
}

/**
 * Reads sanitized Flutterwave v3 credentials without exposing secrets to client code.
 */
export function getFlutterwaveConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): FlutterwaveConfig {
  const parsed = flwEnvSchema.parse(rawEnv);
  return {
    publicKey: parsed.FLW_PUBLIC_KEY || null,
    secretKey: parsed.FLW_SECRET_KEY || null,
    encryptionKey: parsed.FLW_ENCRYPTION_KEY || null,
    secretHash: parsed.FLW_SECRET_HASH || null,
    appUrl: (parsed.APP_URL || "http://localhost:3000").replace(/\/+$/, ""),
  };
}

export interface PaymentRecord {
  id: string;
  userId: string | null;
  customerEmail: string;
  customerName: string | null;
  txRef: string;
  flwTransactionId: string | null;
  idempotencyKey: string | null;
  checkoutUrl: string | null;
  planCode: string;
  amountMinor: number;
  refundedMinor: number;
  currency: string;
  status: string;
  paymentType: string | null;
  providerRawStatus: string | null;
  autoRenew: boolean;
  paidAt: Date | null;
  expiresAt: Date | null;
  cancelledAt: Date | null;
  graceEndsAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePaymentInput {
  userId: string | null;
  customerEmail: string;
  customerName: string | null;
  txRef: string;
  idempotencyKey?: string | null;
  planCode: PlanCode;
  amountMinor: number;
  currency: string;
}

export interface UpdatePaymentInput {
  planCode?: PlanCode;
  status?: PaymentStatus;
  flwTransactionId?: string | null;
  checkoutUrl?: string | null;
  paymentType?: string | null;
  providerRawStatus?: string | null;
  refundedMinor?: number;
  autoRenew?: boolean;
  paidAt?: Date | null;
  expiresAt?: Date | null;
  cancelledAt?: Date | null;
  graceEndsAt?: Date | null;
  refundedAt?: Date | null;
}

export interface UserPlusStatus {
  active: boolean;
  tier: SubscriptionTier;
  inGracePeriod: boolean;
  autoRenew: boolean;
  plusExpiresAt: Date | null;
  cancelledAt: Date | null;
  graceEndsAt: Date | null;
}

export interface ClaimSuccessfulInput {
  flwTransactionId: string | null;
  paymentType: string | null;
  paidAt: Date;
}

export interface ActivatePlusInput {
  txRef: string;
  userId: string | null;
  customerEmail: string;
  durationDays: number;
  paidAt: Date;
  resetCycleFromPaidAt?: boolean;
}

export interface PlusActivationResult {
  activated: boolean;
  userId: string | null;
  plusExpiresAt: Date | null;
}

export interface PaymentStore {
  createPayment(data: CreatePaymentInput): Promise<PaymentRecord>;
  findByTxRef(txRef: string): Promise<PaymentRecord | null>;
  findByTransactionId(flwTransactionId: string): Promise<PaymentRecord | null>;
  findByIdempotencyKey(idempotencyKey: string): Promise<PaymentRecord | null>;
  findRecentPendingCheckout(params: {
    customerEmail: string;
    planCode: PlanCode;
    amountMinor: number;
    currency: string;
    since: Date;
  }): Promise<PaymentRecord | null>;
  updatePayment(txRef: string, data: UpdatePaymentInput): Promise<PaymentRecord | null>;
  claimPendingPaymentAsSuccessful(txRef: string, data: ClaimSuccessfulInput): Promise<boolean>;
  findUserEmailById(userId: string): Promise<string | null>;
  activateUserPlus(params: ActivatePlusInput): Promise<PlusActivationResult>;
  getUserPlusStatus(userId: string, now?: Date): Promise<UserPlusStatus>;
  findLatestPaidPaymentForUser(userId: string): Promise<PaymentRecord | null>;
  listPaymentsForUser(userId: string): Promise<PaymentRecord[]>;
}

const PAID_ACCESS_STATUSES = new Set(["successful", "partially_refunded"]);

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

function computePlusStatusFromPayment(latest: PaymentRecord | null, now: Date): UserPlusStatus {
  if (!latest || !latest.expiresAt || !PAID_ACCESS_STATUSES.has(latest.status)) {
    return {
      active: false,
      tier: "free",
      inGracePeriod: false,
      autoRenew: false,
      plusExpiresAt: latest?.expiresAt ?? null,
      cancelledAt: latest?.cancelledAt ?? null,
      graceEndsAt: null,
    };
  }
  if (latest.expiresAt > now) {
    return {
      active: true,
      tier: "plus",
      inGracePeriod: false,
      autoRenew: latest.autoRenew,
      plusExpiresAt: latest.expiresAt,
      cancelledAt: latest.cancelledAt,
      graceEndsAt: null,
    };
  }
  if (latest.autoRenew) {
    const graceEnd = latest.graceEndsAt ?? addDays(latest.expiresAt, F12_GRACE_PERIOD_DAYS);
    if (graceEnd > now) {
      return {
        active: true,
        tier: "grace",
        inGracePeriod: true,
        autoRenew: true,
        plusExpiresAt: latest.expiresAt,
        cancelledAt: latest.cancelledAt,
        graceEndsAt: graceEnd,
      };
    }
  }
  return {
    active: false,
    tier: "free",
    inGracePeriod: false,
    autoRenew: latest.autoRenew,
    plusExpiresAt: latest.expiresAt,
    cancelledAt: latest.cancelledAt,
    graceEndsAt: latest.graceEndsAt,
  };
}

function findLatestPaidInMemory(
  records: Iterable<PaymentRecord>,
  userId: string | null,
  email: string | null,
): PaymentRecord | null {
  const normalizedEmail = email ? email.toLowerCase() : null;
  let best: PaymentRecord | null = null;
  for (const rec of records) {
    if (!PAID_ACCESS_STATUSES.has(rec.status) || !rec.expiresAt) continue;
    const matchesUser = userId !== null && rec.userId === userId;
    const matchesEmail =
      normalizedEmail !== null && rec.customerEmail.toLowerCase() === normalizedEmail;
    if (!matchesUser && !matchesEmail) continue;
    if (!best || rec.expiresAt > best.expiresAt!) best = rec;
  }
  return best;
}

function findLatestExpiry(
  records: Iterable<PaymentRecord>,
  userId: string | null,
  email: string | null,
): Date | null {
  return findLatestPaidInMemory(records, userId, email)?.expiresAt ?? null;
}

/**
 * Creates an in-memory PaymentStore used in unit tests and as fallback when DB is unavailable.
 */
export function createInMemoryPaymentStore(seed?: {
  users?: Array<{ id: string; email: string }>;
}): PaymentStore {
  const byTxRef = new Map<string, PaymentRecord>();
  const usersById = new Map<string, { id: string; email: string }>();
  const usersByEmail = new Map<string, { id: string; email: string }>();

  for (const u of seed?.users ?? []) {
    const rec = { id: u.id, email: u.email.toLowerCase() };
    usersById.set(rec.id, rec);
    usersByEmail.set(rec.email, rec);
  }

  return {
    async createPayment(data) {
      if (data.idempotencyKey) {
        for (const item of byTxRef.values()) {
          if (item.idempotencyKey === data.idempotencyKey) {
            const dup = new Error("Duplicate idempotencyKey") as Error & { code?: string };
            dup.code = "P2002";
            throw dup;
          }
        }
      }
      const now = new Date();
      const record: PaymentRecord = {
        id: `pay_${randomBytes(8).toString("hex")}`,
        userId: data.userId,
        customerEmail: data.customerEmail,
        customerName: data.customerName,
        txRef: data.txRef,
        flwTransactionId: null,
        idempotencyKey: data.idempotencyKey ?? null,
        checkoutUrl: null,
        planCode: data.planCode,
        amountMinor: data.amountMinor,
        refundedMinor: 0,
        currency: data.currency,
        status: "pending",
        paymentType: null,
        providerRawStatus: null,
        autoRenew: true,
        paidAt: null,
        expiresAt: null,
        cancelledAt: null,
        graceEndsAt: null,
        refundedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      byTxRef.set(record.txRef, record);
      return record;
    },
    findByTxRef: async (txRef) => byTxRef.get(txRef) ?? null,
    async findByTransactionId(flwTransactionId) {
      for (const item of byTxRef.values()) {
        if (item.flwTransactionId === flwTransactionId) return item;
      }
      return null;
    },
    async findByIdempotencyKey(idempotencyKey) {
      for (const item of byTxRef.values()) {
        if (item.idempotencyKey === idempotencyKey) return item;
      }
      return null;
    },
    async findRecentPendingCheckout(params) {
      const normalized = params.customerEmail.toLowerCase();
      let latest: PaymentRecord | null = null;
      for (const item of byTxRef.values()) {
        if (
          item.status === "pending" &&
          item.checkoutUrl &&
          item.customerEmail.toLowerCase() === normalized &&
          item.planCode === params.planCode &&
          item.amountMinor === params.amountMinor &&
          item.currency === params.currency &&
          item.createdAt >= params.since
        ) {
          if (!latest || item.createdAt > latest.createdAt) latest = item;
        }
      }
      return latest;
    },
    async updatePayment(txRef, data) {
      const existing = byTxRef.get(txRef);
      if (!existing) return null;
      const updated: PaymentRecord = { ...existing, ...data, updatedAt: new Date() };
      byTxRef.set(txRef, updated);
      return updated;
    },
    async claimPendingPaymentAsSuccessful(txRef, data) {
      const existing = byTxRef.get(txRef);
      if (!existing || existing.status === "successful") return false;
      byTxRef.set(txRef, {
        ...existing,
        status: "successful",
        flwTransactionId: data.flwTransactionId,
        paymentType: data.paymentType,
        providerRawStatus: "successful",
        paidAt: data.paidAt,
        updatedAt: new Date(),
      });
      return true;
    },
    findUserEmailById: async (userId) => usersById.get(userId)?.email ?? null,
    async activateUserPlus(params) {
      const normalizedEmail = params.customerEmail.toLowerCase();
      const user =
        (params.userId ? usersById.get(params.userId) : null) ??
        usersByEmail.get(normalizedEmail) ??
        null;
      const latest = params.resetCycleFromPaidAt
        ? null
        : findLatestExpiry(byTxRef.values(), user?.id ?? params.userId, normalizedEmail);
      const anchor = latest && latest > params.paidAt ? latest : params.paidAt;
      const nextExpiry = addDays(anchor, params.durationDays);
      const existing = byTxRef.get(params.txRef);
      if (existing) {
        byTxRef.set(params.txRef, {
          ...existing,
          userId: user?.id ?? existing.userId,
          expiresAt: nextExpiry,
          updatedAt: new Date(),
        });
      }
      return { activated: Boolean(user), userId: user?.id ?? null, plusExpiresAt: nextExpiry };
    },
    async getUserPlusStatus(userId, now = new Date()) {
      const email = usersById.get(userId)?.email ?? null;
      const latest = findLatestPaidInMemory(byTxRef.values(), userId, email);
      return computePlusStatusFromPayment(latest, now);
    },
    async findLatestPaidPaymentForUser(userId) {
      const email = usersById.get(userId)?.email ?? null;
      return findLatestPaidInMemory(byTxRef.values(), userId, email);
    },
    async listPaymentsForUser(userId) {
      return [...byTxRef.values()]
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
  };
}

const globalForPayments = globalThis as unknown as {
  fallbackPaymentStore: PaymentStore | undefined;
};

async function tryPrisma<T>(run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if ((err as { code?: string } | null)?.code === "P2002") throw err;
    return fb();
  }
}

async function findLatestPaidPrisma(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  userId: string | null,
  email: string | null,
): Promise<PaymentRecord | null> {
  const filters: Array<Record<string, unknown>> = [];
  if (userId) filters.push({ userId });
  if (email) filters.push({ customerEmail: email.toLowerCase() });
  if (filters.length === 0) return null;
  return prisma.payment.findFirst({
    where: {
      status: { in: ["successful", "partially_refunded"] },
      expiresAt: { not: null },
      OR: filters,
    },
    orderBy: [{ expiresAt: "desc" }, { createdAt: "desc" }],
  });
}

async function findLatestExpiryPrisma(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  userId: string | null,
  email: string | null,
): Promise<Date | null> {
  return (await findLatestPaidPrisma(prisma, userId, email))?.expiresAt ?? null;
}

async function activateUserPlusPrisma(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  params: ActivatePlusInput,
): Promise<PlusActivationResult> {
  const normalizedEmail = params.customerEmail.toLowerCase();
  const user = params.userId
    ? await prisma.user.findUnique({ where: { id: params.userId }, select: { id: true } })
    : await prisma.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
  const latest = params.resetCycleFromPaidAt
    ? null
    : await findLatestExpiryPrisma(prisma, user?.id ?? params.userId, normalizedEmail);
  const anchor = latest && latest > params.paidAt ? latest : params.paidAt;
  const nextExpiry = addDays(anchor, params.durationDays);
  await prisma.payment.update({
    where: { txRef: params.txRef },
    data: { expiresAt: nextExpiry, ...(user ? { userId: user.id } : {}) },
  });
  return { activated: Boolean(user), userId: user?.id ?? null, plusExpiresAt: nextExpiry };
}

/**
 * Returns the Prisma-backed PaymentStore with automatic in-memory fallback.
 */
export function getDefaultPaymentStore(): PaymentStore {
  globalForPayments.fallbackPaymentStore ??= createInMemoryPaymentStore();
  const fb = globalForPayments.fallbackPaymentStore;
  const prisma = getPrismaClient();
  if (!prisma) return fb;

  return {
    createPayment: (data) =>
      tryPrisma(
        () => prisma.payment.create({ data }),
        () => fb.createPayment(data),
      ),
    findByTxRef: (txRef) =>
      tryPrisma(
        () => prisma.payment.findUnique({ where: { txRef } }),
        () => fb.findByTxRef(txRef),
      ),
    findByTransactionId: (flwTransactionId) =>
      tryPrisma(
        () => prisma.payment.findUnique({ where: { flwTransactionId } }),
        () => fb.findByTransactionId(flwTransactionId),
      ),
    findByIdempotencyKey: (idempotencyKey) =>
      tryPrisma(
        () => prisma.payment.findUnique({ where: { idempotencyKey } }),
        () => fb.findByIdempotencyKey(idempotencyKey),
      ),
    findRecentPendingCheckout: (params) =>
      tryPrisma(
        () =>
          prisma.payment.findFirst({
            where: {
              status: "pending",
              checkoutUrl: { not: null },
              customerEmail: params.customerEmail.toLowerCase(),
              planCode: params.planCode,
              amountMinor: params.amountMinor,
              currency: params.currency,
              createdAt: { gte: params.since },
            },
            orderBy: { createdAt: "desc" },
          }),
        () => fb.findRecentPendingCheckout(params),
      ),
    updatePayment: (txRef, data) =>
      tryPrisma(
        () => prisma.payment.update({ where: { txRef }, data }),
        () => fb.updatePayment(txRef, data),
      ),
    claimPendingPaymentAsSuccessful: (txRef, data) =>
      tryPrisma(
        async () => {
          const claimed = await prisma.payment.updateMany({
            where: { txRef, status: { not: "successful" } },
            data: {
              status: "successful",
              flwTransactionId: data.flwTransactionId,
              paymentType: data.paymentType,
              providerRawStatus: "successful",
              paidAt: data.paidAt,
            },
          });
          return claimed.count > 0;
        },
        () => fb.claimPendingPaymentAsSuccessful(txRef, data),
      ),
    findUserEmailById: (userId) =>
      tryPrisma(
        async () => (await prisma.user.findUnique({ where: { id: userId } }))?.email ?? null,
        () => fb.findUserEmailById(userId),
      ),
    activateUserPlus: (params) =>
      tryPrisma(
        () => activateUserPlusPrisma(prisma, params),
        () => fb.activateUserPlus(params),
      ),
    getUserPlusStatus: (userId, now = new Date()) =>
      tryPrisma(
        async () => {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { email: true },
          });
          const latest = await findLatestPaidPrisma(prisma, userId, user?.email ?? null);
          return computePlusStatusFromPayment(latest, now);
        },
        () => fb.getUserPlusStatus(userId, now),
      ),
    findLatestPaidPaymentForUser: (userId) =>
      tryPrisma(
        async () => {
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { email: true },
          });
          return findLatestPaidPrisma(prisma, userId, user?.email ?? null);
        },
        () => fb.findLatestPaidPaymentForUser(userId),
      ),
    listPaymentsForUser: (userId) =>
      tryPrisma(
        () => prisma.payment.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
        () => fb.listPaymentsForUser(userId),
      ),
  };
}
