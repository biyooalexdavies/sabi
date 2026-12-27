import { describe, expect, it } from "vitest";
import { GET as voiceGet, POST as voicePost } from "@/app/api/voice/transcribe/route";
import {
  VOICE_FREE_DAILY_LIMIT,
  VOICE_MAX_DURATION_SECONDS,
  VOICE_MAX_FILE_BYTES,
  VOICE_PAID_DAILY_LIMIT,
} from "@/server/limits";
import { createInMemoryPaymentStore } from "@/server/payment-store";
import {
  createInMemoryVoiceUsageStore,
  getVoiceQuotaStatus,
  normalizeAllowedAudioMimeType,
  transcribeVoiceRecording,
} from "@/server/voice";

describe("F15 Voice Recording & Server Gemini Transcription", () => {
  it("normalizes audio MIME types and rejects empty recordings", async () => {
    expect(normalizeAllowedAudioMimeType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAllowedAudioMimeType("video/mp4")).toBeNull();

    const usageStore = createInMemoryVoiceUsageStore();
    const paymentStore = createInMemoryPaymentStore();

    const emptyBytes = await transcribeVoiceRecording(
      { userId: "u1", mimeType: "audio/webm", bytes: new Uint8Array(0), durationSeconds: 2 },
      { usageStore, paymentStore, transcribeFn: async () => "Hello" },
    );
    expect(emptyBytes.ok).toBe(false);
    if (!emptyBytes.ok) expect(emptyBytes.code).toBe("empty_recording");

    const zeroDuration = await transcribeVoiceRecording(
      {
        userId: "u1",
        mimeType: "audio/webm",
        bytes: new Uint8Array([1, 2, 3]),
        durationSeconds: 0,
      },
      { usageStore, paymentStore, transcribeFn: async () => "Hello" },
    );
    expect(zeroDuration.ok).toBe(false);
    if (!zeroDuration.ok) expect(zeroDuration.code).toBe("empty_recording");

    const silentTranscript = await transcribeVoiceRecording(
      {
        userId: "u1",
        mimeType: "audio/webm",
        bytes: new Uint8Array([1, 2, 3]),
        durationSeconds: 3,
      },
      { usageStore, paymentStore, transcribeFn: async () => "   " },
    );
    expect(silentTranscript.ok).toBe(false);
    if (!silentTranscript.ok) expect(silentTranscript.code).toBe("empty_recording");
  });

  it("enforces 60s duration limit, 1MB size limit, and valid audio formats", async () => {
    const usageStore = createInMemoryVoiceUsageStore();
    const paymentStore = createInMemoryPaymentStore();

    const overDuration = await transcribeVoiceRecording(
      {
        userId: "u1",
        mimeType: "audio/webm",
        bytes: new Uint8Array([1, 2, 3]),
        durationSeconds: VOICE_MAX_DURATION_SECONDS + 1,
      },
      { usageStore, paymentStore, transcribeFn: async () => "Explain osmosis" },
    );
    expect(overDuration.ok).toBe(false);
    if (!overDuration.ok) expect(overDuration.code).toBe("duration_exceeded");

    const overSize = await transcribeVoiceRecording(
      {
        userId: "u1",
        mimeType: "audio/webm",
        bytes: new Uint8Array(VOICE_MAX_FILE_BYTES + 1),
        durationSeconds: 30,
      },
      { usageStore, paymentStore, transcribeFn: async () => "Explain osmosis" },
    );
    expect(overSize.ok).toBe(false);
    if (!overSize.ok) expect(overSize.code).toBe("too_large");

    const badFormat = await transcribeVoiceRecording(
      {
        userId: "u1",
        mimeType: "text/plain",
        bytes: new Uint8Array([1, 2, 3]),
        durationSeconds: 5,
      },
      { usageStore, paymentStore, transcribeFn: async () => "Explain osmosis" },
    );
    expect(badFormat.ok).toBe(false);
    if (!badFormat.ok) expect(badFormat.code).toBe("invalid_audio");
  });

  it("encodes audio as base64 for server-side Gemini transcription", async () => {
    const sample = Uint8Array.from([10, 20, 30, 40]);
    let seenBase64 = "";
    let seenMime = "";

    const result = await transcribeVoiceRecording(
      { userId: "u1", mimeType: "audio/webm;codecs=opus", bytes: sample, durationSeconds: 12 },
      {
        usageStore: createInMemoryVoiceUsageStore(),
        paymentStore: createInMemoryPaymentStore(),
        transcribeFn: async ({ base64, mimeType }) => {
          seenBase64 = base64;
          seenMime = mimeType;
          return "What is *osmosis* in plant cells?";
        },
      },
    );

    expect(seenBase64).toBe(Buffer.from(sample).toString("base64"));
    expect(seenMime).toBe("audio/webm");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.transcript).toBe("What is osmosis in plant cells?");
      expect(result.quota.usedToday).toBe(1);
    }
  });

  it("enforces 2 transcriptions/day for free users and 30/day for paid users", async () => {
    const usageStore = createInMemoryVoiceUsageStore();
    const paymentStore = createInMemoryPaymentStore({
      users: [
        { id: "free_v", email: "freev@uni.edu.ng" },
        { id: "paid_v", email: "paidv@uni.edu.ng" },
      ],
    });
    const now = new Date("2026-12-18T10:00:00.000Z");

    for (let i = 0; i < VOICE_FREE_DAILY_LIMIT; i += 1) {
      const okRes = await transcribeVoiceRecording(
        {
          userId: "free_v",
          mimeType: "audio/webm",
          bytes: new Uint8Array([1, 2]),
          durationSeconds: 4,
        },
        { now, usageStore, paymentStore, transcribeFn: async () => `Prompt ${i}` },
      );
      expect(okRes.ok).toBe(true);
    }

    let geminiCalled = false;
    const thirdFree = await transcribeVoiceRecording(
      {
        userId: "free_v",
        mimeType: "audio/webm",
        bytes: new Uint8Array([1, 2]),
        durationSeconds: 4,
      },
      {
        now,
        usageStore,
        paymentStore,
        transcribeFn: async () => {
          geminiCalled = true;
          return "Should not run";
        },
      },
    );
    expect(geminiCalled).toBe(false);
    expect(thirdFree.ok).toBe(false);
    if (!thirdFree.ok) expect(thirdFree.code).toBe("limit_reached");

    // Activate paid Sabi Plus for paid_v
    await paymentStore.createPayment({
      userId: "paid_v",
      customerEmail: "paidv@uni.edu.ng",
      customerName: "Paid Student",
      txRef: "SABI-WEEKLY-voicepaid",
      planCode: "weekly",
      amountMinor: 300000,
      currency: "NGN",
    });
    await paymentStore.claimPendingPaymentAsSuccessful("SABI-WEEKLY-voicepaid", {
      flwTransactionId: "8001",
      paymentType: "card",
      paidAt: now,
    });
    await paymentStore.activateUserPlus({
      txRef: "SABI-WEEKLY-voicepaid",
      userId: "paid_v",
      customerEmail: "paidv@uni.edu.ng",
      durationDays: 7,
      paidAt: now,
    });

    const paidQuota = await getVoiceQuotaStatus("paid_v", { now, usageStore, paymentStore });
    expect(paidQuota.tier).toBe("paid");
    expect(paidQuota.dailyLimit).toBe(VOICE_PAID_DAILY_LIMIT);

    for (let i = 0; i < VOICE_PAID_DAILY_LIMIT; i += 1) {
      const okPaid = await transcribeVoiceRecording(
        {
          userId: "paid_v",
          mimeType: "audio/webm",
          bytes: new Uint8Array([1, 2]),
          durationSeconds: 4,
        },
        { now, usageStore, paymentStore, transcribeFn: async () => `Paid ${i}` },
      );
      expect(okPaid.ok).toBe(true);
    }

    const thirtyFirstPaid = await transcribeVoiceRecording(
      {
        userId: "paid_v",
        mimeType: "audio/webm",
        bytes: new Uint8Array([1, 2]),
        durationSeconds: 4,
      },
      { now, usageStore, paymentStore, transcribeFn: async () => "Blocked 31st" },
    );
    expect(thirtyFirstPaid.ok).toBe(false);
    if (!thirtyFirstPaid.ok) expect(thirtyFirstPaid.code).toBe("limit_reached");
  });

  it("requires authentication on /api/voice/transcribe GET and POST", async () => {
    const resGet = await voiceGet(new Request("http://localhost/api/voice/transcribe"));
    expect(resGet.status).toBe(401);

    const resPost = await voicePost(
      new Request("http://localhost/api/voice/transcribe", { method: "POST" }),
    );
    expect(resPost.status).toBe(401);
  });
});
