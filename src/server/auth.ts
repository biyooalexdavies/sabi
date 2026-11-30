import { randomBytes, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import { getPrismaClient } from "@/server/db";
import { logEvent } from "@/server/logger";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

export interface UserStore {
  findByEmail(email: string): Promise<UserRecord | null>;
  createUser(data: { email: string; passwordHash: string }): Promise<UserRecord>;
  updateLoginState(
    id: string,
    data: { failedLoginAttempts: number; lockedUntil: Date | null },
  ): Promise<void>;
}

export type AuthResult =
  | { ok: true; user: { id: string; email: string }; sessionToken: string }
  | { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export function validateCredentialsInput(
  raw: unknown,
  requireMinLength: boolean,
): { ok: true; email: string; password: string } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, error: "Invalid request format. Please enter your email and password." };
  }
  const candidate = raw as Record<string, unknown>;
  const rawEmail = typeof candidate.email === "string" ? candidate.email.trim().toLowerCase() : "";
  const rawPassword = typeof candidate.password === "string" ? candidate.password : "";

  if (!rawEmail || !EMAIL_PATTERN.test(rawEmail)) {
    return {
      ok: false,
      error: "Please enter a valid email address and try again.",
    };
  }
  if (!rawPassword) {
    return {
      ok: false,
      error: "Please enter your password and try again.",
    };
  }
  if (
    requireMinLength &&
    (rawPassword.length < MIN_PASSWORD_LENGTH || rawPassword.length > MAX_PASSWORD_LENGTH)
  ) {
    return {
      ok: false,
      error: "Your password must be at least 8 characters long. Please choose a longer password.",
    };
  }
  return { ok: true, email: rawEmail, password: rawPassword };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }
  const derived = scryptSync(password, parts[0], 64);
  const expected = Buffer.from(parts[1], "hex");
  if (derived.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(derived, expected);
}

function getSessionSecret(): string {
  return process.env.AUTH_SECRET || "sabi-local-dev-secret-key";
}

export function createSessionToken(userId: string): string {
  const signature = createHmac("sha256", getSessionSecret()).update(userId).digest("hex");
  return `${userId}.${signature}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }
  const expectedSig = createHmac("sha256", getSessionSecret()).update(parts[0]).digest("hex");
  const actualBuf = Buffer.from(parts[1], "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return null;
  }
  return timingSafeEqual(actualBuf, expectedBuf) ? parts[0] : null;
}

export function createInMemoryUserStore(): UserStore {
  const byEmail = new Map<string, UserRecord>();
  const byId = new Map<string, UserRecord>();

  return {
    async findByEmail(email: string) {
      return byEmail.get(email) ?? null;
    },
    async createUser(data: { email: string; passwordHash: string }) {
      const id = `usr_${randomBytes(8).toString("hex")}`;
      const record: UserRecord = {
        id,
        email: data.email,
        passwordHash: data.passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      };
      byEmail.set(record.email, record);
      byId.set(record.id, record);
      return record;
    },
    async updateLoginState(id, data) {
      const existing = byId.get(id);
      if (existing) {
        existing.failedLoginAttempts = data.failedLoginAttempts;
        existing.lockedUntil = data.lockedUntil;
      }
    },
  };
}

const globalForAuth = globalThis as unknown as {
  fallbackStore: UserStore | undefined;
  prismaUnavailable: boolean | undefined;
};

function getFallbackStore(): UserStore {
  if (!globalForAuth.fallbackStore) {
    globalForAuth.fallbackStore = createInMemoryUserStore();
  }
  return globalForAuth.fallbackStore;
}

async function withStoreFallback<T>(
  primary: () => Promise<T>,
  backup: () => Promise<T>,
): Promise<T> {
  if (globalForAuth.prismaUnavailable) {
    return backup();
  }
  try {
    return await primary();
  } catch {
    globalForAuth.prismaUnavailable = true;
    return backup();
  }
}

export function getDefaultUserStore(): UserStore {
  const fallback = getFallbackStore();
  const prisma = getPrismaClient();
  if (!prisma || globalForAuth.prismaUnavailable) {
    return fallback;
  }
  return {
    findByEmail(email) {
      return withStoreFallback(
        () => prisma.user.findUnique({ where: { email } }),
        () => fallback.findByEmail(email),
      );
    },
    createUser(data) {
      return withStoreFallback(
        () => prisma.user.create({ data }),
        () => fallback.createUser(data),
      );
    },
    updateLoginState(id, data) {
      return withStoreFallback(
        async () => {
          await prisma.user.update({ where: { id }, data });
        },
        () => fallback.updateLoginState(id, data),
      );
    },
  };
}

export async function signupUser(
  rawInput: unknown,
  options?: { store?: UserStore; now?: () => Date },
): Promise<AuthResult> {
  const checked = validateCredentialsInput(rawInput, true);
  if (!checked.ok) {
    return checked;
  }
  const store = options?.store ?? getDefaultUserStore();
  const existing = await store.findByEmail(checked.email);
  if (existing) {
    return {
      ok: false,
      error: "An account with this email already exists. Please log in instead.",
    };
  }
  const passwordHash = hashPassword(checked.password);
  const created = await store.createUser({ email: checked.email, passwordHash });
  logEvent("auth.signup", { userId: created.id });
  return {
    ok: true,
    user: { id: created.id, email: created.email },
    sessionToken: createSessionToken(created.id),
  };
}

async function handleFailedLogin(
  user: UserRecord,
  currentTime: Date,
  store: UserStore,
): Promise<AuthResult> {
  const expiredLock = user.lockedUntil && user.lockedUntil.getTime() <= currentTime.getTime();
  const nextAttempts = (expiredLock ? 0 : user.failedLoginAttempts) + 1;

  if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = new Date(currentTime.getTime() + LOCKOUT_DURATION_MS);
    await store.updateLoginState(user.id, { failedLoginAttempts: nextAttempts, lockedUntil });
    logEvent("auth.locked", { userId: user.id });
    return {
      ok: false,
      error: "Too many failed login attempts. Please wait 15 minutes or reset your password.",
    };
  }

  await store.updateLoginState(user.id, { failedLoginAttempts: nextAttempts, lockedUntil: null });
  logEvent("auth.login_failed", { userId: user.id });
  return {
    ok: false,
    error: "Incorrect email or password. Please check your details and try again.",
  };
}

export async function loginUser(
  rawInput: unknown,
  options?: { store?: UserStore; now?: () => Date },
): Promise<AuthResult> {
  const checked = validateCredentialsInput(rawInput, false);
  if (!checked.ok) {
    return checked;
  }
  const store = options?.store ?? getDefaultUserStore();
  const currentTime = options?.now ? options.now() : new Date();
  const user = await store.findByEmail(checked.email);
  if (!user) {
    return {
      ok: false,
      error: "Incorrect email or password. Please check your details and try again.",
    };
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > currentTime.getTime()) {
    logEvent("auth.locked", { userId: user.id });
    return {
      ok: false,
      error: "Too many failed login attempts. Please wait 15 minutes or reset your password.",
    };
  }

  if (!verifyPassword(checked.password, user.passwordHash)) {
    return handleFailedLogin(user, currentTime, store);
  }

  if (user.failedLoginAttempts > 0 || user.lockedUntil !== null) {
    await store.updateLoginState(user.id, { failedLoginAttempts: 0, lockedUntil: null });
  }
  logEvent("auth.login", { userId: user.id });
  return {
    ok: true,
    user: { id: user.id, email: user.email },
    sessionToken: createSessionToken(user.id),
  };
}
