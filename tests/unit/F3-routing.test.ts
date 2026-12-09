import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  DEFAULT_DEEPSEEK_LONG_MODEL,
  DEFAULT_FLASH_MODEL,
  EASY_QUESTION_MAX_WORDS,
  classifyQuestionComplexity,
  resolveAiRoute,
} from "@/config/ai";
import { runRoutedChat, streamRoutedChat, type RoutedChatStreamFrame } from "@/server/chat-router";
import { POST } from "@/app/api/chat/auto/route";

const mockVerifyActiveSession = vi.fn();
const mockRecordActivity = vi.fn();
const mockCheckAuthRateLimit = vi.fn();
const mockRunRoutedChat = vi.fn();
const mockStreamRoutedChat = vi.fn();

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

vi.mock("@/server/chat-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/chat-router")>();
  return {
    ...actual,
    runRoutedChat: (...args: unknown[]) =>
      mockRunRoutedChat.getMockImplementation()
        ? mockRunRoutedChat(...args)
        : actual.runRoutedChat(...(args as Parameters<typeof actual.runRoutedChat>)),
    streamRoutedChat: (...args: unknown[]) =>
      mockStreamRoutedChat.getMockImplementation()
        ? mockStreamRoutedChat(...args)
        : actual.streamRoutedChat(...(args as Parameters<typeof actual.streamRoutedChat>)),
  };
});

describe("F3 Complex -> DeepSeek / Easy -> Gemini Model Routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyActiveSession.mockResolvedValue("usr_route_1");
    mockCheckAuthRateLimit.mockResolvedValue({ allowed: true, remaining: 29 });
    mockRecordActivity.mockResolvedValue(undefined);
  });

  it("classifies easy questions at <=30 words and complex questions by words, mode, multi-part, or cues", () => {
    const thirtyWords = Array.from({ length: EASY_QUESTION_MAX_WORDS }, () => "word").join(" ");
    const thirtyOneWords = Array.from({ length: EASY_QUESTION_MAX_WORDS + 1 }, () => "word").join(
      " ",
    );

    expect(classifyQuestionComplexity({ mode: "ask", question: "What is GDP?" })).toBe("easy");
    expect(classifyQuestionComplexity({ mode: "ask", question: thirtyWords })).toBe("easy");
    expect(classifyQuestionComplexity({ mode: "ask", question: thirtyOneWords })).toBe("complex");
    expect(classifyQuestionComplexity({ mode: "research", question: "What is GDP?" })).toBe(
      "complex",
    );
    expect(
      classifyQuestionComplexity({
        mode: "ask",
        question: "What is inflation? How does CBN measure it?",
      }),
    ).toBe("complex");
    expect(
      classifyQuestionComplexity({
        mode: "ask",
        question: "Compare passive diffusion and active transport for 200L Biology.",
      }),
    ).toBe("complex");
  });

  it("routes easy questions to Gemini flash and complex questions to DeepSeek long with manual overrides", () => {
    const easyRoute = resolveAiRoute({ mode: "ask", question: "Define opportunity cost." }, {});
    expect(easyRoute.provider).toBe("gemini");
    expect(easyRoute.complexity).toBe("easy");
    expect(easyRoute.model).toBe(DEFAULT_FLASH_MODEL);

    const complexRoute = resolveAiRoute(
      { mode: "ask", question: "Compare fiscal policy and monetary policy in Nigeria." },
      {},
    );
    expect(complexRoute.provider).toBe("deepseek");
    expect(complexRoute.complexity).toBe("complex");
    expect(complexRoute.tier).toBe("long");
    expect(complexRoute.model).toBe(DEFAULT_DEEPSEEK_LONG_MODEL);

    const manualGemini = resolveAiRoute(
      { mode: "research", question: "Compare macroeconomic policies", routingMode: "gemini" },
      {},
    );
    expect(manualGemini.provider).toBe("gemini");
    expect(manualGemini.reason).toBe("Manual Gemini selection");

    const manualDeepSeek = resolveAiRoute(
      { mode: "ask", question: "What is GDP?", routingMode: "deepseek" },
      {},
    );
    expect(manualDeepSeek.provider).toBe("deepseek");
    expect(manualDeepSeek.reason).toBe("Manual DeepSeek selection");
  });

  it("runRoutedChat and streamRoutedChat delegate easy prompts to Gemini and complex prompts to DeepSeek", async () => {
    const called: string[] = [];

    const easyResult = await runRoutedChat(
      { userId: "usr_route_2", question: "Define scarcity", mode: "ask" },
      {
        runGeminiFn: async () => {
          called.push("gemini");
          return {
            ok: true,
            tier: "flash",
            text: "# Scarcity\n\nLimited resources.",
            confidenceLabel: "Not sure",
            sources: [],
            searchEntryPointHtml: null,
          };
        },
        runDeepSeekFn: async () => {
          called.push("deepseek");
          throw new Error("Should not call DeepSeek for easy question");
        },
      },
    );
    expect(easyResult.ok).toBe(true);
    if (easyResult.ok) {
      expect(easyResult.provider).toBe("gemini");
      expect(easyResult.complexity).toBe("easy");
    }

    const complexFrames: RoutedChatStreamFrame[] = [];
    for await (const frame of streamRoutedChat(
      {
        userId: "usr_route_2",
        question: "Derive the Keynesian multiplier step by step.",
        mode: "ask",
      },
      {
        streamDeepSeekFn: async function* (_input, tier) {
          called.push(`deepseek:${tier}`);
          yield { type: "delta", text: "# Keynesian Multiplier\n\n" };
          yield {
            type: "done",
            tier,
            confidenceLabel: "Not sure",
            sources: [],
            searchEntryPointHtml: null,
          };
        },
        streamGeminiFn: async function* () {
          called.push("gemini-wrong");
          throw new Error("Should not call Gemini for complex question");
        },
      },
    )) {
      complexFrames.push(frame);
    }

    expect(called).toEqual(["gemini", "deepseek:long"]);
    expect(complexFrames.map((f) => f.type)).toEqual(["routed", "delta", "done"]);
    const routedFrame = complexFrames[0];
    expect(routedFrame?.type).toBe("routed");
    if (routedFrame?.type === "routed") {
      expect(routedFrame.provider).toBe("deepseek");
      expect(routedFrame.complexity).toBe("complex");
      expect(routedFrame.model).toBe(DEFAULT_DEEPSEEK_LONG_MODEL);
    }
  });

  it("POST /api/chat/auto enforces auth, validation, JSON routing, and NDJSON routed streaming", async () => {
    mockVerifyActiveSession.mockResolvedValueOnce(null);
    const unauth = await POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=bad" },
        body: JSON.stringify({ question: "What is GDP?" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const tooLong = await POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "a".repeat(2001) }),
      }),
    );
    expect(tooLong.status).toBe(400);

    mockRunRoutedChat.mockResolvedValueOnce({
      ok: true,
      tier: "flash",
      provider: "gemini",
      complexity: "easy",
      model: DEFAULT_FLASH_MODEL,
      routeReason: "Short single-topic question",
      text: "# GDP\n\nGross Domestic Product.",
      confidenceLabel: "Not sure",
      sources: [],
      searchEntryPointHtml: null,
    });
    const okJson = await POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "What is GDP?" }),
      }),
    );
    expect(okJson.status).toBe(200);
    const body = (await okJson.json()) as { provider: string; complexity: string };
    expect(body.provider).toBe("gemini");
    expect(body.complexity).toBe("easy");

    async function* fakeRoutedStream() {
      yield {
        type: "routed",
        provider: "deepseek",
        complexity: "complex",
        tier: "long",
        model: DEFAULT_DEEPSEEK_LONG_MODEL,
        reason: "Analytical or multi-step prompt",
      };
      yield { type: "delta", text: "1. First step" };
      yield {
        type: "done",
        provider: "deepseek",
        complexity: "complex",
        tier: "long",
        model: DEFAULT_DEEPSEEK_LONG_MODEL,
        routeReason: "Analytical or multi-step prompt",
        confidenceLabel: "Not sure",
        sources: [],
        searchEntryPointHtml: null,
      };
    }
    mockStreamRoutedChat.mockImplementationOnce(() => fakeRoutedStream());

    const okStream = await POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({
          question: "Compare fiscal and monetary policies.",
          stream: true,
        }),
      }),
    );
    expect(okStream.status).toBe(200);
    const lines = (await okStream.text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { type: string; provider?: string });
    expect(lines.map((l) => l.type)).toEqual(["routed", "delta", "done"]);
    expect(lines[0]?.provider).toBe("deepseek");
  });

  it("auto mode falls back across providers when DeepSeek fails before streaming, while manual mode does not", async () => {
    const fallbackFrames: RoutedChatStreamFrame[] = [];
    for await (const frame of streamRoutedChat(
      { userId: "usr_fb_1", question: "Compare fiscal and monetary policies.", mode: "ask" },
      {
        streamDeepSeekFn: async function* () {
          yield {
            type: "error",
            error:
              "We could not generate an answer right now. Please retry; no Energy was charged.",
          };
        },
        streamGeminiFn: async function* () {
          yield { type: "delta", text: "# Policy Comparison\n\nFallback response." };
          yield {
            type: "done",
            tier: "flash",
            confidenceLabel: "Not sure",
            sources: [],
            searchEntryPointHtml: null,
          };
        },
      },
    )) {
      fallbackFrames.push(frame);
    }

    expect(fallbackFrames.map((f) => f.type)).toEqual(["routed", "routed", "delta", "done"]);
    expect(fallbackFrames[1]?.type === "routed" && fallbackFrames[1].provider).toBe("gemini");
    expect(fallbackFrames[3]?.type === "done" && fallbackFrames[3].provider).toBe("gemini");

    const manualNoFallback: RoutedChatStreamFrame[] = [];
    for await (const frame of streamRoutedChat(
      {
        userId: "usr_fb_2",
        question: "Compare fiscal policies.",
        mode: "ask",
        routingMode: "deepseek",
      },
      {
        streamDeepSeekFn: async function* () {
          yield {
            type: "error",
            error:
              "We could not generate an answer right now. Please retry; no Energy was charged.",
          };
        },
        streamGeminiFn: async function* () {
          yield { type: "delta", text: "Should not execute in manual deepseek mode" };
        },
      },
    )) {
      manualNoFallback.push(frame);
    }
    expect(manualNoFallback.map((f) => f.type)).toEqual(["routed", "error"]);
  });
});
