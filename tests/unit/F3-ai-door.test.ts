import { describe, it, expect, beforeEach } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { generateGroundedAnswer, type ApprovedAiPayload } from "@/server/ai-door";
import { clearRecordedLogs, getRecordedLogs } from "@/server/logger";

describe("F3 Q12 AI Door Privacy and Routing", () => {
  beforeEach(() => {
    clearRecordedLogs();
  });

  it("Q12 Q14 strips planted PII fields, redacts inline email/phone, and logs zero planted values", async () => {
    const recordedPayloads: ApprovedAiPayload[] = [];
    const plantedName = "Chiamaka Obi Planted Name";
    const plantedEmail = "chiamaka.planted@unilag.edu.ng";
    const plantedPhone = "+2348099988777";
    const questionEmail = "tunde.fake@ui.edu.ng";
    const questionPhone = "08012345678";

    const res = await generateGroundedAnswer(
      {
        userId: "usr_planted_1",
        studentName: plantedName,
        email: plantedEmail,
        phone: plantedPhone,
        level: "200L",
        department: `Economics (${questionEmail})`,
        question: `Explain opportunity cost and send notes to ${questionEmail} or ${questionPhone}`,
        mode: "ask",
      },
      {
        env: { GEMINI_API_KEY: "test-key" },
        generateContentFn: async (payload) => {
          recordedPayloads.push(payload);
          return {
            text: "Opportunity cost is the next best alternative forgone.",
          } as GenerateContentResponse;
        },
      },
    );

    expect(res.ok).toBe(true);
    expect(recordedPayloads).toHaveLength(1);
    const outgoing = recordedPayloads[0]!;
    expect(Object.keys(outgoing).sort()).toEqual(["config", "contents", "model"]);

    const serializedPayload = JSON.stringify(outgoing);
    for (const planted of [plantedName, plantedEmail, plantedPhone, questionEmail, questionPhone]) {
      expect(serializedPayload).not.toContain(planted);
    }
    expect(outgoing.contents).toContain("[redacted-email]");
    expect(outgoing.contents).toContain("[redacted-phone]");

    const serializedLogs = JSON.stringify(getRecordedLogs());
    for (const planted of [plantedName, plantedEmail, plantedPhone, questionEmail, questionPhone]) {
      expect(serializedLogs).not.toContain(planted);
    }
  });

  it("F3 F13 routes ask mode to flash model and research mode to long model with Search grounding", async () => {
    const seenModels: string[] = [];
    const fakeResponse = {
      text: "Grounded answer text",
      candidates: [
        {
          groundingMetadata: {
            webSearchQueries: ["opportunity cost nigerian economy"],
            groundingChunks: [{ web: { uri: "https://example.edu.ng/econ", title: "Econ Notes" } }],
          },
        },
      ],
    } as unknown as GenerateContentResponse;

    const askRes = await generateGroundedAnswer(
      { userId: "usr_2", question: "What is inflation?", mode: "ask" },
      {
        env: {
          GEMINI_API_KEY: "test-key",
          GEMINI_MODEL_FLASH: "gemini-3.6-flash",
          GEMINI_MODEL_LONG: "gemini-3.8-flash",
        },
        generateContentFn: async (payload) => {
          seenModels.push(payload.model);
          expect(payload.config.tools).toEqual([{ googleSearch: {} }]);
          return fakeResponse;
        },
      },
    );

    const researchRes = await generateGroundedAnswer(
      { userId: "usr_2", question: "Narrow Nigerian inflation thesis topic", mode: "research" },
      {
        env: {
          GEMINI_API_KEY: "test-key",
          GEMINI_MODEL_FLASH: "gemini-3.6-flash",
          GEMINI_MODEL_LONG: "gemini-3.8-flash",
        },
        generateContentFn: async (payload) => {
          seenModels.push(payload.model);
          return fakeResponse;
        },
      },
    );

    expect(seenModels).toEqual(["gemini-3.6-flash", "gemini-3.8-flash"]);
    expect(askRes.ok && askRes.sources).toEqual([
      { title: "Econ Notes", url: "https://example.edu.ng/econ" },
    ]);
    expect(researchRes.ok && researchRes.searchQueries).toEqual([
      "opportunity cost nigerian economy",
    ]);
  });

  it("Q13 E16 returns student-friendly errors on over-limit, missing API key, or provider outage", async () => {
    const overLimit = await generateGroundedAnswer({
      userId: "usr_3",
      question: "a".repeat(2001),
    });
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) expect(overLimit.error).toContain("2000 characters");

    const noKey = await generateGroundedAnswer(
      { userId: "usr_3", question: "What is GDP?" },
      { env: {} },
    );
    expect(noKey.ok).toBe(false);
    if (!noKey.ok) expect(noKey.error).toContain("unavailable");

    const outage = await generateGroundedAnswer(
      { userId: "usr_3", question: "What is GDP?" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        generateContentFn: async () => {
          throw new Error("ECONNRESET stack trace internal secret");
        },
      },
    );
    expect(outage.ok).toBe(false);
    if (!outage.ok) {
      expect(outage.error).toContain("no Energy was charged");
      expect(outage.error).not.toContain("ECONNRESET");
    }
  });
});
