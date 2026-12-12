import { describe, it, expect, beforeEach, vi } from "vitest";
import { createInMemoryChatStore } from "@/server/chat-store";

const sharedChatStore = createInMemoryChatStore();
const mockVerifyActiveSession = vi.fn();
const mockRecordActivity = vi.fn();
const mockCheckAuthRateLimit = vi.fn();
const mockStreamRoutedChat = vi.fn();
const mockRunRoutedChat = vi.fn();
const mockRunDeepSeekChat = vi.fn();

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

vi.mock("@/server/chat-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/chat-store")>();
  return {
    ...actual,
    getDefaultChatStore: () => sharedChatStore,
  };
});

vi.mock("@/server/chat-router", () => ({
  streamRoutedChat: (...args: unknown[]) => mockStreamRoutedChat(...args),
  runRoutedChat: (...args: unknown[]) => mockRunRoutedChat(...args),
}));

vi.mock("@/server/deepseek-door", () => ({
  runDeepSeekChat: (...args: unknown[]) => mockRunDeepSeekChat(...args),
  streamDeepSeekChat: vi.fn(),
}));

import { POST as AUTO_POST } from "@/app/api/chat/auto/route";
import { POST as DEEPSEEK_POST } from "@/app/api/chat/deepseek/route";

describe("F7 Automatic Chat Route Persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyActiveSession.mockResolvedValue("usr_persist_routes_1");
    mockCheckAuthRateLimit.mockResolvedValue({ allowed: true, remaining: 25 });
    mockRecordActivity.mockResolvedValue(undefined);
  });

  it("persists streamed routed chats on completion, emits threadId, and skips failed streams", async () => {
    async function* completedStream() {
      yield {
        type: "routed",
        provider: "deepseek",
        complexity: "complex",
        tier: "flash",
        model: "deepseek-chat",
        reason: "Needs multi-step synthesis",
        classifiedBy: "ai",
        classifierModel: "gemini-3.1-flash-lite",
      };
      yield { type: "delta", text: "Macroeconomics studies " };
      yield { type: "delta", text: "aggregate output and inflation." };
      yield {
        type: "done",
        provider: "deepseek",
        complexity: "complex",
        tier: "flash",
        model: "deepseek-chat",
        routeReason: "Needs multi-step synthesis",
        classifiedBy: "ai",
        classifierModel: "gemini-3.1-flash-lite",
        confidenceLabel: "Limited sources",
        sources: [],
        searchEntryPointHtml: null,
      };
    }
    mockStreamRoutedChat.mockImplementationOnce(() => completedStream());

    const streamRes = await AUTO_POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=ok" },
        body: JSON.stringify({
          question: "Compare monetary and fiscal policy in Nigeria",
          mode: "ask",
          routingMode: "auto",
          stream: true,
        }),
      }),
    );
    expect(streamRes.status).toBe(200);
    const frames = (await streamRes.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { type: string; threadId?: string });
    const doneFrame = frames.find((f) => f.type === "done");
    expect(doneFrame?.threadId).toBeTruthy();

    const detail = await sharedChatStore.getThread(doneFrame!.threadId!, "usr_persist_routes_1");
    expect(detail?.messages).toHaveLength(2);
    expect(detail?.messages[1]?.content).toBe(
      "Macroeconomics studies aggregate output and inflation.",
    );
    expect(detail?.messages[1]?.provider).toBe("deepseek");

    async function* failedStream() {
      yield { type: "error", error: "Temporary failure" };
    }
    mockStreamRoutedChat.mockImplementationOnce(() => failedStream());

    const failRes = await AUTO_POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=ok" },
        body: JSON.stringify({ question: "Should not be stored", mode: "ask", stream: true }),
      }),
    );
    await failRes.text();
    const listAfterFail = await sharedChatStore.listThreads("usr_persist_routes_1");
    expect(listAfterFail).toHaveLength(1);
  });

  it("appends follow-up JSON answers onto the provided threadId", async () => {
    mockRunRoutedChat.mockResolvedValueOnce({
      ok: true,
      tier: "flash",
      text: "Supply curve slopes upward.",
      confidenceLabel: "Not sure",
      sources: [],
      searchEntryPointHtml: null,
      provider: "gemini",
      complexity: "easy",
      model: "gemini-3.6-flash",
      routeReason: "Basic concept",
      classifiedBy: "ai",
      classifierModel: "gemini-3.1-flash-lite",
    });

    const firstRes = await AUTO_POST(
      new Request("http://localhost:3000/api/chat/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=ok" },
        body: JSON.stringify({ question: "What is supply curve?" }),
      }),
    );
    const firstBody = (await firstRes.json()) as { ok: boolean; threadId: string };
    expect(firstBody.ok).toBe(true);
    expect(firstBody.threadId).toBeTruthy();

    mockRunDeepSeekChat.mockResolvedValueOnce({
      ok: true,
      tier: "long",
      text: "Shifts happen when input costs or technology change.",
      confidenceLabel: "Not sure",
      sources: [],
      searchEntryPointHtml: null,
    });

    const followUpRes = await DEEPSEEK_POST(
      new Request("http://localhost:3000/api/chat/deepseek", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=ok" },
        body: JSON.stringify({
          question: "What causes it to shift?",
          threadId: firstBody.threadId,
        }),
      }),
    );
    const followUpBody = (await followUpRes.json()) as { ok: boolean; threadId: string };
    expect(followUpBody.threadId).toBe(firstBody.threadId);

    const thread = await sharedChatStore.getThread(firstBody.threadId, "usr_persist_routes_1");
    expect(thread?.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });
});
