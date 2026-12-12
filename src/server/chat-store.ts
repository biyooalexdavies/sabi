import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getPrismaClient } from "@/server/db";

export const F7_CHAT_RETENTION_DAYS = 90;

const sourceSchema = z.object({
  title: z.string(),
  url: z.string(),
  domain: z.string(),
  label: z.string(),
  apaCitation: z.string(),
});

const saveExchangeSchema = z.object({
  userId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  threadId: z.string().min(1).max(64).nullish(),
  question: z.string().trim().min(1),
  answer: z.string().trim().min(1),
  mode: z.enum(["ask", "research"]).default("ask"),
  provider: z.enum(["gemini", "deepseek"]),
  model: z.string().trim().min(1).max(80),
  complexity: z.enum(["easy", "complex"]).nullish(),
  routeReason: z.string().max(240).nullish(),
  classifiedBy: z.enum(["ai", "rule", "manual"]).nullish(),
  classifierModel: z.string().max(80).nullish(),
  confidenceLabel: z.string().max(60).nullish(),
  sources: z.array(sourceSchema).optional(),
  searchEntryPointHtml: z.string().nullish(),
});

export type PersistedChatSource = z.infer<typeof sourceSchema>;
export type SaveExchangeInput = z.input<typeof saveExchangeSchema>;

export interface PersistedChatMessage {
  id: string;
  threadId: string;
  role: "user" | "assistant";
  content: string;
  provider: string | null;
  model: string | null;
  complexity: string | null;
  routeReason: string | null;
  classifiedBy: string | null;
  classifierModel: string | null;
  confidenceLabel: string | null;
  sources: PersistedChatSource[];
  searchEntryPointHtml: string | null;
  createdAt: Date;
}

export interface ChatThreadSummary {
  id: string;
  title: string;
  mode: string;
  lastProvider: string | null;
  lastModel: string | null;
  messageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatThreadDetail {
  thread: ChatThreadSummary;
  messages: PersistedChatMessage[];
}

export interface SaveExchangeResult {
  threadId: string;
  userMessageId: string;
  assistantMessageId: string;
}

export interface ChatStore {
  saveExchange(input: SaveExchangeInput): Promise<SaveExchangeResult>;
  listThreads(
    userId: string,
    options?: { now?: Date; limit?: number },
  ): Promise<ChatThreadSummary[]>;
  getThread(
    threadId: string,
    userId: string,
    options?: { now?: Date },
  ): Promise<ChatThreadDetail | null>;
  softDeleteThread(threadId: string, userId: string): Promise<boolean>;
}

/**
 * Derives a clean single-line thread title from the student's opening question.
 */
export function deriveThreadTitle(question: string): string {
  const collapsed = question.replace(/\s+/g, " ").trim();
  if (collapsed.length <= 96) return collapsed;
  return `${collapsed.slice(0, 93).trimEnd()}...`;
}

function getRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - F7_CHAT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

function parseSources(raw: unknown): PersistedChatSource[] {
  const parsed = z.array(sourceSchema).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

function makeId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

function buildThreadSummary(
  row: { id: string; title: string; mode: string; createdAt: Date; updatedAt: Date },
  messages: Array<{ role: string; provider: string | null; model: string | null }>,
  countOverride?: number,
): ChatThreadSummary {
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  return {
    id: row.id,
    title: row.title,
    mode: row.mode,
    lastProvider: lastAssistant?.provider ?? null,
    lastModel: lastAssistant?.model ?? null,
    messageCount: countOverride ?? messages.length,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function buildAssistantFields(input: z.infer<typeof saveExchangeSchema>) {
  return {
    content: input.answer,
    provider: input.provider,
    model: input.model,
    complexity: input.complexity ?? null,
    routeReason: input.routeReason ?? null,
    classifiedBy: input.classifiedBy ?? null,
    classifierModel: input.classifierModel ?? null,
    confidenceLabel: input.confidenceLabel ?? null,
    sources: input.sources ?? [],
    searchEntryPointHtml: input.searchEntryPointHtml ?? null,
  };
}

function mapRowToMessage(m: {
  id: string;
  threadId: string;
  role: string;
  content: string;
  provider: string | null;
  model: string | null;
  complexity: string | null;
  routeReason: string | null;
  classifiedBy: string | null;
  classifierModel: string | null;
  confidenceLabel: string | null;
  sources: unknown;
  searchEntryPointHtml: string | null;
  createdAt: Date;
}): PersistedChatMessage {
  return {
    id: m.id,
    threadId: m.threadId,
    role: m.role === "user" ? "user" : "assistant",
    content: m.content,
    provider: m.provider,
    model: m.model,
    complexity: m.complexity,
    routeReason: m.routeReason,
    classifiedBy: m.classifiedBy,
    classifierModel: m.classifierModel,
    confidenceLabel: m.confidenceLabel,
    sources: parseSources(m.sources),
    searchEntryPointHtml: m.searchEntryPointHtml,
    createdAt: m.createdAt,
  };
}

/**
 * Creates an in-memory ChatStore used by tests and fallback when DB tables are unavailable.
 */
export function createInMemoryChatStore(): ChatStore {
  const threads = new Map<
    string,
    {
      id: string;
      userId: string;
      title: string;
      mode: string;
      deletedAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    }
  >();
  const messagesByThread = new Map<string, PersistedChatMessage[]>();

  return {
    async saveExchange(rawInput) {
      const input = saveExchangeSchema.parse(rawInput);
      const now = new Date();
      const existing = input.threadId ? threads.get(input.threadId) : undefined;
      const canAppend = existing && existing.userId === input.userId && existing.deletedAt === null;
      const threadId = canAppend ? existing.id : makeId("cht");
      if (!canAppend) {
        threads.set(threadId, {
          id: threadId,
          userId: input.userId,
          title: deriveThreadTitle(input.question),
          mode: input.mode,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        });
        messagesByThread.set(threadId, []);
      } else {
        existing.updatedAt = now;
      }

      const list = messagesByThread.get(threadId) ?? [];
      const userMsg: PersistedChatMessage = {
        id: makeId("msg"),
        threadId,
        role: "user",
        content: input.question,
        provider: null,
        model: null,
        complexity: null,
        routeReason: null,
        classifiedBy: null,
        classifierModel: null,
        confidenceLabel: null,
        sources: [],
        searchEntryPointHtml: null,
        createdAt: now,
      };
      const assistantMsg: PersistedChatMessage = {
        id: makeId("msg"),
        threadId,
        role: "assistant",
        ...buildAssistantFields(input),
        createdAt: new Date(now.getTime() + 1),
      };
      list.push(userMsg, assistantMsg);
      messagesByThread.set(threadId, list);
      return { threadId, userMessageId: userMsg.id, assistantMessageId: assistantMsg.id };
    },

    async listThreads(userId, options) {
      const cutoff = getRetentionCutoff(options?.now ?? new Date());
      const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
      return [...threads.values()]
        .filter((t) => t.userId === userId && t.deletedAt === null && t.updatedAt >= cutoff)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
        .slice(0, limit)
        .map((t) => buildThreadSummary(t, messagesByThread.get(t.id) ?? []));
    },

    async getThread(threadId, userId, options) {
      const cutoff = getRetentionCutoff(options?.now ?? new Date());
      const t = threads.get(threadId);
      if (!t || t.userId !== userId || t.deletedAt !== null || t.updatedAt < cutoff) return null;
      const msgs = [...(messagesByThread.get(threadId) ?? [])];
      return { thread: buildThreadSummary(t, msgs), messages: msgs };
    },

    async softDeleteThread(threadId, userId) {
      const t = threads.get(threadId);
      if (!t || t.userId !== userId || t.deletedAt !== null) return false;
      t.deletedAt = new Date();
      return true;
    },
  };
}

const globalForChats = globalThis as unknown as {
  fallbackChatStore: ChatStore | undefined;
};

async function tryPrisma<T>(run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    return fb();
  }
}

async function saveExchangePrisma(
  prisma: NonNullable<ReturnType<typeof getPrismaClient>>,
  input: z.infer<typeof saveExchangeSchema>,
): Promise<SaveExchangeResult> {
  return prisma.$transaction(async (tx) => {
    const existing = input.threadId
      ? await tx.chatThread.findFirst({
          where: { id: input.threadId, userId: input.userId, deletedAt: null },
          select: { id: true },
        })
      : null;

    const thread = existing
      ? await tx.chatThread.update({
          where: { id: existing.id },
          data: { updatedAt: new Date() },
          select: { id: true },
        })
      : await tx.chatThread.create({
          data: {
            userId: input.userId,
            title: deriveThreadTitle(input.question),
            mode: input.mode,
          },
          select: { id: true },
        });

    const userMsg = await tx.chatMessage.create({
      data: { threadId: thread.id, role: "user", content: input.question },
      select: { id: true },
    });
    const assistantMsg = await tx.chatMessage.create({
      data: { threadId: thread.id, role: "assistant", ...buildAssistantFields(input) },
      select: { id: true },
    });
    return {
      threadId: thread.id,
      userMessageId: userMsg.id,
      assistantMessageId: assistantMsg.id,
    };
  });
}

/**
 * Returns the Prisma-backed ChatStore with automatic in-memory fallback.
 */
export function getDefaultChatStore(): ChatStore {
  globalForChats.fallbackChatStore ??= createInMemoryChatStore();
  const fb = globalForChats.fallbackChatStore;
  const prisma = getPrismaClient();
  if (!prisma) return fb;

  return {
    saveExchange(rawInput) {
      const input = saveExchangeSchema.parse(rawInput);
      return tryPrisma(
        () => saveExchangePrisma(prisma, input),
        () => fb.saveExchange(input),
      );
    },

    listThreads(userId, options) {
      const cutoff = getRetentionCutoff(options?.now ?? new Date());
      const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
      return tryPrisma(
        async () => {
          const rows = await prisma.chatThread.findMany({
            where: { userId, deletedAt: null, updatedAt: { gte: cutoff } },
            orderBy: { updatedAt: "desc" },
            take: limit,
            include: {
              messages: {
                where: { role: "assistant" },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { role: true, provider: true, model: true },
              },
              _count: { select: { messages: true } },
            },
          });
          return rows.map((row) => buildThreadSummary(row, row.messages, row._count.messages));
        },
        () => fb.listThreads(userId, options),
      );
    },

    getThread(threadId, userId, options) {
      const cutoff = getRetentionCutoff(options?.now ?? new Date());
      return tryPrisma(
        async () => {
          const row = await prisma.chatThread.findFirst({
            where: { id: threadId, userId, deletedAt: null, updatedAt: { gte: cutoff } },
            include: { messages: { orderBy: { createdAt: "asc" } } },
          });
          if (!row) return null;
          const messages = row.messages.map(mapRowToMessage);
          return { thread: buildThreadSummary(row, messages), messages };
        },
        () => fb.getThread(threadId, userId, options),
      );
    },

    softDeleteThread(threadId, userId) {
      return tryPrisma(
        async () => {
          const result = await prisma.chatThread.updateMany({
            where: { id: threadId, userId, deletedAt: null },
            data: { deletedAt: new Date() },
          });
          return result.count > 0;
        },
        () => fb.softDeleteThread(threadId, userId),
      );
    },
  };
}
