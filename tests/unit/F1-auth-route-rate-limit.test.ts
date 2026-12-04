import { describe, it, expect, beforeEach, vi } from "vitest";
import { GET, POST } from "@/app/api/auth/route";

vi.mock("@/server/db", () => ({
  getPrismaClient: () => null,
}));

function createAuthRequest(
  action: string,
  ip: string,
  extra: Record<string, string> = {},
): Request {
  return new Request("http://localhost:3000/api/auth", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify({ action, ...extra }),
  });
}

describe("F1 /api/auth HTTP Rate Limiting", () => {
  beforeEach(() => {
    delete process.env.SABI_DISABLE_RATE_LIMIT;
  });

  it("returns HTTP 429 with Retry-After and Q13 message after 5 signup requests from one IP", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 5; i++) {
      const res = await POST(
        createAuthRequest("signup", ip, { email: "bad-email", password: "short" }),
      );
      expect(res.status).toBe(400);
    }

    const limited = await POST(
      createAuthRequest("signup", ip, { email: "bad-email", password: "short" }),
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    const body = (await limited.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("Too many attempts");
  });

  it("rate-limits reset-password after 10 attempts while keeping logout exempt", async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 10; i++) {
      const res = await POST(
        createAuthRequest("reset-password", ip, {
          email: "student@unilag.edu.ng",
          token: "invalid-token",
        }),
      );
      expect(res.status).toBe(400);
    }

    const limitedReset = await POST(
      createAuthRequest("reset-password", ip, {
        email: "student@unilag.edu.ng",
        token: "invalid-token",
      }),
    );
    expect(limitedReset.status).toBe(429);

    const logoutRes = await POST(createAuthRequest("logout", ip));
    expect(logoutRes.status).toBe(200);
  });

  it("rate-limits GET session-check requests beyond 60 per minute per IP", async () => {
    const ip = `192.0.2.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 60; i++) {
      const res = await GET(
        new Request("http://localhost:3000/api/auth", { headers: { "x-forwarded-for": ip } }),
      );
      expect(res.status).toBe(200);
    }

    const limitedGet = await GET(
      new Request("http://localhost:3000/api/auth", { headers: { "x-forwarded-for": ip } }),
    );
    expect(limitedGet.status).toBe(429);
    expect(Number(limitedGet.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
