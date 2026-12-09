import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  DEFAULT_DEEPSEEK_BASE_URL,
  DEFAULT_DEEPSEEK_FLASH_MODEL,
  DEFAULT_DEEPSEEK_LONG_MODEL,
  getDeepSeekConfig,
  getDeepSeekModelForTier,
  requireDeepSeekApiKey,
} from "@/config/ai";
import { buildApprovedGeminiPayload } from "@/server/ai-door";
import {
  buildApprovedDeepSeekPayload,
  runDeepSeekChat,
  streamDeepSeekChat,
  type ApprovedDeepSeekPayload,
} from "@/server/deepseek-door";
import type { ChatStreamFrame } from "@/server/chat";
import { clearRecordedLogs, getRecordedLogs } from "@/server/logger";
import { POST } from "@/app/api/chat/deepseek/route";

const mockVerifyActiveSession = vi.fn();
const mockRecordActivity = vi.fn();
const mockCheckAuthRateLimit = vi.fn();
const mockCreateCompletion = vi.fn();

vi.mock("@/server/auth", () => ({
  verifyActiveSession: (...args: unknown[]) => mockVerifyActiveSession(...args),
  getDefaultUserStore: () => ({
    recordActivity: (...args: unknown[]) => mockRecordActivity(...args),
  }),
}));

vi.mock("@/server/rate-limit", () => ({
  extractClientIp: () => "197.210.55.20",
  checkAuthRateLimit: (...args: unknown[]) => mockCheckAuthRateLimit(...args),
}));

vi.mock("openai", () => ({
  default: vi.fn().mockImplementation(() => ({
    chat: {
      completions: {
        create: (...args: unknown[]) => mockCreateCompletion(...args),
      },
    },
  })),
}));

describe("F3 DeepSeek Config, Q12 Door, and /api/chat/deepseek Route", () => {
  beforeEach(() => {
    clearRecordedLogs();
    vi.clearAllMocks();
    mockVerifyActiveSession.mockResolvedValue("usr_ds_route_1");
    mockCheckAuthRateLimit.mockResolvedValue({ allowed: true, remaining: 29 });
    mockRecordActivity.mockResolvedValue(undefined);
  });

  it("loads DeepSeek base URL, API key, and flash/long models without breaking Gemini config", () => {
    const defaults = getDeepSeekConfig({});
    expect(defaults.apiKey).toBeNull();
    expect(defaults.baseUrl).toBe(DEFAULT_DEEPSEEK_BASE_URL);
    expect(defaults.models.flash).toBe(DEFAULT_DEEPSEEK_FLASH_MODEL);
    expect(defaults.models.long).toBe(DEFAULT_DEEPSEEK_LONG_MODEL);
    expect(() => requireDeepSeekApiKey({})).toThrow("not configured");

    expect(getDeepSeekModelForTier("long", { DEEPSEEK_MODEL_LONG: "deepseek-v4-pro" })).toBe(
      "deepseek-v4-pro",
    );

    const sharedInput = {
      userId: "usr_parity_1",
      question: "Explain osmosis in plant cells",
      mode: "ask" as const,
      level: "200L" as const,
      department: "Botany",
    };
    const geminiPayload = buildApprovedGeminiPayload(sharedInput).payload;
    const deepSeekPayload = buildApprovedDeepSeekPayload(sharedInput).payload;
    expect(deepSeekPayload.messages[0]?.content).toBe(geminiPayload.config.systemInstruction);
    expect(deepSeekPayload.messages[1]?.content).toBe(geminiPayload.contents);
  });

  it("Q12 Q14 strips planted PII fields, redacts inline email/phone, and logs zero planted values", async () => {
    const payloads: ApprovedDeepSeekPayload[] = [];
    const plantedName = "Adaeze Nwosu Planted";
    const plantedEmail = "adaeze.planted@ui.edu.ng";
    const plantedPhone = "+2348011223344";
    const inlineEmail = "classrep@unilag.edu.ng";
    const inlinePhone = "08099887766";

    const res = await runDeepSeekChat(
      {
        userId: "usr_ds_1",
        studentName: plantedName,
        email: plantedEmail,
        phone: plantedPhone,
        level: "300L",
        department: `Accounting (${inlineEmail})`,
        question: `Explain depreciation* — email ${inlineEmail} or ${inlinePhone}`,
        mode: "ask",
      },
      {
        env: { DEEPSEEK_API_KEY: "ds-test-key" },
        createCompletionFn: async (payload) => {
          payloads.push(payload);
          return "# Depreciation\n\n**Depreciation** — reduces asset value.";
        },
      },
    );

    expect(res.ok).toBe(true);
    expect(payloads).toHaveLength(1);
    const sent = payloads[0]!;
    expect(Object.keys(sent).sort()).toEqual(["messages", "model"]);

    const serialized = JSON.stringify(sent);
    for (const planted of [plantedName, plantedEmail, plantedPhone, inlineEmail, inlinePhone]) {
      expect(serialized).not.toContain(planted);
    }
    const serializedLogs = JSON.stringify(getRecordedLogs());
    for (const planted of [plantedName, plantedEmail, plantedPhone, inlineEmail, inlinePhone]) {
      expect(serializedLogs).not.toContain(planted);
    }
    if (res.ok) {
      expect(res.text).not.toContain("*");
      expect(res.text).not.toContain("\u2014");
      expect(res.confidenceLabel).toBe("Not sure");
      expect(res.sources).toEqual([]);
    }
  });

  it("F3 falls back from research long model to flash and returns Q13 outage message on failure", async () => {
    const seenModels: string[] = [];
    const fallbackRes = await runDeepSeekChat(
      { userId: "usr_ds_2", question: "Narrow project topic", mode: "research" },
      {
        env: {
          DEEPSEEK_API_KEY: "ds-test-key",
          DEEPSEEK_MODEL_FLASH: "deepseek-flash",
          DEEPSEEK_MODEL_LONG: "deepseek-v4-pro",
        },
        createCompletionFn: async (payload) => {
          seenModels.push(payload.model);
          if (payload.model === "deepseek-v4-pro") throw new Error("503 overloaded");
          return "# Topic Outline\n\n## Focus\n\n1. Choose one Nigerian industry.";
        },
      },
    );
    expect(seenModels).toEqual(["deepseek-v4-pro", "deepseek-flash"]);
    expect(fallbackRes.ok).toBe(true);
    if (fallbackRes.ok) expect(fallbackRes.tier).toBe("flash");

    const frames: ChatStreamFrame[] = [];
    async function* fakeStream() {
      yield "# Scarcity\n\n";
      yield "Scarcity* means limited resources.";
    }
    for await (const frame of streamDeepSeekChat(
      { userId: "usr_ds_3", question: "Define scarcity" },
      { env: { DEEPSEEK_API_KEY: "ds-test-key" }, createStreamFn: () => fakeStream() },
    )) {
      frames.push(frame);
    }
    expect(frames.map((f) => f.type)).toEqual(["delta", "delta", "done"]);

    const outage = await runDeepSeekChat(
      { userId: "usr_ds_4", question: "What is inflation?" },
      {
        env: { DEEPSEEK_API_KEY: "ds-test-key" },
        createCompletionFn: async () => {
          throw new Error("internal secret socket error");
        },
      },
    );
    expect(outage.ok).toBe(false);
    if (!outage.ok) {
      expect(outage.error).toContain("no Energy was charged");
      expect(outage.error).not.toContain("socket");
    }
  });

  it("POST /api/chat/deepseek handles auth 401, over-limit 400, JSON 200, and NDJSON streaming", async () => {
    mockVerifyActiveSession.mockResolvedValueOnce(null);
    const unauth = await POST(
      new Request("http://localhost:3000/api/chat/deepseek", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=bad" },
        body: JSON.stringify({ question: "What is GDP?" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const tooLong = await POST(
      new Request("http://localhost:3000/api/chat/deepseek", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "a".repeat(2001) }),
      }),
    );
    expect(tooLong.status).toBe(400);

    process.env.DEEPSEEK_API_KEY = "ds-route-test-key";
    mockCreateCompletion.mockResolvedValueOnce({
      choices: [{ message: { content: "# GDP\n\nGross Domestic Product measures output." } }],
    });
    const okJson = await POST(
      new Request("http://localhost:3000/api/chat/deepseek", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "What is GDP?", mode: "ask" }),
      }),
    );
    expect(okJson.status).toBe(200);
    const jsonData = (await okJson.json()) as { ok: boolean; text: string };
    expect(jsonData.ok).toBe(true);
    expect(jsonData.text).toContain("Gross Domestic Product");

    async function* fakeSdkStream() {
      yield { choices: [{ delta: { content: "# Inflation\n\n" } }] };
      yield { choices: [{ delta: { content: "Prices rise over time." } }] };
    }
    mockCreateCompletion.mockResolvedValueOnce(fakeSdkStream());
    const okStream = await POST(
      new Request("http://localhost:3000/api/chat/deepseek", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "Explain inflation", stream: true }),
      }),
    );
    expect(okStream.status).toBe(200);
    expect(okStream.headers.get("Content-Type")).toContain("application/x-ndjson");
    const lines = (await okStream.text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { type: string });
    expect(lines.map((l) => l.type)).toEqual(["delta", "delta", "done"]);
  });
});
