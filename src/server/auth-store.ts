import { randomBytes } from "node:crypto";
import { getPrismaClient } from "@/server/db";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface EmailCodeRecord {
  id: string;
  userId: string | null;
  email: string;
  codeHash: string;
  purpose: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface UserStore {
  findByEmail(email: string): Promise<UserRecord | null>;
  createUser(data: { email: string; passwordHash: string }): Promise<UserRecord>;
  updateLoginState(
    id: string,
    data: { failedLoginAttempts: number; lockedUntil: Date | null },
  ): Promise<void>;
  createSession(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<SessionRecord>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  createEmailCode(data: {
    userId: string | null;
    email: string;
    codeHash: string;
    purpose: string;
    expiresAt: Date;
  }): Promise<EmailCodeRecord>;
  findLatestEmailCode(email: string, purpose: string): Promise<EmailCodeRecord | null>;
  markEmailCodeUsed(id: string, usedAt: Date): Promise<void>;
}

export function createInMemoryUserStore(): UserStore {
  const byEmail = new Map<string, UserRecord>();
  const byId = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const emailCodes: EmailCodeRecord[] = [];
  return {
    findByEmail: async (email) => byEmail.get(email) ?? null,
    async createUser(data) {
      const id = `usr_${randomBytes(8).toString("hex")}`;
      const record: UserRecord = { id, ...data, failedLoginAttempts: 0, lockedUntil: null };
      byEmail.set(record.email, record);
      byId.set(record.id, record);
      return record;
    },
    async updateLoginState(id, data) {
      const existing = byId.get(id);
      if (existing) Object.assign(existing, data);
    },
    async createSession(data) {
      const record: SessionRecord = { id: `ses_${randomBytes(8).toString("hex")}`, ...data };
      sessions.set(record.tokenHash, record);
      return record;
    },
    findSessionByTokenHash: async (tokenHash) => sessions.get(tokenHash) ?? null,
    async createEmailCode(data) {
      const id = `emc_${randomBytes(8).toString("hex")}`;
      const record: EmailCodeRecord = { id, usedAt: null, ...data };
      emailCodes.push(record);
      return record;
    },
    async findLatestEmailCode(email, purpose) {
      const matches = emailCodes.filter((c) => c.email === email && c.purpose === purpose);
      return matches[matches.length - 1] ?? null;
    },
    async markEmailCodeUsed(id, usedAt) {
      const target = emailCodes.find((c) => c.id === id);
      if (target) target.usedAt = usedAt;
    },
  };
}

type TableKey = "user" | "session" | "emailCode";

const globalForAuth = globalThis as unknown as {
  fallbackStore: UserStore | undefined;
  offlineTables: Partial<Record<TableKey, boolean>> | undefined;
};

async function tryTable<T>(key: TableKey, run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
  const offline = (globalForAuth.offlineTables ??= {});
  if (offline[key]) return fb();
  try {
    return await run();
  } catch {
    offline[key] = true;
    return fb();
  }
}

export function getDefaultUserStore(): UserStore {
  globalForAuth.fallbackStore ??= createInMemoryUserStore();
  const fb = globalForAuth.fallbackStore;
  const prisma = getPrismaClient();
  if (!prisma) return fb;
  const order = { createdAt: "desc" as const };
  return {
    findByEmail: (email) =>
      tryTable(
        "user",
        () => prisma.user.findUnique({ where: { email } }),
        () => fb.findByEmail(email),
      ),
    createUser: (data) =>
      tryTable(
        "user",
        () => prisma.user.create({ data }),
        () => fb.createUser(data),
      ),
    updateLoginState: (id, data) =>
      tryTable(
        "user",
        async () => void (await prisma.user.update({ where: { id }, data })),
        () => fb.updateLoginState(id, data),
      ),
    createSession: (data) =>
      tryTable(
        "session",
        () => prisma.session.create({ data }),
        () => fb.createSession(data),
      ),
    findSessionByTokenHash: (tokenHash) =>
      tryTable(
        "session",
        () => prisma.session.findUnique({ where: { tokenHash } }),
        () => fb.findSessionByTokenHash(tokenHash),
      ),
    createEmailCode: (data) =>
      tryTable(
        "emailCode",
        () => prisma.emailCode.create({ data }),
        () => fb.createEmailCode(data),
      ),
    findLatestEmailCode: (email, purpose) =>
      tryTable(
        "emailCode",
        () => prisma.emailCode.findFirst({ where: { email, purpose }, orderBy: order }),
        () => fb.findLatestEmailCode(email, purpose),
      ),
    markEmailCodeUsed: (id, usedAt) =>
      tryTable(
        "emailCode",
        async () => void (await prisma.emailCode.update({ where: { id }, data: { usedAt } })),
        () => fb.markEmailCodeUsed(id, usedAt),
      ),
  };
}
