import { randomBytes } from "node:crypto";
import { z } from "zod";
import { toMajorUnits, toMinorUnits } from "@/server/currency";
import { getPrismaClient } from "@/server/db";

export type PlanCode = "weekly" | "monthly";
export type PaymentStatus = "pending" | "successful" | "failed" | "cancelled";

export interface SabiPlusPlan {
  code: PlanCode;
  name: string;
  amountMinor: number;
  amountNgn: number;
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
      amountNgn: weeklyNgn,
      currency: "NGN",
      durationDays: 7,
      billingLabel: "Weekly (7 days)",
    },
    monthly: {
      code: "monthly",
      name: "Sabi Plus Monthly",
      amountMinor: toMinorUnits(monthlyNgn, "NGN"),
      amountNgn: monthlyNgn,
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
  planCode: string;
  amountMinor: number;
  amountNgn: number;
  currency: string;
  status: string;
  paymentType: string | null;
  providerRawStatus: string | null;
  paidAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function withCompatRecord<T extends { amountMinor: number; currency: string }>(
  row: T,
): T & { amountNgn: number } {
  return { ...row, amountNgn: toMajorUnits(row.amountMinor, row.currency) };
}

export interface CreatePaymentInput {
  userId: string | null;
  customerEmail: string;
  customerName: string | null;
  txRef: string;
  planCode: PlanCode;
  amountMinor?: number;
  amountNgn?: number;
  currency: string;
}

function resolveCreateAmountMinor(data: CreatePaymentInput): number {
  if (typeof data.amountMinor === "number") return data.amountMinor;
  return toMinorUnits(data.amountNgn ?? 0, data.currency);
}

export interface UpdatePaymentInput {
  status?: PaymentStatus;
  flwTransactionId?: string | null;
  paymentType?: string | null;
  providerRawStatus?: string | null;
  paidAt?: Date | null;
  expiresAt?: Date | null;
}

export interface ActivatePlusInput {
  txRef: string;
  userId: string | null;
  customerEmail: string;
  durationDays: number;
  paidAt: Date;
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
  updatePayment(txRef: string, data: UpdatePaymentInput): Promise<PaymentRecord | null>;
  findUserEmailById(userId: string): Promise<string | null>;
  activateUserPlus(params: ActivatePlusInput): Promise<PlusActivationResult>;
  getUserPlusStatus(
    userId: string,
    now?: Date,
  ): Promise<{ active: boolean; plusExpiresAt: Date | null }>;
  listPaymentsForUser(userId: string): Promise<PaymentRecord[]>;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

function findLatestExpiry(
  records: Iterable<PaymentRecord>,
  userId: string | null,
  email: string | null,
): Date | null {
  const normalizedEmail = email ? email.toLowerCase() : null;
  let maxExpiry: Date | null = null;
  for (const rec of records) {
    if (rec.status !== "successful" || !rec.expiresAt) continue;
    const matchesUser = userId !== null && rec.userId === userId;
    const matchesEmail =
      normalizedEmail !== null && rec.customerEmail.toLowerCase() === normalizedEmail;
    if (!matchesUser && !matchesEmail) continue;
    if (!maxExpiry || rec.expiresAt > maxExpiry) maxExpiry = rec.expiresAt;
  }
  return maxExpiry;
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
      const now = new Date();
      const amountMinor = resolveCreateAmountMinor(data);
      const record: PaymentRecord = {
        id: `pay_${randomBytes(8).toString("hex")}`,
        userId: data.userId,
        customerEmail: data.customerEmail,
        customerName: data.customerName,
        txRef: data.txRef,
        flwTransactionId: null,
        planCode: data.planCode,
        amountMinor,
        amountNgn: toMajorUnits(amountMinor, data.currency),
        currency: data.currency,
        status: "pending",
        paymentType: null,
        providerRawStatus: null,
        paidAt: null,
        expiresAt: null,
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
    async updatePayment(txRef, data) {
      const existing = byTxRef.get(txRef);
      if (!existing) return null;
      const updated: PaymentRecord = { ...existing, ...data, updatedAt: new Date() };
      byTxRef.set(txRef, updated);
      return updated;
    },
    findUserEmailById: async (userId) => usersById.get(userId)?.email ?? null,
    async activateUserPlus(params) {
      const normalizedEmail = params.customerEmail.toLowerCase();
      const user =
        (params.userId ? usersById.get(params.userId) : null) ??
        usersByEmail.get(normalizedEmail) ??
        null;
      const latest = findLatestExpiry(byTxRef.values(), user?.id ?? params.userId, normalizedEmail);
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
      const exp = findLatestExpiry(byTxRef.values(), userId, email);
      return { active: Boolean(exp && exp > now), plusExpiresAt: exp };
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
  } catch {
    return fb();
  }
}

async function findLatestExpiryPrisma(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  userId: string | null,
  email: string | null,
): Promise<Date | null> {
  const filters: Array<Record<string, unknown>> = [];
  if (userId) filters.push({ userId });
  if (email) filters.push({ customerEmail: email.toLowerCase() });
  if (filters.length === 0) return null;
  const row = await prisma.payment.findFirst({
    where: { status: "successful", expiresAt: { not: null }, OR: filters },
    orderBy: { expiresAt: "desc" },
    select: { expiresAt: true },
  });
  return row?.expiresAt ?? null;
}

async function activateUserPlusPrisma(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  params: ActivatePlusInput,
): Promise<PlusActivationResult> {
  const normalizedEmail = params.customerEmail.toLowerCase();
  const user = params.userId
    ? await prisma.user.findUnique({ where: { id: params.userId }, select: { id: true } })
    : await prisma.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
  const latest = await findLatestExpiryPrisma(prisma, user?.id ?? params.userId, normalizedEmail);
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
    createPayment: (data) => {
      const prismaData = {
        userId: data.userId,
        customerEmail: data.customerEmail,
        customerName: data.customerName,
        txRef: data.txRef,
        planCode: data.planCode,
        amountMinor: resolveCreateAmountMinor(data),
        currency: data.currency,
      };
      return tryPrisma(
        async () => withCompatRecord(await prisma.payment.create({ data: prismaData })),
        () => fb.createPayment(data),
      );
    },
    findByTxRef: (txRef) =>
      tryPrisma(
        async () => {
          const row = await prisma.payment.findUnique({ where: { txRef } });
          return row ? withCompatRecord(row) : null;
        },
        () => fb.findByTxRef(txRef),
      ),
    findByTransactionId: (flwTransactionId) =>
      tryPrisma(
        async () => {
          const row = await prisma.payment.findUnique({ where: { flwTransactionId } });
          return row ? withCompatRecord(row) : null;
        },
        () => fb.findByTransactionId(flwTransactionId),
      ),
    updatePayment: (txRef, data) =>
      tryPrisma(
        async () => withCompatRecord(await prisma.payment.update({ where: { txRef }, data })),
        () => fb.updatePayment(txRef, data),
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
          const exp = await findLatestExpiryPrisma(prisma, userId, user?.email ?? null);
          return { active: Boolean(exp && exp > now), plusExpiresAt: exp };
        },
        () => fb.getUserPlusStatus(userId, now),
      ),
    listPaymentsForUser: (userId) =>
      tryPrisma(
        async () =>
          (
            await prisma.payment.findMany({ where: { userId }, orderBy: { createdAt: "desc" } })
          ).map(withCompatRecord),
        () => fb.listPaymentsForUser(userId),
      ),
  };
}
