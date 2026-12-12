import { describe, it, expect, beforeEach, vi } from "vitest";
import { createInMemoryChatStore, deriveThreadTitle } from "@/server/chat-store";

const mockVerifyActiveSession = vi.fn();
const sharedStore = createInMemoryChatStore();

vi.mock("@/server/auth", () => ({
  verifyActiveSession: (...args: unknown[]) => mockVerifyActiveSession(...args),
}));

vi.mock("@/server/chat-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/chat-store")>();
  return {
    ...actual,
    getDefaultChatStore: () => sharedStore,
  };
});

import { GET as LIST_CHATS } from "@/app/api/chats/route";
import { GET as GET_CHAT, DELETE as DELETE_CHAT } from "@/app/api/chats/[threadId]/route";

describe("F7 Chat Store & History APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyActiveSession.mockResolvedValue(null);
  });

  it("derives clean thread titles and persists multi-turn exchanges with provider metadata", async () => {
    const store = createInMemoryChatStore();
    expect(deriveThreadTitle("  What   is   osmosis?  ")).toBe("What is osmosis?");
    expect(deriveThreadTitle("a".repeat(120)).endsWith("...")).toBe(true);

    const first = await store.saveExchange({
      userId: "usr_chat_1",
      question: "What is osmosis in plant cells?",
      answer: "Osmosis is the net movement of water molecules across a semi-permeable membrane.",
      mode: "ask",
      provider: "gemini",
      model: "gemini-3.6-flash",
      complexity: "easy",
      classifiedBy: "ai",
      classifierModel: "gemini-3.1-flash-lite",
      routeReason: "Simple biological definition",
      confidenceLabel: "Verified",
      sources: [
        {
          title: "Plant Physiology",
          url: "https://example.edu/plant-phys",
          domain: "example.edu",
          label: "Verified publication",
          apaCitation: "Author. (2024). Plant Physiology.",
        },
      ],
    });

    const second = await store.saveExchange({
      userId: "usr_chat_1",
      threadId: first.threadId,
      question: "How does plasmolysis happen?",
      answer: "Plasmolysis occurs when a plant cell loses water in a hypertonic solution.",
      mode: "ask",
      provider: "deepseek",
      model: "deepseek-chat",
      complexity: "complex",
      classifiedBy: "ai",
      classifierModel: "gemini-3.1-flash-lite",
      routeReason: "Causal multi-step mechanism",
      confidenceLabel: "Limited sources",
    });

    expect(second.threadId).toBe(first.threadId);
    const list = await store.listThreads("usr_chat_1");
    expect(list).toHaveLength(1);
    expect(list[0]?.messageCount).toBe(4);
    expect(list[0]?.lastProvider).toBe("deepseek");
    expect(list[0]?.lastModel).toBe("deepseek-chat");

    const detail = await store.getThread(first.threadId, "usr_chat_1");
    expect(detail?.messages).toHaveLength(4);
    expect(detail?.messages[1]?.sources).toHaveLength(1);
  });

  it("enforces 90-day retention, user ownership isolation, and immediate soft deletion", async () => {
    const store = createInMemoryChatStore();
    const saved = await store.saveExchange({
      userId: "usr_owner",
      question: "Explain Keynesian multiplier",
      answer: "The multiplier measures how fiscal spending amplifies GDP.",
      mode: "ask",
      provider: "deepseek",
      model: "deepseek-chat",
    });

    // Ownership isolation: another user cannot read, append to, or delete usr_owner's thread
    expect(await store.getThread(saved.threadId, "usr_stranger")).toBeNull();
    expect(await store.softDeleteThread(saved.threadId, "usr_stranger")).toBe(false);

    const hijackAttempt = await store.saveExchange({
      userId: "usr_stranger",
      threadId: saved.threadId,
      question: "Stranger follow-up",
      answer: "Isolated thread answer",
      mode: "ask",
      provider: "gemini",
      model: "gemini-3.6-flash",
    });
    expect(hijackAttempt.threadId).not.toBe(saved.threadId);

    // 90-day cutoff excludes threads older than 90 days
    const future91Days = new Date(Date.now() + 91 * 24 * 60 * 60 * 1000);
    expect(await store.listThreads("usr_owner", { now: future91Days })).toHaveLength(0);
    expect(await store.getThread(saved.threadId, "usr_owner", { now: future91Days })).toBeNull();

    // Soft deletion hides immediately from lists and detail lookups
    expect(await store.softDeleteThread(saved.threadId, "usr_owner")).toBe(true);
    expect(await store.listThreads("usr_owner")).toHaveLength(0);
    expect(await store.getThread(saved.threadId, "usr_owner")).toBeNull();
  });

  it("requires auth on /api/chats endpoints and supports list, get, and delete", async () => {
    const unauth = await LIST_CHATS(new Request("http://localhost:3000/api/chats"));
    expect(unauth.status).toBe(401);

    const saved = await sharedStore.saveExchange({
      userId: "usr_route_api_1",
      question: "Define elasticity of demand",
      answer: "Elasticity measures quantity responsiveness to price changes.",
      mode: "ask",
      provider: "gemini",
      model: "gemini-3.6-flash",
    });

    mockVerifyActiveSession.mockResolvedValue("usr_route_api_1");
    const listRes = await LIST_CHATS(
      new Request("http://localhost:3000/api/chats", { headers: { cookie: "sabi_session=ok" } }),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { ok: boolean; threads: Array<{ id: string }> };
    expect(listBody.threads.map((t) => t.id)).toContain(saved.threadId);

    const detailRes = await GET_CHAT(
      new Request(`http://localhost:3000/api/chats/${saved.threadId}`, {
        headers: { cookie: "sabi_session=ok" },
      }),
      { params: Promise.resolve({ threadId: saved.threadId }) },
    );
    expect(detailRes.status).toBe(200);

    const delRes = await DELETE_CHAT(
      new Request(`http://localhost:3000/api/chats/${saved.threadId}`, {
        method: "DELETE",
        headers: { cookie: "sabi_session=ok" },
      }),
      { params: Promise.resolve({ threadId: saved.threadId }) },
    );
    expect(delRes.status).toBe(200);

    const afterDel = await GET_CHAT(
      new Request(`http://localhost:3000/api/chats/${saved.threadId}`, {
        headers: { cookie: "sabi_session=ok" },
      }),
      { params: Promise.resolve({ threadId: saved.threadId }) },
    );
    expect(afterDel.status).toBe(404);
  });
});
