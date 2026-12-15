import { NextResponse } from "next/server";
import { z } from "zod";
import { logEvent } from "@/server/logger";
import { sendPaymentReceiptEmail } from "@/server/mailer";
import { recordPaymentLog } from "@/server/payment-logs";
import {
  handleRenewalFailureGrace,
  processPaymentRefund,
  toMinorUnits,
} from "@/server/payment-refunds";
import { getFlutterwaveConfig, verifyFlutterwavePayment } from "@/server/payments";
import { verifyFlutterwaveWebhookSignature } from "@/server/webhook-verify";

const webhookPayloadSchema = z.object({
  event: z.string().trim().max(80).optional(),
  data: z
    .object({
      id: z.union([z.number(), z.string()]).optional(),
      tx_ref: z.string().trim().min(1).max(120).optional(),
      status: z.string().trim().max(40).optional(),
      amount: z.number().optional(),
      currency: z.string().trim().max(12).optional(),
    })
    .optional(),
});

const HANDLED_EVENTS = new Set([
  "charge.completed",
  "charge.failed",
  "transfer.completed",
  "refund.completed",
  "charge.refunded",
]);

/**
 * GET /api/payments/webhook: reports safe webhook endpoint readiness without exposing secrets.
 */
export async function GET(): Promise<NextResponse> {
  const { secretHash } = getFlutterwaveConfig();
  return NextResponse.json(
    {
      ok: true,
      endpoint: "/api/payments/webhook",
      configured: Boolean(secretHash),
    },
    { status: 200 },
  );
}

/**
 * POST /api/payments/webhook: authenticates signature, validates schema, and verifies transaction.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const { secretHash } = getFlutterwaveConfig();
  if (!secretHash) {
    await recordPaymentLog({
      event: "webhook.rejected",
      source: "webhook",
      providerCode: "webhook_secret_unconfigured",
      message: "Webhook rejected because FLW_SECRET_HASH is not configured.",
    });
    return NextResponse.json(
      { ok: false, error: "Webhook secret is not configured." },
      { status: 503 },
    );
  }

  const rawText = await request.text();
  const signatureOk = verifyFlutterwaveWebhookSignature({
    secretHash,
    rawBody: rawText,
    verifHash: request.headers.get("verif-hash"),
    hmacSignature: request.headers.get("flutterwave-signature"),
  });
  if (!signatureOk) {
    await recordPaymentLog({
      event: "webhook.rejected",
      source: "webhook",
      providerCode: "invalid_webhook_signature",
      message: "Webhook rejected due to missing or invalid signature.",
    });
    return NextResponse.json(
      { ok: false, error: "Unauthorized webhook request." },
      { status: 401 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    await recordPaymentLog({
      event: "webhook.rejected",
      source: "webhook",
      providerCode: "invalid_json",
      message: "Webhook payload was not valid JSON.",
    });
    return NextResponse.json({ ok: false, error: "Invalid webhook payload." }, { status: 400 });
  }

  const parsed = webhookPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    await recordPaymentLog({
      event: "webhook.rejected",
      source: "webhook",
      providerCode: "invalid_schema",
      message: "Webhook payload failed schema validation.",
    });
    return NextResponse.json({ ok: false, error: "Invalid webhook payload." }, { status: 400 });
  }

  const eventName = parsed.data.event;
  const txRef = parsed.data.data?.tx_ref;
  const transactionId =
    parsed.data.data?.id !== undefined ? String(parsed.data.data.id) : undefined;
  const isIgnoredEvent = Boolean(eventName && !HANDLED_EVENTS.has(eventName));
  if (isIgnoredEvent || (!txRef && !transactionId)) {
    return NextResponse.json({ ok: true, ignored: true }, { status: 200 });
  }

  await recordPaymentLog({
    txRef,
    flwTransactionId: transactionId,
    event: "webhook.received",
    source: "webhook",
    message: "Valid Flutterwave webhook event received.",
  });

  if (eventName === "refund.completed" || eventName === "charge.refunded") {
    const rawAmount = parsed.data.data?.amount;
    const currency = parsed.data.data?.currency ?? "NGN";
    const amountMinor =
      typeof rawAmount === "number" && rawAmount > 0
        ? toMinorUnits(rawAmount, currency)
        : undefined;
    const refundRes = await processPaymentRefund(
      { txRef, transactionId, amountMinor, callProvider: false },
      { source: "webhook" },
    );
    return NextResponse.json(
      { ok: refundRes.ok, status: refundRes.ok ? refundRes.status : "ignored" },
      { status: 200 },
    );
  }

  if (eventName === "charge.failed") {
    const graceRes = await handleRenewalFailureGrace(
      { txRef, transactionId },
      { source: "webhook" },
    );
    if (graceRes.handled) {
      return NextResponse.json(
        { ok: true, status: "grace", graceEndsAt: graceRes.graceEndsAt },
        { status: 200 },
      );
    }
  }

  const verified = await verifyFlutterwavePayment(
    { txRef, transactionId },
    {
      source: "webhook",
      sendReceiptFn: async (receipt) => {
        await sendPaymentReceiptEmail(receipt);
      },
    },
  );
  logEvent(verified.ok ? "payment.verified" : "payment.failed", { userId: "webhook" });
  const httpStatus = !verified.ok && verified.status === "activating" ? 503 : 200;
  return NextResponse.json({ ok: verified.ok, status: verified.status }, { status: httpStatus });
}
