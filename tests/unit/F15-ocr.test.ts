import { describe, expect, it } from "vitest";
import { GET as ocrGet, POST as ocrPost } from "@/app/api/ocr/route";
import { GET as ocrImageGet } from "@/app/api/ocr/[id]/route";
import { computeTargetDimensions } from "@/app/dashboard/image-shrink";
import { OCR_FREE_DAILY_LIMIT, OCR_MAX_FILE_BYTES, OCR_PAID_DAILY_LIMIT } from "@/server/limits";
import { getOcrQuotaStatus, inspectImageDimensions, processLectureNoteOcr } from "@/server/ocr";
import { createInMemoryOcrStore } from "@/server/ocr-store";
import { createInMemoryPaymentStore } from "@/server/payment-store";

function makePngBytes(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(32);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

describe("F15 Lecture Note OCR (Formats, Shrinking, 24h Limits, DB Storage)", () => {
  it("parses PNG dimensions and scales browser dimensions to max 2000px width", () => {
    const png = makePngBytes(1600, 900);
    expect(inspectImageDimensions(png, "image/png")).toEqual({ width: 1600, height: 900 });
    expect(computeTargetDimensions(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(computeTargetDimensions(1200, 800)).toEqual({ width: 1200, height: 800 });
  });

  it("accepts PNG/WEBP/JPG, rejects unsupported formats, >2MB files, >2000px width, and failed scans", async () => {
    const ocrStore = createInMemoryOcrStore();
    const paymentStore = createInMemoryPaymentStore({
      users: [{ id: "u1", email: "u1@uni.edu.ng" }],
    });

    const badMime = await processLectureNoteOcr(
      {
        userId: "u1",
        fileName: "notes.pdf",
        mimeType: "application/pdf",
        bytes: makePngBytes(800, 600),
      },
      { ocrStore, paymentStore, extractFn: async () => "ok" },
    );
    expect(badMime.ok).toBe(false);
    if (!badMime.ok) expect(badMime.code).toBe("invalid_file");

    const oversized = await processLectureNoteOcr(
      {
        userId: "u1",
        fileName: "big.png",
        mimeType: "image/png",
        bytes: new Uint8Array(OCR_MAX_FILE_BYTES + 1),
      },
      { ocrStore, paymentStore, extractFn: async () => "ok" },
    );
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.code).toBe("too_large");

    const tooWide = await processLectureNoteOcr(
      {
        userId: "u1",
        fileName: "wide.png",
        mimeType: "image/png",
        bytes: makePngBytes(2001, 1000),
      },
      { ocrStore, paymentStore, extractFn: async () => "ok" },
    );
    expect(tooWide.ok).toBe(false);
    if (!tooWide.ok) expect(tooWide.code).toBe("width_exceeded");

    const scanRejected = await processLectureNoteOcr(
      { userId: "u1", fileName: "bad.png", mimeType: "image/png", bytes: makePngBytes(1000, 800) },
      { ocrStore, paymentStore, scanFn: async () => false, extractFn: async () => "ok" },
    );
    expect(scanRejected.ok).toBe(false);
    if (!scanRejected.ok) expect(scanRejected.code).toBe("scan_failed");
  });

  it("enforces 2 images per 24h for free users and 30 images per 24h for paid users, storing bytes in DB", async () => {
    const ocrStore = createInMemoryOcrStore();
    const paymentStore = createInMemoryPaymentStore({
      users: [
        { id: "free_u", email: "free@uni.edu.ng" },
        { id: "paid_u", email: "paid@uni.edu.ng" },
      ],
    });
    const now = new Date("2026-12-16T12:00:00.000Z");

    for (let i = 0; i < OCR_FREE_DAILY_LIMIT; i += 1) {
      const okRes = await processLectureNoteOcr(
        {
          userId: "free_u",
          fileName: `note-${i}.png`,
          mimeType: "image/png",
          bytes: makePngBytes(1200, 900),
        },
        { now, ocrStore, paymentStore, extractFn: async () => `Extracted note ${i}` },
      );
      expect(okRes.ok).toBe(true);
    }

    const thirdFree = await processLectureNoteOcr(
      {
        userId: "free_u",
        fileName: "note-3.png",
        mimeType: "image/png",
        bytes: makePngBytes(1200, 900),
      },
      { now, ocrStore, paymentStore, extractFn: async () => "blocked" },
    );
    expect(thirdFree.ok).toBe(false);
    if (!thirdFree.ok) expect(thirdFree.code).toBe("limit_reached");

    const storedList = await ocrStore.listRecentForUser("free_u");
    expect(storedList).toHaveLength(2);
    const fullRow = await ocrStore.findImageById(storedList[0]!.id, "free_u");
    expect(fullRow?.imageData.byteLength).toBe(32);

    // Activate paid Sabi Plus plan for paid_u
    await paymentStore.createPayment({
      userId: "paid_u",
      customerEmail: "paid@uni.edu.ng",
      customerName: "Paid Student",
      txRef: "SABI-WEEKLY-ocrpaid",
      planCode: "weekly",
      amountMinor: 300000,
      currency: "NGN",
    });
    await paymentStore.claimPendingPaymentAsSuccessful("SABI-WEEKLY-ocrpaid", {
      flwTransactionId: "7001",
      paymentType: "card",
      paidAt: now,
    });
    await paymentStore.activateUserPlus({
      txRef: "SABI-WEEKLY-ocrpaid",
      userId: "paid_u",
      customerEmail: "paid@uni.edu.ng",
      durationDays: 7,
      paidAt: now,
    });

    const paidQuota = await getOcrQuotaStatus("paid_u", { now, ocrStore, paymentStore });
    expect(paidQuota.tier).toBe("paid");
    expect(paidQuota.dailyLimit).toBe(OCR_PAID_DAILY_LIMIT);
    expect(paidQuota.remainingToday).toBe(30);
  });

  it("requires authentication on /api/ocr GET, POST, and /api/ocr/[id] GET", async () => {
    const resGet = await ocrGet(new Request("http://localhost/api/ocr"));
    expect(resGet.status).toBe(401);

    const resPost = await ocrPost(new Request("http://localhost/api/ocr", { method: "POST" }));
    expect(resPost.status).toBe(401);

    const resImg = await ocrImageGet(new Request("http://localhost/api/ocr/img_1"), {
      params: Promise.resolve({ id: "img_1" }),
    });
    expect(resImg.status).toBe(401);
  });
});
