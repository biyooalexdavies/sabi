import { NextResponse } from "next/server";
import { verifyActiveSession } from "@/server/auth";
import { logEvent } from "@/server/logger";
import { sendPaymentReceiptEmail } from "@/server/mailer";
import { getProrationQuotesForUser } from "@/server/payment-proration";
import { getDefaultPaymentStore } from "@/server/payment-store";
import {
  getSabiPlusPlans,
  startFlutterwaveCheckout,
  verifyFlutterwavePayment,
} from "@/server/payments";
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

async function resolveOptionalUserId(request: Request): Promise<string | null> {
  const token = extractSessionCookie(request);
  return token ? verifyActiveSession(token, { trackActivity: false }) : null;
}

async function enforcePaymentRateLimit(request: Request): Promise<NextResponse | null> {
  const decision = await checkAuthRateLimit("payment", extractClientIp(request.headers));
  if (decision.allowed) return null;
  return NextResponse.json(
    { ok: false, error: decision.error },
    { status: 429, headers: { "Retry-After": String(decision.retryAfterSeconds) } },
  );
}

async function handleVerifyCallback(params: {
  txRef?: string;
  transactionId?: string;
  callbackStatus?: string;
  userId: string | null;
}): Promise<NextResponse> {
  const res = await verifyFlutterwavePayment(
    {
      txRef: params.txRef,
      transactionId: params.transactionId,
      callbackStatus: params.callbackStatus,
    },
    {
      sendReceiptFn: async (receipt) => {
        await sendPaymentReceiptEmail(receipt);
      },
    },
  );
  if (!res.ok) {
    logEvent("payment.failed", { userId: params.userId ?? "guest" });
    const status = res.status === "activating" ? 202 : res.status === "not_found" ? 404 : 400;
    return NextResponse.json({ ok: false, status: res.status, error: res.error }, { status });
  }
  logEvent("payment.verified", { userId: params.userId ?? "guest" });
  return NextResponse.json({
    ok: true,
    status: res.status,
    txRef: res.payment.txRef,
    planCode: res.payment.planCode,
    amountMinor: res.payment.amountMinor,
    currency: res.payment.currency,
    plusActivated: res.plusActivated,
    plusExpiresAt: res.plusExpiresAt,
  });
}

/**
 * GET /api/payments: verifies a Flutterwave return callback or lists Sabi Plus plans & account status.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const blocked = await enforcePaymentRateLimit(request);
  if (blocked) return blocked;

  const url = new URL(request.url);
  const txRef = url.searchParams.get("tx_ref")?.split(",")[0]?.trim() || undefined;
  const transactionId = url.searchParams.get("transaction_id")?.split(",")[0]?.trim() || undefined;
  const callbackStatus = url.searchParams.get("status")?.split(",")[0]?.trim() || undefined;
  const userId = await resolveOptionalUserId(request);

  if (txRef || transactionId) {
    return handleVerifyCallback({ txRef, transactionId, callbackStatus, userId });
  }

  const plansMap = getSabiPlusPlans();
  const plans = Object.values(plansMap);
  const store = getDefaultPaymentStore();
  const accountEmail = userId ? await store.findUserEmailById(userId) : null;
  const plusStatus = userId
    ? await store.getUserPlusStatus(userId)
    : { active: false, plusExpiresAt: null };
  const prorationQuotes = userId
    ? await getProrationQuotesForUser(userId, { store, plans: plansMap })
    : null;
  return NextResponse.json({
    ok: true,
    plans,
    authenticated: Boolean(userId),
    accountEmail,
    plusStatus,
    prorationQuotes,
  });
}

/**
 * POST /api/payments: starts Flutterwave Hosted Checkout for logged-in or non-logged-in users.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const blocked = await enforcePaymentRateLimit(request);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request format. Please check your details and try again." },
      { status: 400 },
    );
  }

  const userId = await resolveOptionalUserId(request);
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() || undefined;
  const result = await startFlutterwaveCheckout(
    body,
    idempotencyKey ? { userId, idempotencyKey } : { userId },
  );
  if (!result.ok) {
    logEvent("payment.failed", { userId: userId ?? "guest" });
    const status = result.conflict
      ? 409
      : result.error.includes("temporarily unavailable")
        ? 503
        : 400;
    return NextResponse.json({ ok: false, error: result.error }, { status });
  }
  logEvent("payment.initiated", { userId: userId ?? "guest" });
  return NextResponse.json(result, { status: 200 });
}
