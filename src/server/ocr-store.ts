import { randomBytes } from "node:crypto";
import { getPrismaClient } from "@/server/db";

export type AllowedOcrMimeType = "image/png" | "image/webp" | "image/jpeg";

export interface OcrImageSummary {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  storageKey: string | null;
  extractedText: string | null;
  status: string;
  model: string | null;
  createdAt: Date;
}

export interface OcrImageWithData extends OcrImageSummary {
  imageData: Uint8Array;
}

export interface CreateOcrImageInput {
  userId: string;
  fileName: string;
  mimeType: AllowedOcrMimeType;
  sizeBytes: number;
  width: number;
  height: number;
  imageData: Uint8Array;
  extractedText: string | null;
  status: "completed" | "failed";
  model: string | null;
}

export interface OcrStore {
  createImage(input: CreateOcrImageInput): Promise<OcrImageSummary>;
  countUploadsSince(userId: string, since: Date): Promise<number>;
  listRecentForUser(userId: string, limit?: number): Promise<OcrImageSummary[]>;
  findImageById(id: string, userId: string): Promise<OcrImageWithData | null>;
}

function toSummary(row: OcrImageWithData): OcrImageSummary {
  return {
    id: row.id,
    userId: row.userId,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    storageKey: row.storageKey,
    extractedText: row.extractedText,
    status: row.status,
    model: row.model,
    createdAt: row.createdAt,
  };
}

/**
 * Creates an in-memory OcrStore used in unit tests and as fallback when DB is unavailable.
 */
export function createInMemoryOcrStore(): OcrStore {
  const rows: OcrImageWithData[] = [];

  return {
    async createImage(input) {
      const record: OcrImageWithData = {
        id: `ocr_${randomBytes(8).toString("hex")}`,
        userId: input.userId,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        width: input.width,
        height: input.height,
        imageData: new Uint8Array(input.imageData),
        storageKey: null,
        extractedText: input.extractedText,
        status: input.status,
        model: input.model,
        createdAt: new Date(),
      };
      rows.push(record);
      return toSummary(record);
    },
    async countUploadsSince(userId, since) {
      return rows.filter((r) => r.userId === userId && r.createdAt >= since).length;
    },
    async listRecentForUser(userId, limit = 10) {
      return rows
        .filter((r) => r.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit)
        .map(toSummary);
    },
    async findImageById(id, userId) {
      return rows.find((r) => r.id === id && r.userId === userId) ?? null;
    },
  };
}

const globalForOcr = globalThis as unknown as {
  fallbackOcrStore: OcrStore | undefined;
};

async function tryPrisma<T>(run: () => Promise<T>, fb: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    return fb();
  }
}

/**
 * Returns the Prisma-backed OcrStore with automatic in-memory fallback.
 */
export function getDefaultOcrStore(): OcrStore {
  globalForOcr.fallbackOcrStore ??= createInMemoryOcrStore();
  const fb = globalForOcr.fallbackOcrStore;
  const prisma = getPrismaClient();
  if (!prisma) return fb;

  return {
    createImage: (input) =>
      tryPrisma(
        () =>
          prisma.lectureNoteImage.create({
            data: {
              userId: input.userId,
              fileName: input.fileName,
              mimeType: input.mimeType,
              sizeBytes: input.sizeBytes,
              width: input.width,
              height: input.height,
              imageData: Buffer.from(input.imageData),
              extractedText: input.extractedText,
              status: input.status,
              model: input.model,
            },
            select: {
              id: true,
              userId: true,
              fileName: true,
              mimeType: true,
              sizeBytes: true,
              width: true,
              height: true,
              storageKey: true,
              extractedText: true,
              status: true,
              model: true,
              createdAt: true,
            },
          }),
        () => fb.createImage(input),
      ),
    countUploadsSince: (userId, since) =>
      tryPrisma(
        () =>
          prisma.lectureNoteImage.count({
            where: { userId, createdAt: { gte: since } },
          }),
        () => fb.countUploadsSince(userId, since),
      ),
    listRecentForUser: (userId, limit = 10) =>
      tryPrisma(
        () =>
          prisma.lectureNoteImage.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: limit,
            select: {
              id: true,
              userId: true,
              fileName: true,
              mimeType: true,
              sizeBytes: true,
              width: true,
              height: true,
              storageKey: true,
              extractedText: true,
              status: true,
              model: true,
              createdAt: true,
            },
          }),
        () => fb.listRecentForUser(userId, limit),
      ),
    findImageById: (id, userId) =>
      tryPrisma(
        () =>
          prisma.lectureNoteImage.findFirst({
            where: { id, userId },
          }),
        () => fb.findImageById(id, userId),
      ),
  };
}
