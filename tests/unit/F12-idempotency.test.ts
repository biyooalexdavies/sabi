import { describe, it, expect, vi } from "vitest";
import { createInMemoryPaymentLogStore } from "@/server/payment-logs";
import { createInMemoryPaymentStore } from "@/server/payment-store";
import { startFlutterwaveCheckout, verifyFlutterwavePayment } from "@/server/payments";

const TEST_ENV = {
  FLW_PUBLIC_KEY: "FLWPUBK_TEST-example-X",
  FLW_SECRET_KEY: "FLWSECK_TEST-example-X",
  FLW_ENCRYPTION_KEY: "FLWSECK_TEST1234",
  FLW_SECRET_HASH: "sabi-webhook-hash-secret",
  APP_URL: "http://localhost:3000",
  SABI_PLUS_WEEKLY_NGN: "3000",
  SABI_PLUS_MONTHLY_NGN: "12000",
};

describe("F12 Two-Layer Payment Idempotency", () => {
  it("Layer 1: reuses existing pending checkout via Idempotency-Key and rejects mismatched plan/email reuse", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "usr_idem_1", email: "idem1@unilag.edu.ng" }],
    });
    const logStore = createInMemoryPaymentLogStore();
    const fetchFn = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ status: "success", data: { link: "https://checkout.flw/pay/idem-1" } }),
          { status: 200 },
        ),
    );

    const first = await startFlutterwaveCheckout(
      { planCode: "weekly" },
      {
        userId: "usr_idem_1",
        idempotencyKey: "key-attempt-1001",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn,
      },
    );
    const replay = await startFlutterwaveCheckout(
      { planCode: "weekly" },
      {
        userId: "usr_idem_1",
        idempotencyKey: "key-attempt-1001",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn,
      },
    );

    expect(first.ok).toBe(true);
    expect(replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      expect(replay.txRef).toBe(first.txRef);
      expect(replay.paymentUrl).toBe(first.paymentUrl);
      expect(replay.idempotentReplay).toBe(true);
    }
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const mismatch = await startFlutterwaveCheckout(
      { planCode: "monthly" },
      {
        userId: "usr_idem_1",
        idempotencyKey: "key-attempt-1001",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn,
      },
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.conflict).toBe(true);
    }
  });

  it("Layer 1: reuses an active pending checkout within the 10-minute window even without an Idempotency-Key", async () => {
    const store = createInMemoryPaymentStore();
    const logStore = createInMemoryPaymentLogStore();
    const fetchFn = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "success",
            data: { link: "https://checkout.flw/pay/window-1" },
          }),
          { status: 200 },
        ),
    );

    const first = await startFlutterwaveCheckout(
      { planCode: "monthly", email: "guest.window@ui.edu.ng" },
      { userId: null, env: TEST_ENV, store, logStore, fetchFn },
    );
    const second = await startFlutterwaveCheckout(
      { planCode: "monthly", email: "guest.window@ui.edu.ng" },
      { userId: null, env: TEST_ENV, store, logStore, fetchFn },
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.txRef).toBe(first.txRef);
      expect(second.idempotentReplay).toBe(true);
    }
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("Layer 2: prevents double-crediting Plus duration and duplicate receipts when callback and webhook verify concurrently", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "usr_idem_2", email: "idem2@unilag.edu.ng" }],
    });
    const logStore = createInMemoryPaymentLogStore();
    const checkout = await startFlutterwaveCheckout(
      { planCode: "monthly" },
      {
        userId: "usr_idem_2",
        idempotencyKey: "key-attempt-2001",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: { link: "https://checkout.flw/pay/race-1" },
            }),
            { status: 200 },
          ),
      },
    );
    if (!checkout.ok) throw new Error("checkout failed");

    const receiptsSent: string[] = [];
    const verifyFetch = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return new Response(
        JSON.stringify({
          status: "success",
          data: {
            id: 991122,
            tx_ref: checkout.txRef,
            amount: 12000,
            currency: "NGN",
            status: "successful",
            payment_type: "card",
          },
        }),
        { status: 200 },
      );
    });

    const [callbackRes, webhookRes] = await Promise.all([
      verifyFlutterwavePayment(
        { txRef: checkout.txRef, transactionId: "991122" },
        {
          source: "verify_api",
          env: TEST_ENV,
          store,
          logStore,
          fetchFn: verifyFetch,
          sendReceiptFn: async (r) => {
            receiptsSent.push(r.txRef);
          },
        },
      ),
      verifyFlutterwavePayment(
        { txRef: checkout.txRef, transactionId: "991122" },
        {
          source: "webhook",
          env: TEST_ENV,
          store,
          logStore,
          fetchFn: verifyFetch,
          sendReceiptFn: async (r) => {
            receiptsSent.push(r.txRef);
          },
        },
      ),
    ]);

    expect(callbackRes.ok).toBe(true);
    expect(webhookRes.ok).toBe(true);
    if (callbackRes.ok && webhookRes.ok) {
      expect([callbackRes.alreadyVerified, webhookRes.alreadyVerified].sort()).toEqual([
        false,
        true,
      ]);
    }
    expect(receiptsSent).toHaveLength(1);

    const status = await store.getUserPlusStatus("usr_idem_2");
    expect(status.active).toBe(true);
    const daysGranted =
      ((status.plusExpiresAt?.getTime() ?? 0) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(daysGranted).toBeGreaterThan(29);
    expect(daysGranted).toBeLessThan(31);

    const events = (await logStore.listByTxRef(checkout.txRef)).map((entry) => entry.event);
    expect(events.filter((e) => e === "plus.activated")).toHaveLength(1);
    expect(events).toContain("verify.idempotent");
  });
});
