import { describe, expect, it } from "vitest";
import { GET as cronGet, POST as cronPost } from "@/app/api/cron/reconcile-payments/route";
import { createInMemoryPaymentLogStore } from "@/server/payment-logs";
import { reconcileFlutterwavePayments } from "@/server/payment-reconcile";
import { createInMemoryPaymentStore } from "@/server/payment-store";

const TEST_ENV = {
  FLW_SECRET_KEY: "FLWSECK_TEST-reconcile",
  SABI_PLUS_WEEKLY_NGN: "3000",
  SABI_PLUS_MONTHLY_NGN: "12000",
};

describe("F12 48h Flutterwave payment reconciliation", () => {
  it("creates missing payments, activates Sabi Plus, and logs every fix", async () => {
    const store = createInMemoryPaymentStore({
      users: [{ id: "user_1", email: "ada@uni.edu.ng" }],
    });
    const logStore = createInMemoryPaymentLogStore();
    const now = new Date("2026-12-15T12:00:00.000Z");

    const fetchFn = async () =>
      new Response(
        JSON.stringify({
          status: "success",
          meta: { page_info: { total: 1, current_page: 1, total_pages: 1 } },
          data: [
            {
              id: 9001,
              tx_ref: "SABI-WEEKLY-missing1",
              amount: 3000,
              currency: "NGN",
              status: "successful",
              payment_type: "card",
              created_at: "2026-12-15T08:00:00.000Z",
              customer: { email: "ada@uni.edu.ng", name: "Ada" },
              meta: { planCode: "weekly", userId: "user_1" },
            },
          ],
        }),
        { status: 200 },
      );

    const result = await reconcileFlutterwavePayments({
      now,
      env: TEST_ENV,
      store,
      logStore,
      fetchFn,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.missingCreated).toBe(1);
    expect(result.statusFixed).toBe(0);
    expect(result.fixes[0]).toMatchObject({
      kind: "missing_created",
      txRef: "SABI-WEEKLY-missing1",
      previousStatus: null,
      nextStatus: "successful",
    });

    const saved = await store.findByTxRef("SABI-WEEKLY-missing1");
    expect(saved?.status).toBe("successful");
    expect(saved?.amountMinor).toBe(300000);
    expect(saved?.flwTransactionId).toBe("9001");

    const plus = await store.getUserPlusStatus("user_1", now);
    expect(plus.active).toBe(true);

    const logs = await logStore.listByTxRef("SABI-WEEKLY-missing1");
    expect(logs).toHaveLength(1);
    expect(logs[0]?.event).toBe("reconcile.missing_created");
    expect(logs[0]?.source).toBe("cron");
  });

  it("fixes wrong statuses, protects refunded rows, and paginates Flutterwave results", async () => {
    const store = createInMemoryPaymentStore({
      users: [
        { id: "user_a", email: "a@uni.edu.ng" },
        { id: "user_b", email: "b@uni.edu.ng" },
      ],
    });
    const logStore = createInMemoryPaymentLogStore();
    const now = new Date("2026-12-15T12:00:00.000Z");

    await store.createPayment({
      userId: "user_a",
      customerEmail: "a@uni.edu.ng",
      customerName: "Student A",
      txRef: "SABI-WEEKLY-pending1",
      planCode: "weekly",
      amountMinor: 300000,
      currency: "NGN",
    });

    await store.createPayment({
      userId: "user_b",
      customerEmail: "b@uni.edu.ng",
      customerName: "Student B",
      txRef: "SABI-MONTHLY-refunded1",
      planCode: "monthly",
      amountMinor: 1200000,
      currency: "NGN",
    });
    await store.updatePayment("SABI-MONTHLY-refunded1", {
      status: "refunded",
      flwTransactionId: "9003",
      refundedMinor: 1200000,
    });

    await store.createPayment({
      userId: null,
      customerEmail: "c@uni.edu.ng",
      customerName: null,
      txRef: "SABI-WEEKLY-pending2",
      planCode: "weekly",
      amountMinor: 300000,
      currency: "NGN",
    });

    const requestedUrls: string[] = [];
    const fetchFn = async (url: string) => {
      requestedUrls.push(url);
      if (url.includes("page=1")) {
        return new Response(
          JSON.stringify({
            status: "success",
            meta: { page_info: { total: 3, current_page: 1, total_pages: 2 } },
            data: [
              {
                id: 9002,
                tx_ref: "SABI-WEEKLY-pending1",
                amount: 3000,
                currency: "NGN",
                status: "successful",
                payment_type: "bank_transfer",
                created_at: "2026-12-14T15:00:00.000Z",
              },
              {
                id: 9003,
                tx_ref: "SABI-MONTHLY-refunded1",
                amount: 12000,
                currency: "NGN",
                status: "successful",
                created_at: "2026-12-14T16:00:00.000Z",
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          status: "success",
          meta: { page_info: { total: 3, current_page: 2, total_pages: 2 } },
          data: [
            {
              id: 9004,
              tx_ref: "SABI-WEEKLY-pending2",
              amount: 3000,
              currency: "NGN",
              status: "failed",
              created_at: "2026-12-14T17:00:00.000Z",
            },
          ],
        }),
        { status: 200 },
      );
    };

    const result = await reconcileFlutterwavePayments({
      now,
      env: TEST_ENV,
      store,
      logStore,
      fetchFn,
    });

    expect(requestedUrls).toHaveLength(2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.scanned).toBe(3);
    expect(result.statusFixed).toBe(2);
    expect(result.unchanged).toBe(1);

    const fixedSuccess = await store.findByTxRef("SABI-WEEKLY-pending1");
    expect(fixedSuccess?.status).toBe("successful");
    expect((await store.getUserPlusStatus("user_a", now)).active).toBe(true);

    const keptRefunded = await store.findByTxRef("SABI-MONTHLY-refunded1");
    expect(keptRefunded?.status).toBe("refunded");

    const fixedFailed = await store.findByTxRef("SABI-WEEKLY-pending2");
    expect(fixedFailed?.status).toBe("failed");

    const logs1 = await logStore.listByTxRef("SABI-WEEKLY-pending1");
    const logs2 = await logStore.listByTxRef("SABI-WEEKLY-pending2");
    expect(logs1[0]?.event).toBe("reconcile.status_fixed");
    expect(logs2[0]?.event).toBe("reconcile.status_fixed");
  });

  it("returns ok:false when FLW_SECRET_KEY is missing or provider fails", async () => {
    const store = createInMemoryPaymentStore();
    const logStore = createInMemoryPaymentLogStore();

    const missingKey = await reconcileFlutterwavePayments({
      env: {},
      store,
      logStore,
    });
    expect(missingKey.ok).toBe(false);

    const providerFail = await reconcileFlutterwavePayments({
      env: TEST_ENV,
      store,
      logStore,
      fetchFn: async () => new Response("error", { status: 500 }),
    });
    expect(providerFail.ok).toBe(false);
  });

  it("enforces CRON_SECRET bearer authentication on /api/cron/reconcile-payments", async () => {
    const prevCronSecret = process.env.CRON_SECRET;
    const prevFlwKey = process.env.FLW_SECRET_KEY;
    try {
      delete process.env.CRON_SECRET;
      const unconfigured = await cronGet(
        new Request("http://localhost/api/cron/reconcile-payments"),
      );
      expect(unconfigured.status).toBe(503);

      process.env.CRON_SECRET = "super-secret-cron-token";
      const unauthorized = await cronPost(
        new Request("http://localhost/api/cron/reconcile-payments", {
          method: "POST",
          headers: { authorization: "Bearer wrong-token" },
        }),
      );
      expect(unauthorized.status).toBe(401);

      delete process.env.FLW_SECRET_KEY;
      const authorizedNoFlw = await cronGet(
        new Request("http://localhost/api/cron/reconcile-payments", {
          headers: { authorization: "Bearer super-secret-cron-token" },
        }),
      );
      expect(authorizedNoFlw.status).toBe(502);
    } finally {
      if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevCronSecret;
      if (prevFlwKey === undefined) delete process.env.FLW_SECRET_KEY;
      else process.env.FLW_SECRET_KEY = prevFlwKey;
    }
  });
});
