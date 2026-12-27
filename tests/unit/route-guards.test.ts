import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as chatsGet } from "@/app/api/chats/route";
import { DELETE as threadDelete, GET as threadGet } from "@/app/api/chats/[threadId]/route";
import { GET as ocrImageGet } from "@/app/api/ocr/[id]/route";
import { GET as subGet, POST as subPost } from "@/app/api/payments/subscription/route";

const mockVerifyActiveSession = vi.fn();
const mockCheckAuthRateLimit = vi.fn();

vi.mock("@/server/auth", () => ({
  verifyActiveSession: (...args: unknown[]) => mockVerifyActiveSession(...args),
}));

vi.mock("@/server/rate-limit", () => ({
  extractClientIp: () => "197.210.55.99",
  checkAuthRateLimit: (...args: unknown[]) => mockCheckAuthRateLimit(...args),
}));

describe("API Route Rate Limits and Zod Param Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyActiveSession.mockResolvedValue("usr_guard_1");
    mockCheckAuthRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  it("enforces rate limiting on /api/payments/subscription GET and POST", async () => {
    mockCheckAuthRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 45,
      error: "Too many payment attempts.",
    });

    const resGet = await subGet(new Request("http://localhost/api/payments/subscription"));
    expect(resGet.status).toBe(429);
    expect(resGet.headers.get("Retry-After")).toBe("45");

    const resPost = await subPost(
      new Request("http://localhost/api/payments/subscription", { method: "POST" }),
    );
    expect(resPost.status).toBe(429);
  });

  it("enforces rate limiting on /api/chats and Zod + rate limiting on /api/chats/[threadId]", async () => {
    const badId = await threadGet(
      new Request("http://localhost/api/chats/bad%20id!", {
        headers: { cookie: "sabi_session=valid" },
      }),
      { params: Promise.resolve({ threadId: "bad id!" }) },
    );
    expect(badId.status).toBe(400);

    const badDelete = await threadDelete(
      new Request("http://localhost/api/chats/bad%20id!", {
        method: "DELETE",
        headers: { cookie: "sabi_session=valid" },
      }),
      { params: Promise.resolve({ threadId: "bad id!" }) },
    );
    expect(badDelete.status).toBe(400);

    mockCheckAuthRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 30,
      error: "Too many requests.",
    });
    expect((await chatsGet(new Request("http://localhost/api/chats"))).status).toBe(429);
    expect(
      (
        await threadGet(new Request("http://localhost/api/chats/thr_1"), {
          params: Promise.resolve({ threadId: "thr_1" }),
        })
      ).status,
    ).toBe(429);
  });

  it("enforces rate limiting and Zod ID validation on /api/ocr/[id]", async () => {
    const badImg = await ocrImageGet(
      new Request("http://localhost/api/ocr/bad$id", {
        headers: { cookie: "sabi_session=valid" },
      }),
      { params: Promise.resolve({ id: "bad$id" }) },
    );
    expect(badImg.status).toBe(400);

    mockCheckAuthRateLimit.mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 20,
      error: "Too many requests.",
    });
    const limited = await ocrImageGet(new Request("http://localhost/api/ocr/img_1"), {
      params: Promise.resolve({ id: "img_1" }),
    });
    expect(limited.status).toBe(429);
  });
});
