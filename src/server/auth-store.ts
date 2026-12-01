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
  lastActiveAt: Date;
}

export interface ActivityRecord {
  id: string;
  userId: string;
  action: string;
  createdAt: Date;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string | null;
  email: string;
  tokenHash: string;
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
    lastActiveAt: Date;
  }): Promise<SessionRecord>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  touchSession(id: string, lastActiveAt: Date): Promise<void>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  recordActivity(data: {
    userId: string;
    action: string;
    createdAt: Date;
  }): Promise<ActivityRecord>;
  listUserActivities(userId: string): Promise<ActivityRecord[]>;
  createPasswordResetToken(data: {
    userId: string | null;
    email: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<PasswordResetTokenRecord>;
  findLatestPasswordResetToken(email: string): Promise<PasswordResetTokenRecord | null>;
  markPasswordResetTokenUsed(id: string, usedAt: Date): Promise<void>;
}

function createInMemorySessionMethods(
  sessions: Map<string, SessionRecord>,
  activities: ActivityRecord[],
) {
  return {
    async createSession(data: {
      userId: string;
      tokenHash: string;
      expiresAt: Date;
      lastActiveAt: Date;
    }) {
      const record: SessionRecord = { id: `ses_${randomBytes(8).toString("hex")}`, ...data };
      sessions.set(record.tokenHash, record);
      return record;
    },
    findSessionByTokenHash: async (tokenHash: string) => sessions.get(tokenHash) ?? null,
    async touchSession(id: string, lastActiveAt: Date) {
      for (const s of sessions.values()) {
        if (s.id === id) s.lastActiveAt = lastActiveAt;
      }
    },
    async deleteSessionByTokenHash(tokenHash: string) {
      sessions.delete(tokenHash);
    },
    async recordActivity(data: { userId: string; action: string; createdAt: Date }) {
      const record: ActivityRecord = { id: `act_${randomBytes(8).toString("hex")}`, ...data };
      activities.push(record);
      return record;
    },
    listUserActivities: async (userId: string) => activities.filter((a) => a.userId === userId),
  };
}

export function createInMemoryUserStore(): UserStore {
  const byEmail = new Map<string, UserRecord>();
  const byId = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const activities: ActivityRecord[] = [];
  const resetTokens: PasswordResetTokenRecord[] = [];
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
    ...createInMemorySessionMethods(sessions, activities),
    async createPasswordResetToken(data) {
      const id = `prt_${randomBytes(8).toString("hex")}`;
      const record: PasswordResetTokenRecord = { id, usedAt: null, ...data };
      resetTokens.push(record);
      return record;
    },
    async findLatestPasswordResetToken(email) {
      const matches = resetTokens.filter((t) => t.email === email);
      return matches[matches.length - 1] ?? null;
    },
    async markPasswordResetTokenUsed(id, usedAt) {
      const target = resetTokens.find((t) => t.id === id);
      if (target) target.usedAt = usedAt;
    },
  };
}

const globalForAuth = globalThis as unknown as { fallbackStore: UserStore | undefined };

async function tryPrisma<T>(run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    return fb();
  }
}

function buildPrismaSessionMethods(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  fb: UserStore,
) {
  return {
    createSession: (data: Parameters<UserStore["createSession"]>[0]) =>
      tryPrisma(
        () => prisma.session.create({ data }),
        () => fb.createSession(data),
      ),
    findSessionByTokenHash: (tokenHash: string) =>
      tryPrisma(
        () => prisma.session.findUnique({ where: { tokenHash } }),
        () => fb.findSessionByTokenHash(tokenHash),
      ),
    touchSession: (id: string, lastActiveAt: Date) =>
      tryPrisma(
        async () => void (await prisma.session.update({ where: { id }, data: { lastActiveAt } })),
        () => fb.touchSession(id, lastActiveAt),
      ),
    deleteSessionByTokenHash: (tokenHash: string) =>
      tryPrisma(
        async () => void (await prisma.session.deleteMany({ where: { tokenHash } })),
        () => fb.deleteSessionByTokenHash(tokenHash),
      ),
    recordActivity: (data: Parameters<UserStore["recordActivity"]>[0]) =>
      tryPrisma(
        () => prisma.userActivity.create({ data }),
        () => fb.recordActivity(data),
      ),
    listUserActivities: (userId: string) =>
      tryPrisma(
        () => prisma.userActivity.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
        () => fb.listUserActivities(userId),
      ),
  };
}

export function getDefaultUserStore(): UserStore {
  globalForAuth.fallbackStore ??= createInMemoryUserStore();
  const fb = globalForAuth.fallbackStore;
  const prisma = getPrismaClient();
  if (!prisma) return fb;
  const order = { createdAt: "desc" as const };
  return {
    findByEmail: (email) =>
      tryPrisma(
        () => prisma.user.findUnique({ where: { email } }),
        () => fb.findByEmail(email),
      ),
    createUser: (data) =>
      tryPrisma(
        () => prisma.user.create({ data }),
        () => fb.createUser(data),
      ),
    updateLoginState: (id, data) =>
      tryPrisma(
        async () => void (await prisma.user.update({ where: { id }, data })),
        () => fb.updateLoginState(id, data),
      ),
    ...buildPrismaSessionMethods(prisma, fb),
    createPasswordResetToken: (data) =>
      tryPrisma(
        () => prisma.passwordResetToken.create({ data }),
        () => fb.createPasswordResetToken(data),
      ),
    findLatestPasswordResetToken: (email) =>
      tryPrisma(
        () => prisma.passwordResetToken.findFirst({ where: { email }, orderBy: order }),
        () => fb.findLatestPasswordResetToken(email),
      ),
    markPasswordResetTokenUsed: (id, usedAt) =>
      tryPrisma(
        async () =>
          void (await prisma.passwordResetToken.update({ where: { id }, data: { usedAt } })),
        () => fb.markPasswordResetTokenUsed(id, usedAt),
      ),
  };
}
