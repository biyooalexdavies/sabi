import { createHmac } from "node:crypto";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { GET, POST } from "@/app/api/payments/route";
import { GET as WEBHOOK_GET, POST as WEBHOOK_POST } from "@/app/api/payments/webhook/route";
import { clearRecordedLogs } from "@/server/logger";
import { clearRecordedTestMails, sendPaymentReceiptEmail } from "@/server/mailer";

const mockVerifyActiveSession = vi.fn();
const mockCheckAuthRateLimit = vi.fn();
const mockFindUserEmailById = vi.fn();
const mockGetUserPlusStatus = vi.fn();
const mockStartCheckout = vi.fn();
const mockVerifyPayment = vi.fn();
const mockProcessRefund = vi.fn();
const mockHandleRenewalGrace = vi.fn();

vi.mock("@/server/auth", () => ({
  verifyActiveSession: (...args: unknown[]) => mockVerifyActiveSession(...args),
}));

vi.mock("@/server/rate-limit", () => ({
  extractClientIp: () => "197.210.55.20",
  checkAuthRateLimit: (...args: unknown[]) => mockCheckAuthRateLimit(...args),
}));

vi.mock("@/server/payment-store", () => ({
  getDefaultPaymentStore: () => ({
    findUserEmailById: (...args: unknown[]) => mockFindUserEmailById(...args),
    getUserPlusStatus: (...args: unknown[]) => mockGetUserPlusStatus(...args),
  }),
}));

vi.mock("@/server/payments", () => ({
  getSabiPlusPlans: () => ({
    weekly: {
      code: "weekly",
      name: "Sabi Plus Weekly",
      amountMinor: 300000,
      currency: "NGN",
      durationDays: 7,
      billingLabel: "Weekly (7 days)",
    },
    monthly: {
      code: "monthly",
      name: "Sabi Plus Monthly",
      amountMinor: 1200000,
      currency: "NGN",
      durationDays: 30,
      billingLabel: "Monthly (30 days)",
    },
  }),
  getFlutterwaveConfig: () => ({ secretHash: process.env.FLW_SECRET_HASH || null }),
  startFlutterwaveCheckout: (...args: unknown[]) => mockStartCheckout(...args),
  verifyFlutterwavePayment: (...args: unknown[]) => mockVerifyPayment(...args),
}));

vi.mock("@/server/payment-refunds", () => ({
  toMinorUnits: (major: number) => Math.round(major * 100),
  processPaymentRefund: (...args: unknown[]) => mockProcessRefund(...args),
  handleRenewalFailureGrace: (...args: unknown[]) => mockHandleRenewalGrace(...args),
}));

describe("F12 /api/payments and /api/payments/webhook Routes", () => {
  beforeEach(() => {
    clearRecordedLogs();
    clearRecordedTestMails();
    vi.clearAllMocks();
    mockVerifyActiveSession.mockResolvedValue(null);
    mockCheckAuthRateLimit.mockResolvedValue({ allowed: true, remaining: 19 });
    mockGetUserPlusStatus.mockResolvedValue({ active: false, plusExpiresAt: null });
  });

  it("supports both non-logged-in guest checkout and logged-in user checkout via POST /api/payments", async () => {
    mockStartCheckout.mockResolvedValueOnce({
      ok: true,
      txRef: "SABI-WEEKLY-guest1",
      paymentUrl: "https://checkout.flw/guest1",
      amountMinor: 300000,
      currency: "NGN",
      planCode: "weekly",
    });

    const guestRes = await POST(
      new Request("http://localhost:3000/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode: "weekly", email: "guest@unilag.edu.ng" }),
      }),
    );
    expect(guestRes.status).toBe(200);
    expect(mockStartCheckout).toHaveBeenCalledWith(
      { planCode: "weekly", email: "guest@unilag.edu.ng" },
      { userId: null },
    );

    mockVerifyActiveSession.mockResolvedValueOnce("usr_logged_1");
    mockStartCheckout.mockResolvedValueOnce({
      ok: true,
      txRef: "SABI-MONTHLY-acct1",
      paymentUrl: "https://checkout.flw/acct1",
      amountMinor: 1200000,
      currency: "NGN",
      planCode: "monthly",
    });

    const authRes = await POST(
      new Request("http://localhost:3000/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "sabi_session=tok",
          "Idempotency-Key": "idem-route-key-1",
        },
        body: JSON.stringify({ planCode: "monthly" }),
      }),
    );
    expect(authRes.status).toBe(200);
    expect(mockStartCheckout).toHaveBeenLastCalledWith(
      { planCode: "monthly" },
      { userId: "usr_logged_1", idempotencyKey: "idem-route-key-1" },
    );

    mockStartCheckout.mockResolvedValueOnce({
      ok: false,
      conflict: true,
      error: "This payment attempt key was already used for a different plan or email.",
    });
    const conflictRes = await POST(
      new Request("http://localhost:3000/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "idem-route-key-1",
        },
        body: JSON.stringify({ planCode: "weekly", email: "other@ui.edu.ng" }),
      }),
    );
    expect(conflictRes.status).toBe(409);
  });

  it("returns plans for guests/accounts and verifies Flutterwave callbacks + E11 202 on GET /api/payments", async () => {
    mockVerifyActiveSession.mockResolvedValueOnce("usr_logged_1");
    mockFindUserEmailById.mockResolvedValueOnce("student@ui.edu.ng");
    const catalogRes = await GET(
      new Request("http://localhost:3000/api/payments", {
        headers: { cookie: "sabi_session=tok" },
      }),
    );
    expect(catalogRes.status).toBe(200);
    const catalog = (await catalogRes.json()) as {
      authenticated: boolean;
      accountEmail: string;
      plans: Array<{ amountMinor: number }>;
    };
    expect(catalog.authenticated).toBe(true);
    expect(catalog.accountEmail).toBe("student@ui.edu.ng");
    expect(catalog.plans.map((p) => p.amountMinor)).toEqual([300000, 1200000]);

    mockVerifyPayment.mockResolvedValueOnce({
      ok: false,
      status: "activating",
      error: "Payment received, activating shortly.",
    });
    const activating = await GET(
      new Request("http://localhost:3000/api/payments?tx_ref=SABI-WEEKLY-1&transaction_id=55"),
    );
    expect(activating.status).toBe(202);
  });

  it("verifies webhook signature and dispatches Sabi payment receipt emails via stub", async () => {
    process.env.FLW_SECRET_HASH = "test-webhook-hash";
    const bad = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "wrong" },
        body: JSON.stringify({ data: { id: 101, tx_ref: "SABI-WEEKLY-1" } }),
      }),
    );
    expect(bad.status).toBe(401);

    mockVerifyPayment.mockResolvedValueOnce({
      ok: true,
      status: "successful",
      alreadyVerified: false,
      payment: { txRef: "SABI-WEEKLY-1" },
      plusActivated: true,
      plusExpiresAt: new Date(),
    });
    const good = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "test-webhook-hash" },
        body: JSON.stringify({ data: { id: 101, tx_ref: "SABI-WEEKLY-1" } }),
      }),
    );
    expect(good.status).toBe(200);

    const receipt = await sendPaymentReceiptEmail({
      toEmail: "payer@unilag.edu.ng",
      planName: "Sabi Plus Weekly",
      amountMinor: 300000,
      currency: "NGN",
      txRef: "SABI-WEEKLY-1",
      paidAt: new Date("2026-12-10T00:00:00Z"),
    });
    expect(receipt.ok).toBe(true);
  });

  it("reports webhook readiness via GET, enforces schema/unconfigured guards, and retries on E11 outage", async () => {
    delete process.env.FLW_SECRET_HASH;
    const unconfiguredGet = await WEBHOOK_GET();
    expect(unconfiguredGet.status).toBe(200);
    expect(await unconfiguredGet.json()).toEqual({
      ok: true,
      endpoint: "/api/payments/webhook",
      configured: false,
    });

    const missingSecretPost = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "any" },
        body: JSON.stringify({ event: "charge.completed", data: { id: 10, tx_ref: "TX-1" } }),
      }),
    );
    expect(missingSecretPost.status).toBe(503);

    process.env.FLW_SECRET_HASH = "test-webhook-hash";
    const configuredGet = await WEBHOOK_GET();
    expect(await configuredGet.json()).toEqual({
      ok: true,
      endpoint: "/api/payments/webhook",
      configured: true,
    });

    const badSchema = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "test-webhook-hash" },
        body: JSON.stringify({ data: { tx_ref: "" } }),
      }),
    );
    expect(badSchema.status).toBe(400);

    const pingIgnored = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "test-webhook-hash" },
        body: JSON.stringify({ event: "webhook.ping", data: {} }),
      }),
    );
    expect(pingIgnored.status).toBe(200);
    expect(await pingIgnored.json()).toEqual({ ok: true, ignored: true });

    mockVerifyPayment.mockResolvedValueOnce({
      ok: false,
      status: "activating",
      error: "Payment received, activating shortly.",
    });
    const retryable = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "test-webhook-hash" },
        body: JSON.stringify({
          event: "charge.completed",
          data: { id: 505, tx_ref: "SABI-WEEKLY-505" },
        }),
      }),
    );
    expect(retryable.status).toBe(503);
  });

  it("verifies HMAC-SHA256 flutterwave-signature headers and rejects tampered or missing headers", async () => {
    process.env.FLW_SECRET_HASH = "test-webhook-hash";
    const payload = JSON.stringify({
      event: "charge.completed",
      data: { id: 901, tx_ref: "SABI-WEEKLY-hmac1" },
    });
    const validSig = createHmac("sha256", "test-webhook-hash")
      .update(payload, "utf8")
      .digest("base64");

    const missingHeaders = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      }),
    );
    expect(missingHeaders.status).toBe(401);

    const badSig = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "flutterwave-signature": "tampered" },
        body: payload,
      }),
    );
    expect(badSig.status).toBe(401);

    mockVerifyPayment.mockResolvedValueOnce({
      ok: true,
      status: "successful",
      alreadyVerified: false,
      payment: { txRef: "SABI-WEEKLY-hmac1" },
      plusActivated: true,
      plusExpiresAt: new Date(),
    });
    const goodHmac = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "flutterwave-signature": validSig },
        body: payload,
      }),
    );
    expect(goodHmac.status).toBe(200);
  });

  it("handles refund.completed and renewal charge.failed webhooks", async () => {
    process.env.FLW_SECRET_HASH = "test-webhook-hash";
    mockProcessRefund.mockResolvedValueOnce({
      ok: true,
      status: "partially_refunded",
      txRef: "SABI-MONTHLY-1",
      refundedMinor: 600000,
      remainingMinor: 600000,
      expiresAt: new Date(),
    });
    const refundRes = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "test-webhook-hash" },
        body: JSON.stringify({
          event: "refund.completed",
          data: { id: 707, tx_ref: "SABI-MONTHLY-1", amount: 6000, currency: "NGN" },
        }),
      }),
    );
    expect(refundRes.status).toBe(200);
    expect(mockProcessRefund).toHaveBeenCalledWith(
      { txRef: "SABI-MONTHLY-1", transactionId: "707", amountMinor: 600000, callProvider: false },
      { source: "webhook" },
    );

    mockHandleRenewalGrace.mockResolvedValueOnce({
      handled: true,
      graceEndsAt: new Date("2026-12-18T00:00:00Z"),
    });
    const graceRes = await WEBHOOK_POST(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", "verif-hash": "test-webhook-hash" },
        body: JSON.stringify({
          event: "charge.failed",
          data: { id: 808, tx_ref: "SABI-MONTHLY-2" },
        }),
      }),
    );
    expect(graceRes.status).toBe(200);
    const graceBody = (await graceRes.json()) as { status: string };
    expect(graceBody.status).toBe("grace");
  });
});
