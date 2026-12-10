import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { logEvent } from "@/server/logger";
import { sendPaymentReceiptEmail } from "@/server/mailer";
import { recordPaymentLog } from "@/server/payment-logs";
import { getFlutterwaveConfig, verifyFlutterwavePayment } from "@/server/payments";

function isValidSecretHash(expected: string | null, received: string | null): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/payments/webhook: validates Flutterwave verif-hash and verifies the transaction.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const { secretHash } = getFlutterwaveConfig();
  const verifHash = request.headers.get("verif-hash");
  if (!isValidSecretHash(secretHash, verifHash)) {
    await recordPaymentLog({
      event: "webhook.rejected",
      source: "webhook",
      providerCode: "invalid_verif_hash",
      message: "Webhook rejected due to missing or invalid verif-hash.",
    });
    return NextResponse.json(
      { ok: false, error: "Unauthorized webhook request." },
      { status: 401 },
    );
  }

  let event: { data?: { id?: number | string; tx_ref?: string } };
  try {
    event = (await request.json()) as { data?: { id?: number | string; tx_ref?: string } };
  } catch {
    await recordPaymentLog({
      event: "webhook.rejected",
      source: "webhook",
      providerCode: "invalid_json",
      message: "Webhook payload was not valid JSON.",
    });
    return NextResponse.json({ ok: false, error: "Invalid webhook payload." }, { status: 400 });
  }

  const txRef = event.data?.tx_ref;
  const transactionId = event.data?.id !== undefined ? String(event.data.id) : undefined;
  await recordPaymentLog({
    txRef,
    flwTransactionId: transactionId,
    event: "webhook.received",
    source: "webhook",
    message: "Valid Flutterwave webhook event received.",
  });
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
  return NextResponse.json({ ok: verified.ok, status: verified.status }, { status: 200 });
}
