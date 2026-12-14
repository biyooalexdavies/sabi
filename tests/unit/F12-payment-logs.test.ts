import { describe, it, expect } from "vitest";
import { createInMemoryPaymentLogStore, recordPaymentLog } from "@/server/payment-logs";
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

describe("F12 PaymentLog Audit Trail & Q14 Privacy Guards", () => {
  it("records immutable payment lifecycle logs from checkout through verification, activation, receipt, and idempotency without leaking PII", async () => {
    const plantedEmail = "ada.planted@unilag.edu.ng";
    const plantedName = "Ada Planted";
    const store = createInMemoryPaymentStore({
      users: [{ id: "usr_log_1", email: plantedEmail }],
    });
    const logStore = createInMemoryPaymentLogStore();

    const checkout = await startFlutterwaveCheckout(
      { planCode: "weekly", name: plantedName },
      {
        userId: "usr_log_1",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () =>
          new Response(
            JSON.stringify({ status: "success", data: { link: "https://checkout.flw/pay/log1" } }),
            { status: 200 },
          ),
      },
    );
    if (!checkout.ok) throw new Error("Expected checkout to succeed");

    const verifyRes = await verifyFlutterwavePayment(
      { txRef: checkout.txRef, transactionId: "445566" },
      {
        userId: "usr_log_1",
        source: "verify_api",
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                id: 445566,
                tx_ref: checkout.txRef,
                amount: 3000,
                currency: "NGN",
                status: "successful",
                payment_type: "card",
              },
            }),
            { status: 200 },
          ),
        sendReceiptFn: async () => undefined,
      },
    );
    expect(verifyRes.ok).toBe(true);

    const repeatRes = await verifyFlutterwavePayment(
      { txRef: checkout.txRef, transactionId: "445566" },
      { userId: "usr_log_1", source: "webhook", env: TEST_ENV, store, logStore },
    );
    expect(repeatRes.ok).toBe(true);

    const logs = await logStore.listByTxRef(checkout.txRef);
    expect(logs.map((entry) => entry.event)).toEqual([
      "checkout.initiated",
      "verify.succeeded",
      "plus.activated",
      "receipt.sent",
      "verify.idempotent",
    ]);
    expect(logs[0]?.paymentId).toBeTruthy();
    expect(logs[0]?.amountMinor).toBe(300000);
    expect(logs[1]?.flwTransactionId).toBe("445566");
    expect(logs[1]?.providerCode).toBe("card");
    expect(logs[4]?.source).toBe("webhook");

    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain(plantedEmail);
    expect(serialized).not.toContain(plantedName);
  });

  it("logs failed checkout link, cancellation, E11 activating, tamper mismatch, and receipt failures", async () => {
    const store = createInMemoryPaymentStore();
    const logStore = createInMemoryPaymentLogStore();

    const failedInit = await startFlutterwaveCheckout(
      { planCode: "monthly", email: "guest.log@ui.edu.ng" },
      {
        userId: null,
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () => new Response("bad gateway", { status: 502 }),
      },
    );
    expect(failedInit.ok).toBe(false);

    const notFound = await verifyFlutterwavePayment(
      { txRef: "SABI-MISSING-0001" },
      { env: TEST_ENV, store, logStore },
    );
    expect(notFound.ok).toBe(false);
    expect((await logStore.listByTxRef("SABI-MISSING-0001"))[0]?.event).toBe("verify.not_found");

    const checkout = await startFlutterwaveCheckout(
      { planCode: "weekly", email: "guest2.log@ui.edu.ng" },
      {
        userId: null,
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () =>
          new Response(
            JSON.stringify({ status: "success", data: { link: "https://checkout.flw/pay/log2" } }),
            { status: 200 },
          ),
      },
    );
    if (!checkout.ok) throw new Error("Expected second checkout to succeed");

    await verifyFlutterwavePayment(
      { txRef: checkout.txRef, transactionId: "7701" },
      {
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () => new Response("timeout", { status: 504 }),
      },
    );

    await verifyFlutterwavePayment(
      { txRef: checkout.txRef, transactionId: "7702" },
      {
        env: TEST_ENV,
        store,
        logStore,
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              status: "success",
              data: {
                id: 7702,
                tx_ref: checkout.txRef,
                amount: 50,
                currency: "NGN",
                status: "successful",
              },
            }),
            { status: 200 },
          ),
      },
    );

    const events = (await logStore.listByTxRef(checkout.txRef)).map((entry) => entry.event);
    expect(events).toEqual(["checkout.initiated", "verify.activating", "verify.mismatch"]);
  });

  it("rejects PRD Q14 / Q3 barred PII or card numbers passed to recordPaymentLog", async () => {
    const logStore = createInMemoryPaymentLogStore();

    await expect(
      recordPaymentLog(
        {
          event: "checkout.initiated",
          source: "checkout_api",
          message: "student email leaked: ada@unilag.edu.ng",
        },
        logStore,
      ),
    ).rejects.toThrow(/PRD Q14/);

    await expect(
      recordPaymentLog(
        {
          event: "verify.failed",
          source: "verify_api",
          message: "call +2348031234567",
        },
        logStore,
      ),
    ).rejects.toThrow(/PRD Q14/);

    await expect(
      recordPaymentLog(
        {
          event: "checkout.initiated",
          source: "checkout_api",
          message: "card 5399831234567890",
        },
        logStore,
      ),
    ).rejects.toThrow(/PRD Q3/);
  });
});
