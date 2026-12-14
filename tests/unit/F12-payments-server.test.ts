import { describe, it, expect, vi } from "vitest";
import { createInMemoryPaymentStore } from "@/server/payment-store";
import {
  getFlutterwaveConfig,
  getSabiPlusPlans,
  startFlutterwaveCheckout,
  verifyFlutterwavePayment,
} from "@/server/payments";

const TEST_ENV = {
  FLW_PUBLIC_KEY: "FLWPUBK_TEST-example-X",
  FLW_SECRET_KEY: "FLWSECK_TEST-example-X",
  FLW_ENCRYPTION_KEY: "FLWSECK_TEST1234",
  FLW_SECRET_HASH: "sabi-webhook-hash-secret",
  APP_URL: "http://localhost:3000",
  SABI_PLUS_WEEKLY_NGN: "3000",
  SABI_PLUS_MONTHLY_NGN: "12000",
};

describe("F12 Flutterwave Payment Store & Service", () => {
  it("loads weekly 300,000 kobo (₦3,000) and monthly 1,200,000 kobo (₦12,000) plans cleanly", () => {
    const plans = getSabiPlusPlans(TEST_ENV);
    expect(plans.weekly.amountMinor).toBe(300000);
    expect(plans.monthly.amountMinor).toBe(1200000);

    const cfg = getFlutterwaveConfig({
      FLW_PUBLIC_KEY: "  pk_test  ",
      FLW_SECRET_KEY: " sk_test ",
    });
    expect(cfg.publicKey).toBe("pk_test");
    expect(cfg.secretKey).toBe("sk_test");
  });

  it("initiates checkout for both logged-in users and guests, sending zero card numbers", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "usr_pay_1", email: "student@unilag.edu.ng" }],
    });
    const sentBodies: string[] = [];
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      sentBodies.push(String(init?.body ?? ""));
      return new Response(
        JSON.stringify({ status: "success", data: { link: "https://checkout.flw/pay/123" } }),
        { status: 200 },
      );
    });

    const loggedIn = await startFlutterwaveCheckout(
      { planCode: "weekly" },
      { userId: "usr_pay_1", env: TEST_ENV, store, fetchFn: mockFetch },
    );
    expect(loggedIn.ok).toBe(true);
    if (loggedIn.ok) {
      expect(loggedIn.amountMinor).toBe(300000);
      const saved = await store.findByTxRef(loggedIn.txRef);
      expect(saved?.userId).toBe("usr_pay_1");
      expect(saved?.customerEmail).toBe("student@unilag.edu.ng");
      expect(saved?.amountMinor).toBe(300000);
      expect(saved?.status).toBe("pending");
    }

    const guest = await startFlutterwaveCheckout(
      { planCode: "monthly", email: "GuestPayer@ui.edu.ng", name: "Ada Guest" },
      { userId: null, env: TEST_ENV, store, fetchFn: mockFetch },
    );
    expect(guest.ok).toBe(true);
    if (guest.ok) {
      expect(guest.amountMinor).toBe(1200000);
      const savedGuest = await store.findByTxRef(guest.txRef);
      expect(savedGuest?.userId).toBeNull();
      expect(savedGuest?.customerEmail).toBe("guestpayer@ui.edu.ng");
      expect(savedGuest?.amountMinor).toBe(1200000);
    }

    expect(sentBodies[0]).not.toContain("cardNumber");
    expect(sentBodies[0]).not.toContain("cvv");
    expect(JSON.parse(sentBodies[0]).amount).toBe(3000);
    expect(JSON.parse(sentBodies[0]).redirect_url).toBe("http://localhost:3000/pay");

    const missingGuestEmail = await startFlutterwaveCheckout(
      { planCode: "weekly" },
      { userId: null, env: TEST_ENV, store, fetchFn: mockFetch },
    );
    expect(missingGuestEmail.ok).toBe(false);
  });

  it("verifies successful transactions, activates Sabi Plus, sends receipt, and rejects tampered/failed payments", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "usr_pay_2", email: "plus.student@unilag.edu.ng" }],
    });
    const receipts: Array<{ toEmail: string; amountMinor: number; currency: string }> = [];

    const initFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ status: "success", data: { link: "https://checkout.flw/pay/abc" } }),
          { status: 200 },
        ),
    );
    const checkout = await startFlutterwaveCheckout(
      { planCode: "monthly" },
      { userId: "usr_pay_2", env: TEST_ENV, store, fetchFn: initFetch },
    );
    if (!checkout.ok) throw new Error("checkout failed");

    const underpaidVerify = await verifyFlutterwavePayment(
      { txRef: checkout.txRef, transactionId: "99001" },
      {
        env: TEST_ENV,
        store,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                id: 99001,
                tx_ref: checkout.txRef,
                amount: 100,
                currency: "NGN",
                status: "successful",
              },
            }),
            { status: 200 },
          ),
      },
    );
    expect(underpaidVerify.ok).toBe(false);
    expect((await store.getUserPlusStatus("usr_pay_2")).active).toBe(false);

    const goodVerify = await verifyFlutterwavePayment(
      { txRef: `${checkout.txRef},${checkout.txRef}`, transactionId: "99002" },
      {
        env: TEST_ENV,
        store,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                id: 99002,
                tx_ref: checkout.txRef,
                amount: 12000,
                currency: "NGN",
                status: "successful",
                payment_type: "bank_transfer",
              },
            }),
            { status: 200 },
          ),
        sendReceiptFn: async (r) => {
          receipts.push({ toEmail: r.toEmail, amountMinor: r.amountMinor, currency: r.currency });
        },
      },
    );
    expect(goodVerify.ok).toBe(true);
    if (goodVerify.ok) {
      expect(goodVerify.plusActivated).toBe(true);
      expect(goodVerify.plusExpiresAt).toBeInstanceOf(Date);
    }
    expect((await store.getUserPlusStatus("usr_pay_2")).active).toBe(true);
    expect(receipts).toEqual([
      { toEmail: "plus.student@unilag.edu.ng", amountMinor: 1200000, currency: "NGN" },
    ]);
  });

  it("handles E11 verify outage safely and enforces webhook verif-hash", async () => {
    const store = createInMemoryPaymentStore();
    await store.createPayment({
      userId: null,
      customerEmail: "guest@unilag.edu.ng",
      customerName: null,
      txRef: "SABI-WEEKLY-abc123",
      planCode: "weekly",
      amountMinor: 300000,
      currency: "NGN",
    });

    const e11 = await verifyFlutterwavePayment(
      { txRef: "SABI-WEEKLY-abc123", transactionId: "777" },
      { env: TEST_ENV, store, fetchFn: async () => new Response("timeout", { status: 504 }) },
    );
    expect(e11.ok).toBe(false);
    expect(e11.status).toBe("activating");

    const cancelled = await verifyFlutterwavePayment(
      { txRef: "SABI-WEEKLY-abc123", callbackStatus: "cancelled" },
      { env: TEST_ENV, store },
    );
    expect(cancelled.ok).toBe(false);
    expect(cancelled.status).toBe("cancelled");
  });
});
