import { describe, it, expect, vi } from "vitest";
import { createInMemoryPaymentLogStore } from "@/server/payment-logs";
import {
  cancelSabiPlusSubscription,
  handleRenewalFailureGrace,
  processPaymentRefund,
} from "@/server/payment-refunds";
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

async function createVerifiedMonthlyPayment(userId: string, email: string) {
  const store = createInMemoryPaymentStore({ users: [{ id: userId, email }] });
  const logStore = createInMemoryPaymentLogStore();
  const checkout = await startFlutterwaveCheckout(
    { planCode: "monthly" },
    {
      userId,
      env: TEST_ENV,
      store,
      logStore,
      fetchFn: async () =>
        new Response(
          JSON.stringify({ status: "success", data: { link: "https://checkout.flw/pay/ref" } }),
          { status: 200 },
        ),
    },
  );
  if (!checkout.ok) throw new Error("checkout failed");

  await verifyFlutterwavePayment(
    { txRef: checkout.txRef, transactionId: "554433" },
    {
      env: TEST_ENV,
      store,
      logStore,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            status: "success",
            data: {
              id: 554433,
              tx_ref: checkout.txRef,
              amount: 12000,
              currency: "NGN",
              status: "successful",
              payment_type: "card",
            },
          }),
          { status: 200 },
        ),
    },
  );
  return { store, logStore, txRef: checkout.txRef };
}

describe("F12 Refunds, Cancellation & 3-Day Grace Period", () => {
  it("processes partial refunds (reducing remaining duration) and full refunds (removing Plus immediately)", async () => {
    const { store, logStore, txRef } = await createVerifiedMonthlyPayment(
      "usr_ref_1",
      "refund1@unilag.edu.ng",
    );

    const providerFetch = vi.fn(
      async () => new Response(JSON.stringify({ status: "success" }), { status: 200 }),
    );
    const partial = await processPaymentRefund(
      { txRef, amountMinor: 600000, callProvider: true },
      { env: TEST_ENV, store, logStore, fetchFn: providerFetch },
    );
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.status).toBe("partially_refunded");
      expect(partial.refundedMinor).toBe(600000);
      expect(partial.remainingMinor).toBe(600000);
    }
    const statusAfterPartial = await store.getUserPlusStatus("usr_ref_1");
    expect(statusAfterPartial.active).toBe(true);
    const daysAfterHalfRefund =
      ((statusAfterPartial.plusExpiresAt?.getTime() ?? 0) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(daysAfterHalfRefund).toBeGreaterThan(14);
    expect(daysAfterHalfRefund).toBeLessThan(16);

    const tooMuch = await processPaymentRefund(
      { txRef, amountMinor: 700000, callProvider: false },
      { env: TEST_ENV, store, logStore },
    );
    expect(tooMuch.ok).toBe(false);

    const fullRemaining = await processPaymentRefund(
      { txRef, callProvider: false },
      { env: TEST_ENV, store, logStore },
    );
    expect(fullRemaining.ok).toBe(true);
    if (fullRemaining.ok) {
      expect(fullRemaining.status).toBe("refunded");
      expect(fullRemaining.remainingMinor).toBe(0);
    }
    const statusAfterFull = await store.getUserPlusStatus("usr_ref_1");
    expect(statusAfterFull.active).toBe(false);
    expect(statusAfterFull.tier).toBe("free");

    const events = (await logStore.listByTxRef(txRef)).map((e) => e.event);
    expect(events).toContain("refund.initiated");
    expect(events).toContain("refund.partial");
    expect(events).toContain("refund.full");
  });

  it("disables auto-renewal on cancellation, preserves access until endsAt, then moves to free plan", async () => {
    const { store, logStore, txRef } = await createVerifiedMonthlyPayment(
      "usr_cancel_1",
      "cancel1@unilag.edu.ng",
    );

    const cancelled = await cancelSabiPlusSubscription("usr_cancel_1", { store, logStore });
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.autoRenew).toBe(false);

    const activeBeforeEnd = await store.getUserPlusStatus("usr_cancel_1");
    expect(activeBeforeEnd.active).toBe(true);
    expect(activeBeforeEnd.tier).toBe("plus");
    expect(activeBeforeEnd.autoRenew).toBe(false);

    const dayAfterExpiry = new Date(cancelled.endsAt.getTime() + 60 * 1000);
    const afterExpiry = await store.getUserPlusStatus("usr_cancel_1", dayAfterExpiry);
    expect(afterExpiry.active).toBe(false);
    expect(afterExpiry.tier).toBe("free");
    expect(afterExpiry.inGracePeriod).toBe(false);

    const events = (await logStore.listByTxRef(txRef)).map((e) => e.event);
    expect(events).toContain("subscription.cancelled");
  });

  it("grants a 3-day grace period on renewal failure and moves user to the free plan after 3 days", async () => {
    const { store, logStore, txRef } = await createVerifiedMonthlyPayment(
      "usr_grace_1",
      "grace1@unilag.edu.ng",
    );

    const graceStart = new Date();
    const grace = await handleRenewalFailureGrace(
      { txRef },
      { now: graceStart, source: "webhook", store, logStore },
    );
    expect(grace.handled).toBe(true);
    expect(grace.graceEndsAt).toBeInstanceOf(Date);

    const day2 = new Date(graceStart.getTime() + 2 * 24 * 60 * 60 * 1000);
    const duringGrace = await store.getUserPlusStatus("usr_grace_1", day2);
    expect(duringGrace.active).toBe(true);
    expect(duringGrace.tier).toBe("grace");
    expect(duringGrace.inGracePeriod).toBe(true);

    const day4 = new Date(graceStart.getTime() + 4 * 24 * 60 * 60 * 1000);
    const afterGrace = await store.getUserPlusStatus("usr_grace_1", day4);
    expect(afterGrace.active).toBe(false);
    expect(afterGrace.tier).toBe("free");
    expect(afterGrace.inGracePeriod).toBe(false);

    const events = (await logStore.listByTxRef(txRef)).map((e) => e.event);
    expect(events).toContain("subscription.grace_started");
  });
});

