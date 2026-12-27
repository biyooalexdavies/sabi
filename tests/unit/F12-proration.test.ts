import { describe, expect, it } from "vitest";
import { createInMemoryPaymentLogStore } from "@/server/payment-logs";
import {
  calculateCancelProration,
  calculateSubscriptionProration,
} from "@/server/payment-proration";
import { cancelSabiPlusSubscription } from "@/server/payment-refunds";
import { createInMemoryPaymentStore, getSabiPlusPlans } from "@/server/payment-store";
import { startFlutterwaveCheckout, verifyFlutterwavePayment } from "@/server/payments";

const TEST_ENV = {
  FLW_SECRET_KEY: "FLWSECK_TEST-proration",
  APP_URL: "http://localhost:3000",
  SABI_PLUS_WEEKLY_NGN: "3000",
  SABI_PLUS_MONTHLY_NGN: "12000",
};

const DAY_MS = 24 * 60 * 60 * 1000;

describe("F12 Subscription Proration (Subscribe, Upgrade, Downgrade, Cancel)", () => {
  it("charges full price with zero credit when just subscribing", () => {
    const plans = getSabiPlusPlans(TEST_ENV);
    const quote = calculateSubscriptionProration({
      activePayment: null,
      targetPlanCode: "weekly",
      plans,
    });
    expect(quote).toMatchObject({
      action: "subscribe",
      currentPlanCode: null,
      targetPlanCode: "weekly",
      creditMinor: 0,
      chargeMinor: 300000,
      grantedDays: 7,
    });
  });

  it("prorates upgrade from weekly to monthly and resets cycle on verification", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "user_up", email: "up@uni.edu.ng" }],
    });
    const logStore = createInMemoryPaymentLogStore();
    const now = new Date();
    const paidAt = new Date(now.getTime() - 3.5 * DAY_MS);

    await store.createPayment({
      userId: "user_up",
      customerEmail: "up@uni.edu.ng",
      customerName: "Ada",
      txRef: "SABI-WEEKLY-initial",
      planCode: "weekly",
      amountMinor: 300000,
      currency: "NGN",
    });
    await store.claimPendingPaymentAsSuccessful("SABI-WEEKLY-initial", {
      flwTransactionId: "1001",
      paymentType: "card",
      paidAt,
    });
    await store.activateUserPlus({
      txRef: "SABI-WEEKLY-initial",
      userId: "user_up",
      customerEmail: "up@uni.edu.ng",
      durationDays: 7,
      paidAt,
    });

    let gatewayAmountMajor = 0;
    const checkout = await startFlutterwaveCheckout(
      { planCode: "monthly" },
      {
        userId: "user_up",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async (_url, init) => {
          const body = JSON.parse(String(init?.body ?? "{}")) as { amount?: number };
          gatewayAmountMajor = body.amount ?? 0;
          return new Response(
            JSON.stringify({ status: "success", data: { link: "https://checkout.flw/up" } }),
            { status: 200 },
          );
        },
      },
    );

    expect(checkout.ok).toBe(true);
    if (!checkout.ok) return;
    expect(checkout.prorationAction).toBe("upgrade");
    expect(checkout.creditMinor).toBeGreaterThan(145000);
    expect(checkout.creditMinor).toBeLessThanOrEqual(155000);
    expect(checkout.amountMinor).toBe(1200000 - (checkout.creditMinor ?? 0));
    expect(gatewayAmountMajor).toBe(checkout.amountMinor / 100);

    const verified = await verifyFlutterwavePayment(
      { txRef: checkout.txRef, transactionId: "1002" },
      {
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                id: 1002,
                tx_ref: checkout.txRef,
                amount: gatewayAmountMajor,
                currency: "NGN",
                status: "successful",
                payment_type: "card",
              },
            }),
            { status: 200 },
          ),
      },
    );

    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.plusExpiresAt).not.toBeNull();
    const diffDays = ((verified.plusExpiresAt?.getTime() ?? 0) - Date.now()) / DAY_MS;
    expect(diffDays).toBeGreaterThan(29.5);
    expect(diffDays).toBeLessThan(30.5);

    const logs = await logStore.listByTxRef(checkout.txRef);
    expect(logs.some((l) => l.event === "subscription.upgraded")).toBe(true);
  });

  it("switches immediately at zero charge when downgrading monthly to weekly with remaining credit, or charges net difference near expiry", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "user_down", email: "down@uni.edu.ng" }],
    });
    const logStore = createInMemoryPaymentLogStore();
    const now = new Date();
    const paidAt = new Date(now.getTime() - 15 * DAY_MS);

    await store.createPayment({
      userId: "user_down",
      customerEmail: "down@uni.edu.ng",
      customerName: "Chidi",
      txRef: "SABI-MONTHLY-initial",
      planCode: "monthly",
      amountMinor: 1200000,
      currency: "NGN",
    });
    await store.claimPendingPaymentAsSuccessful("SABI-MONTHLY-initial", {
      flwTransactionId: "2001",
      paymentType: "card",
      paidAt,
    });
    await store.activateUserPlus({
      txRef: "SABI-MONTHLY-initial",
      userId: "user_down",
      customerEmail: "down@uni.edu.ng",
      durationDays: 30,
      paidAt,
    });

    let flwCalled = false;
    const downgrade = await startFlutterwaveCheckout(
      { planCode: "weekly" },
      {
        userId: "user_down",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () => {
          flwCalled = true;
          return new Response("unexpected", { status: 500 });
        },
      },
    );

    expect(flwCalled).toBe(false);
    expect(downgrade.ok).toBe(true);
    if (!downgrade.ok) return;
    expect(downgrade.proratedSwitch).toBe(true);
    expect(downgrade.amountMinor).toBe(0);
    expect(downgrade.prorationAction).toBe("downgrade");

    const updated = await store.findByTxRef("SABI-MONTHLY-initial");
    expect(updated?.planCode).toBe("weekly");
    const logs = await logStore.listByTxRef("SABI-MONTHLY-initial");
    expect(logs.some((l) => l.event === "subscription.downgraded")).toBe(true);

    // Near-expiry downgrade (1 day left on monthly -> ~400 NGN credit < 3000 NGN weekly)
    const plans = getSabiPlusPlans(TEST_ENV);
    const quoteNearEnd = calculateSubscriptionProration({
      activePayment: {
        ...updated!,
        planCode: "monthly",
        amountMinor: 1200000,
        refundedMinor: 0,
        expiresAt: new Date(now.getTime() + 1 * DAY_MS),
      },
      targetPlanCode: "weekly",
      plans,
      now,
    });
    expect(quoteNearEnd.action).toBe("downgrade");
    expect(quoteNearEnd.creditMinor).toBe(40000);
    expect(quoteNearEnd.chargeMinor).toBe(260000);
  });

  it("computes unused credit on cancel and supports optional prorated refund cancel", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "user_cancel", email: "cancel@uni.edu.ng" }],
    });
    const logStore = createInMemoryPaymentLogStore();
    const now = new Date("2026-12-16T12:00:00.000Z");
    const paidAt = new Date(now.getTime() - 15 * DAY_MS);

    await store.createPayment({
      userId: "user_cancel",
      customerEmail: "cancel@uni.edu.ng",
      customerName: "Tunde",
      txRef: "SABI-MONTHLY-cancel",
      planCode: "monthly",
      amountMinor: 1200000,
      currency: "NGN",
    });
    await store.claimPendingPaymentAsSuccessful("SABI-MONTHLY-cancel", {
      flwTransactionId: "3001",
      paymentType: "card",
      paidAt,
    });
    await store.activateUserPlus({
      txRef: "SABI-MONTHLY-cancel",
      userId: "user_cancel",
      customerEmail: "cancel@uni.edu.ng",
      durationDays: 30,
      paidAt,
    });

    const active = await store.findByTxRef("SABI-MONTHLY-cancel");
    const cancelQuote = calculateCancelProration({
      activePayment: active!,
      plans: getSabiPlusPlans(TEST_ENV),
      now,
    });
    expect(cancelQuote.unusedCreditMinor).toBe(600000);
    expect(cancelQuote.remainingDays).toBe(15);

    const endOfPeriod = await cancelSabiPlusSubscription("user_cancel", {
      now,
      env: TEST_ENV,
      store,
      logStore,
    });
    expect(endOfPeriod.ok).toBe(true);
    if (!endOfPeriod.ok) return;
    expect(endOfPeriod.unusedCreditMinor).toBe(600000);
    expect(endOfPeriod.remainingDays).toBe(15);

    const immediate = await cancelSabiPlusSubscription("user_cancel", {
      now,
      refundUnused: true,
      env: TEST_ENV,
      store,
      logStore,
    });
    expect(immediate.ok).toBe(true);
    if (!immediate.ok) return;
    expect(immediate.refundedMinor).toBe(600000);
    expect(
      (await store.getUserPlusStatus("user_cancel", new Date(now.getTime() + 1000))).active,
    ).toBe(false);
    const logs = await logStore.listByTxRef("SABI-MONTHLY-cancel");
    expect(logs.some((l) => l.event === "subscription.prorated_cancel")).toBe(true);
  });
});
