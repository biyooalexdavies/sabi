import { randomBytes, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import { z } from "zod";
import {
  createInMemoryUserStore,
  getDefaultUserStore,
  type UserRecord,
  type SessionRecord,
  type ActivityRecord,
  type PasswordResetTokenRecord,
  type UserStore,
} from "@/server/auth-store";
import { logEvent } from "@/server/logger";
import { sendAuthSuccessEmail, type MailPayload } from "@/server/mailer";

export {
  createInMemoryUserStore,
  getDefaultUserStore,
  type UserRecord,
  type SessionRecord,
  type ActivityRecord,
  type PasswordResetTokenRecord,
  type UserStore,
};

export type AuthResult =
  | { ok: true; user: { id: string; email: string }; sessionToken: string }
  | { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const RESET_TOKEN_DURATION_MS = 15 * 60 * 1000;

const rawObjectSchema = z.object({
  email: z.string().trim().optional(),
  password: z.string().trim().optional(),
});
const serverEmailSchema = z.string().trim().toLowerCase().regex(EMAIL_PATTERN);
const serverPasswordMinSchema = z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH);

export function validateCredentialsInput(
  raw: unknown,
  requireMinLength: boolean,
): { ok: true; email: string; password: string } | { ok: false; error: string } {
  const objParsed = rawObjectSchema.safeParse(raw);
  if (!objParsed.success || typeof raw !== "object" || raw === null) {
    return { ok: false, error: "Invalid request format. Please enter your email and password." };
  }
  const emailParsed = serverEmailSchema.safeParse(objParsed.data.email ?? "");
  if (!emailParsed.success) {
    return { ok: false, error: "Please enter a valid email address and try again." };
  }
  const rawPassword = objParsed.data.password ?? "";
  if (!rawPassword) {
    return { ok: false, error: "Please enter your password and try again." };
  }
  if (requireMinLength && !serverPasswordMinSchema.safeParse(rawPassword).success) {
    return {
      ok: false,
      error: "Your password must be at least 8 characters long. Please choose a longer password.",
    };
  }
  return { ok: true, email: emailParsed.data, password: rawPassword };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const derived = scryptSync(password, parts[0], 64);
  const expected = Buffer.from(parts[1], "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

function getSessionSecret(): string {
  return process.env.AUTH_SECRET || "sabi-local-dev-secret-key";
}

function hashDigest(value: string): string {
  return createHmac("sha256", getSessionSecret()).update(value).digest("hex");
}

export function createSessionToken(userId: string): string {
  const nonce = randomBytes(8).toString("hex");
  const payload = `${userId}:${nonce}`;
  return `${payload}.${hashDigest(payload)}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const actualBuf = Buffer.from(parts[1], "utf8");
  const expectedBuf = Buffer.from(hashDigest(parts[0]), "utf8");
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  return parts[0].split(":")[0] || null;
}

async function issuePersistedSession(userId: string, store: UserStore, now: Date): Promise<string> {
  const sessionToken = createSessionToken(userId);
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);
  await store.createSession({
    userId,
    tokenHash: hashDigest(sessionToken),
    expiresAt,
    lastActiveAt: now,
  });
  return sessionToken;
}

export async function verifyActiveSession(
  token: string,
  options?: { store?: UserStore; now?: () => Date; trackActivity?: boolean },
): Promise<string | null> {
  const userId = verifySessionToken(token);
  if (!userId) return null;
  const store = options?.store ?? getDefaultUserStore();
  const currentTime = options?.now ? options.now() : new Date();
  const session = await store.findSessionByTokenHash(hashDigest(token));
  if (
    !session ||
    session.userId !== userId ||
    session.expiresAt.getTime() <= currentTime.getTime()
  ) {
    return null;
  }
  await store.touchSession(session.id, currentTime);
  if (options?.trackActivity) {
    await store.recordActivity({ userId, action: "session_active", createdAt: currentTime });
  }
  return userId;
}

export async function logoutSession(
  token: string,
  options?: { store?: UserStore; now?: () => Date },
): Promise<boolean> {
  const userId = verifySessionToken(token);
  if (!userId) return false;
  const store = options?.store ?? getDefaultUserStore();
  const currentTime = options?.now ? options.now() : new Date();
  await store.deleteSessionByTokenHash(hashDigest(token));
  await store.recordActivity({ userId, action: "logout", createdAt: currentTime });
  logEvent("auth.logout", { userId });
  return true;
}

export async function issuePasswordResetToken(
  rawEmail: string,
  options?: { store?: UserStore; now?: () => Date },
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const emailParsed = serverEmailSchema.safeParse(rawEmail);
  if (!emailParsed.success) {
    return { ok: false, error: "Please enter a valid email address and try again." };
  }
  const email = emailParsed.data;
  const store = options?.store ?? getDefaultUserStore();
  const currentTime = options?.now ? options.now() : new Date();
  const token = randomBytes(32).toString("hex");
  const user = await store.findByEmail(email);
  await store.createPasswordResetToken({
    userId: user?.id ?? null,
    email,
    tokenHash: hashDigest(token),
    expiresAt: new Date(currentTime.getTime() + RESET_TOKEN_DURATION_MS),
  });
  return { ok: true, token };
}

export async function verifyPasswordResetToken(
  rawEmail: string,
  rawToken: string,
  options?: { store?: UserStore; now?: () => Date },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = rawEmail.trim().toLowerCase();
  const store = options?.store ?? getDefaultUserStore();
  const currentTime = options?.now ? options.now() : new Date();
  const record = await store.findLatestPasswordResetToken(email);
  if (
    !record ||
    record.usedAt !== null ||
    record.expiresAt.getTime() <= currentTime.getTime() ||
    record.tokenHash !== hashDigest(rawToken.trim())
  ) {
    return {
      ok: false,
      error:
        "Invalid or expired password reset link. Please request a new reset link and try again.",
    };
  }
  await store.markPasswordResetTokenUsed(record.id, currentTime);
  return { ok: true };
}

interface SignupOptions {
  store?: UserStore;
  now?: () => Date;
  sendMailFn?: (mail: MailPayload) => Promise<{ messageId?: string }>;
  waitUntil?: (task: Promise<unknown>) => void;
}

function dispatchWelcomeEmail(email: string, options?: SignupOptions): void {
  const opts = options?.sendMailFn ? { sendMailFn: options.sendMailFn } : undefined;
  const mailTask = sendAuthSuccessEmail(email, "signup", opts).catch(() => undefined);
  options?.waitUntil?.(mailTask);
}

export async function signupUser(rawInput: unknown, options?: SignupOptions): Promise<AuthResult> {
  const checked = validateCredentialsInput(rawInput, true);
  if (!checked.ok) return checked;
  const store = options?.store ?? getDefaultUserStore();
  const currentTime = options?.now ? options.now() : new Date();
  const existing = await store.findByEmail(checked.email);
  if (existing) {
    return {
      ok: false,
      error: "An account with this email already exists. Please log in instead.",
    };
  }
  const created = await store.createUser({
    email: checked.email,
    passwordHash: hashPassword(checked.password),
  });
  dispatchWelcomeEmail(created.email, options);
  const sessionToken = await issuePersistedSession(created.id, store, currentTime);
  await store.recordActivity({ userId: created.id, action: "signup", createdAt: currentTime });
  logEvent("auth.signup", { userId: created.id });
  return { ok: true, user: { id: created.id, email: created.email }, sessionToken };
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
  if (!checked.ok) return checked;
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
  const sessionToken = await issuePersistedSession(user.id, store, currentTime);
  await store.recordActivity({ userId: user.id, action: "login", createdAt: currentTime });
  logEvent("auth.login", { userId: user.id });
  return { ok: true, user: { id: user.id, email: user.email }, sessionToken };
}
