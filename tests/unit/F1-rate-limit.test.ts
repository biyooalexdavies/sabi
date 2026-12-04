import { describe, it, expect, beforeEach } from "vitest";
import {
  AUTH_RATE_LIMIT_POLICY,
  checkAuthRateLimit,
  createInMemoryRateLimitStore,
  extractClientIp,
  hashRateLimitKey,
  type RateLimitStore,
} from "@/server/rate-limit";
import { clearRecordedLogs, getRecordedLogs } from "@/server/logger";

describe("F1 IP-Based Auth Rate Limiting", () => {
  let store: RateLimitStore;

  beforeEach(() => {
    store = createInMemoryRateLimitStore();
    clearRecordedLogs();
  });

  it("enforces login (15/15m), signup (5/1h), forgot-password (5/15m), and reset-password (10/15m) per IP", async () => {
    const now = () => new Date("2026-12-05T00:00:00.000Z");
    const cases = [
      { action: "login" as const, max: 15, ip: "197.210.55.10" },
      { action: "signup" as const, max: 5, ip: "197.210.55.11" },
      { action: "forgot-password" as const, max: 5, ip: "197.210.55.12" },
      { action: "reset-password" as const, max: 10, ip: "197.210.55.13" },
    ];

    for (const item of cases) {
      expect(AUTH_RATE_LIMIT_POLICY[item.action].max).toBe(item.max);
      for (let i = 0; i < item.max; i++) {
        const decision = await checkAuthRateLimit(item.action, item.ip, { store, now });
        expect(decision.allowed).toBe(true);
      }
      const blocked = await checkAuthRateLimit(item.action, item.ip, { store, now });
      expect(blocked.allowed).toBe(false);
      if (!blocked.allowed) {
        expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
        expect(blocked.error).toContain("Too many attempts");
      }
    }

    const otherIpSignup = await checkAuthRateLimit("signup", "105.112.40.9", { store, now });
    expect(otherIpSignup.allowed).toBe(true);
  });

  it("resets the IP bucket automatically after the policy window expires", async () => {
    let currentTime = new Date("2026-12-05T00:00:00.000Z");
    const now = () => currentTime;
    const ip = "102.89.33.41";

    for (let i = 0; i < 5; i++) {
      expect((await checkAuthRateLimit("forgot-password", ip, { store, now })).allowed).toBe(true);
    }
    expect((await checkAuthRateLimit("forgot-password", ip, { store, now })).allowed).toBe(false);

    currentTime = new Date("2026-12-05T00:15:01.000Z");
    const afterExpiry = await checkAuthRateLimit("forgot-password", ip, { store, now });
    expect(afterExpiry.allowed).toBe(true);
  });

  it("extracts client IPs safely and stores/logs zero raw IP addresses (Q14)", async () => {
    const vercelHeaders = new Headers({
      "x-vercel-forwarded-for": "::ffff:197.210.70.12, 10.0.0.1",
      "x-forwarded-for": "1.2.3.4",
    });
    expect(extractClientIp(vercelHeaders)).toBe("197.210.70.12");

    const proxyHeaders = new Headers({ "x-forwarded-for": "105.112.19.8, 172.16.0.5" });
    expect(extractClientIp(proxyHeaders)).toBe("105.112.19.8");
    expect(extractClientIp(new Headers())).toBe("unknown");

    const plantedIp = "197.210.77.88";
    const keyHash = hashRateLimitKey("login", plantedIp);
    expect(keyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(keyHash).not.toContain(plantedIp);

    const now = () => new Date("2026-12-05T00:00:00.000Z");
    for (let i = 0; i <= 15; i++) {
      await checkAuthRateLimit("login", plantedIp, { store, now });
    }
    const serializedLogs = JSON.stringify(getRecordedLogs());
    expect(serializedLogs).toContain("auth.rate_limited");
    expect(serializedLogs).not.toContain(plantedIp);
  });
});
