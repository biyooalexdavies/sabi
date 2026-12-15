import { NextResponse } from "next/server";
import { verifyActiveSession } from "@/server/auth";
import { processPaymentRefund } from "@/server/payment-refunds";
import { getDefaultPaymentStore } from "@/server/payment-store";
import { checkAuthRateLimit, extractClientIp } from "@/server/rate-limit";

const SESSION_COOKIE_NAME = "sabi_session";

function extractSessionCookie(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === SESSION_COOKIE_NAME) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * POST /api/payments/refund: processes a full or partial refund for an authenticated student's payment.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: false }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const rateLimit = await checkAuthRateLimit("payment", extractClientIp(request.headers));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: rateLimit.error },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  let body: { txRef?: string; transactionId?: string; amountMinor?: number; reason?: string };
  try {
    body = (await request.json()) as {
      txRef?: string;
      transactionId?: string;
      amountMinor?: number;
      reason?: string;
    };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid refund request." }, { status: 400 });
  }

  const store = getDefaultPaymentStore();
  const payment = body.txRef
    ? await store.findByTxRef(body.txRef)
    : body.transactionId
      ? await store.findByTransactionId(body.transactionId)
      : null;
  if (!payment || payment.userId !== userId) {
    return NextResponse.json({ ok: false, error: "Payment record not found." }, { status: 404 });
  }

  const res = await processPaymentRefund(
    {
      txRef: payment.txRef,
      amountMinor: body.amountMinor,
      reason: body.reason,
      callProvider: true,
    },
    { userId, source: "verify_api" },
  );
  if (!res.ok) {
    const status = res.code === "not_found" ? 404 : res.code === "provider_error" ? 502 : 400;
    return NextResponse.json({ ok: false, error: res.error }, { status });
  }
  return NextResponse.json(res, { status: 200 });
}

