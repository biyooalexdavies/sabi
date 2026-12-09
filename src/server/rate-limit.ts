import { createHmac } from "node:crypto";
import { Prisma } from "@prisma/client";
import { getPrismaClient } from "@/server/db";
import { logEvent } from "@/server/logger";

export type RateLimitedAuthAction =
  "login" | "signup" | "forgot-password" | "reset-password" | "session-check" | "chat" | "payment";

export interface RateLimitRule {
  max: number;
  windowMs: number;
}

export const AUTH_RATE_LIMIT_POLICY: Record<RateLimitedAuthAction, RateLimitRule> = {
  login: { max: 15, windowMs: 15 * 60 * 1000 },
  signup: { max: 5, windowMs: 60 * 60 * 1000 },
  "forgot-password": { max: 5, windowMs: 15 * 60 * 1000 },
  "reset-password": { max: 10, windowMs: 15 * 60 * 1000 },
  "session-check": { max: 60, windowMs: 60 * 1000 },
  chat: { max: 30, windowMs: 15 * 60 * 1000 },
  payment: { max: 20, windowMs: 15 * 60 * 1000 },
};

export interface RateLimitBucket {
  count: number;
  expiresAt: Date;
}

export interface RateLimitStore {
  increment(keyHash: string, now: Date, windowMs: number): Promise<RateLimitBucket>;
}

export type RateLimitDecision =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number; error: string };

const MAX_IP_HEADER_LENGTH = 128;
const SAFE_IP_PATTERN = /^[a-fA-F0-9.:-]+$/;

function normalizeCandidateIp(raw: string | null): string | null {
  if (!raw) return null;
  const firstHop = raw.split(",")[0]?.trim() ?? "";
  if (!firstHop || firstHop.length > MAX_IP_HEADER_LENGTH) return null;
  const normalized = firstHop.startsWith("::ffff:") ? firstHop.slice(7) : firstHop;
  return SAFE_IP_PATTERN.test(normalized) ? normalized : null;
}

export function extractClientIp(headers: Headers): string {
  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ];
  for (const candidate of candidates) {
    const ip = normalizeCandidateIp(candidate);
    if (ip) return ip;
  }
  return "unknown";
}

function getRateLimitSecret(): string {
  return process.env.AUTH_SECRET || "sabi-local-dev-secret-key";
}

export function hashRateLimitKey(action: RateLimitedAuthAction, clientIp: string): string {
  return createHmac("sha256", getRateLimitSecret()).update(`${action}:${clientIp}`).digest("hex");
}

export function createInMemoryRateLimitStore(): RateLimitStore {
  const buckets = new Map<string, RateLimitBucket>();
  return {
    async increment(keyHash: string, now: Date, windowMs: number): Promise<RateLimitBucket> {
      const existing = buckets.get(keyHash);
      if (!existing || existing.expiresAt.getTime() <= now.getTime()) {
        const fresh: RateLimitBucket = {
          count: 1,
          expiresAt: new Date(now.getTime() + windowMs),
        };
        buckets.set(keyHash, fresh);
        return fresh;
      }
      const updated: RateLimitBucket = { count: existing.count + 1, expiresAt: existing.expiresAt };
      buckets.set(keyHash, updated);
      return updated;
    },
  };
}

const globalForRateLimit = globalThis as unknown as {
  rateLimitFallbackStore: RateLimitStore | undefined;
};

async function incrementPrismaBucket(
  keyHash: string,
  now: Date,
  windowMs: number,
): Promise<RateLimitBucket | null> {
  const prisma = getPrismaClient();
  if (!prisma) return null;
  const nextExpiry = new Date(now.getTime() + windowMs);
  const rows = await prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>(Prisma.sql`
    INSERT INTO "auth_rate_limits" ("keyHash", "count", "windowStart", "expiresAt")
    VALUES (${keyHash}, 1, ${now}, ${nextExpiry})
    ON CONFLICT ("keyHash") DO UPDATE
    SET
      "count" = CASE
        WHEN "auth_rate_limits"."expiresAt" <= ${now} THEN 1
        ELSE "auth_rate_limits"."count" + 1
      END,
      "windowStart" = CASE
        WHEN "auth_rate_limits"."expiresAt" <= ${now} THEN ${now}
        ELSE "auth_rate_limits"."windowStart"
      END,
      "expiresAt" = CASE
        WHEN "auth_rate_limits"."expiresAt" <= ${now} THEN ${nextExpiry}
        ELSE "auth_rate_limits"."expiresAt"
      END
    RETURNING "count", "expiresAt"
  `);
  return rows[0] ?? null;
}

export function getDefaultRateLimitStore(): RateLimitStore {
  globalForRateLimit.rateLimitFallbackStore ??= createInMemoryRateLimitStore();
  const fb = globalForRateLimit.rateLimitFallbackStore;
  return {
    async increment(keyHash: string, now: Date, windowMs: number): Promise<RateLimitBucket> {
      try {
        const row = await incrementPrismaBucket(keyHash, now, windowMs);
        if (row) return { count: Number(row.count), expiresAt: new Date(row.expiresAt) };
      } catch {
        // Fallback preserves availability before migration deploy or during DB blip
      }
      return fb.increment(keyHash, now, windowMs);
    },
  };
}

function buildRateLimitMessage(retryAfterSeconds: number): string {
  const waitMinutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const unit = waitMinutes === 1 ? "minute" : "minutes";
  return `Too many attempts from your current network. Please wait ${waitMinutes} ${unit} and try again.`;
}

export async function checkAuthRateLimit(
  action: RateLimitedAuthAction,
  clientIp: string,
  options?: { store?: RateLimitStore; now?: () => Date },
): Promise<RateLimitDecision> {
  if (process.env.NODE_ENV !== "production" && process.env.SABI_DISABLE_RATE_LIMIT === "true") {
    return { allowed: true, remaining: AUTH_RATE_LIMIT_POLICY[action].max };
  }
  const rule = AUTH_RATE_LIMIT_POLICY[action];
  const store = options?.store ?? getDefaultRateLimitStore();
  const now = options?.now ? options.now() : new Date();
  const keyHash = hashRateLimitKey(action, clientIp);
  const bucket = await store.increment(keyHash, now, rule.windowMs);

  if (bucket.count > rule.max) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((bucket.expiresAt.getTime() - now.getTime()) / 1000),
    );
    logEvent("auth.rate_limited", { userId: `rl_${action}` });
    return {
      allowed: false,
      retryAfterSeconds,
      error: buildRateLimitMessage(retryAfterSeconds),
    };
  }
  return { allowed: true, remaining: Math.max(0, rule.max - bucket.count) };
}
