import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "@/app/api/chat/route";

const mockVerifyActiveSession = vi.fn();
const mockRecordActivity = vi.fn();
const mockCheckAuthRateLimit = vi.fn();
const mockRunSabiChat = vi.fn();
const mockStreamSabiChat = vi.fn();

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

vi.mock("@/server/chat", () => ({
  runSabiChat: (...args: unknown[]) => mockRunSabiChat(...args),
  streamSabiChat: (...args: unknown[]) => mockStreamSabiChat(...args),
}));

describe("POST /api/chat Route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockVerifyActiveSession.mockResolvedValue("usr_chat_route_1");
    mockCheckAuthRateLimit.mockResolvedValue({ allowed: true, remaining: 29 });
    mockRecordActivity.mockResolvedValue(undefined);
  });

  it("returns 401 when session cookie is missing or invalid", async () => {
    mockVerifyActiveSession.mockResolvedValueOnce(null);
    const res = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=bad" },
        body: JSON.stringify({ question: "What is GDP?" }),
      }),
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("log in");
  });

  it("enforces IP rate limit (429) and 2,000-char Zod validation (400)", async () => {
    mockCheckAuthRateLimit.mockResolvedValueOnce({
      allowed: false,
      retryAfterSeconds: 60,
      error: "Too many attempts from your current network. Please wait 1 minute and try again.",
    });

    const limited = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "What is inflation?" }),
      }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");

    const tooLong = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "a".repeat(2001) }),
      }),
    );
    expect(tooLong.status).toBe(400);
    const body = (await tooLong.json()) as { ok: boolean; error: string };
    expect(body.error).toContain("2000 characters");
  });

  it("returns JSON answer for authenticated requests and handles NDJSON streaming", async () => {
    mockRunSabiChat.mockResolvedValueOnce({
      ok: true,
      tier: "flash",
      text: "Inflation is a sustained rise in the general price level.",
      confidenceLabel: "Limited sources",
      sources: [
        {
          title: "CBN Econ Brief",
          url: "https://cbn.gov.ng/brief",
          domain: "cbn.gov.ng",
          label: "Verified publication",
          apaCitation: "cbn.gov.ng. (n.d.). CBN Econ Brief. https://cbn.gov.ng/brief",
        },
      ],
      searchEntryPointHtml: null,
    });

    const jsonRes = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "Define inflation", mode: "ask" }),
      }),
    );
    expect(jsonRes.status).toBe(200);
    expect(mockRecordActivity).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "usr_chat_route_1", action: "chat_question" }),
    );
    const jsonBody = (await jsonRes.json()) as {
      ok: boolean;
      confidenceLabel: string;
      text: string;
    };
    expect(jsonBody.ok).toBe(true);
    expect(jsonBody.confidenceLabel).toBe("Limited sources");

    async function* fakeStream() {
      yield { type: "delta", text: "Inflation " };
      yield {
        type: "done",
        tier: "long",
        confidenceLabel: "Not sure",
        sources: [],
        searchEntryPointHtml: null,
      };
    }
    mockStreamSabiChat.mockImplementationOnce(() => fakeStream());

    const streamRes = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "Research inflation", mode: "research", stream: true }),
      }),
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("Content-Type")).toContain("application/x-ndjson");
    const rawText = await streamRes.text();
    const lines = rawText
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { type: string });
    expect(lines.map((l) => l.type)).toEqual(["delta", "done"]);
  });

  it("returns 503 with E16 student-friendly message when Gemini is unavailable", async () => {
    mockRunSabiChat.mockResolvedValueOnce({
      ok: false,
      error: "We could not generate an answer right now. Please retry; no Energy was charged.",
    });

    const outage = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: "sabi_session=tok" },
        body: JSON.stringify({ question: "What is fiscal policy?" }),
      }),
    );
    expect(outage.status).toBe(503);
    const body = (await outage.json()) as { ok: boolean; error: string };
    expect(body.error).toContain("no Energy was charged");
  });
});
