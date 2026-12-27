import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyActiveSession } from "@/server/auth";
import { getProrationQuotesForUser } from "@/server/payment-proration";
import { cancelSabiPlusSubscription } from "@/server/payment-refunds";
import { getDefaultPaymentStore } from "@/server/payment-store";
import { startFlutterwaveCheckout } from "@/server/payments";
import { checkAuthRateLimit, extractClientIp } from "@/server/rate-limit";

const SESSION_COOKIE_NAME = "sabi_session";
const subscriptionActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("cancel"),
    refundUnused: z.boolean().optional(),
    callProvider: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("switch"),
    planCode: z.enum(["weekly", "monthly"]),
  }),
]);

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

async function enforceSubscriptionRateLimit(request: Request): Promise<NextResponse | null> {
  const decision = await checkAuthRateLimit("payment", extractClientIp(request.headers));
  if (decision.allowed) return null;
  return NextResponse.json(
    { ok: false, error: decision.error },
    { status: 429, headers: { "Retry-After": String(decision.retryAfterSeconds) } },
  );
}

/**
 * GET /api/payments/subscription: returns the authenticated student's Sabi Plus & grace status.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const blocked = await enforceSubscriptionRateLimit(request);
  if (blocked) return blocked;

  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: false }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const store = getDefaultPaymentStore();
  const [plusStatus, prorationQuotes] = await Promise.all([
    store.getUserPlusStatus(userId),
    getProrationQuotesForUser(userId, { store }),
  ]);
  return NextResponse.json({ ok: true, plusStatus, prorationQuotes }, { status: 200 });
}

/**
 * POST /api/payments/subscription: disables auto-renewal while preserving access until endsAt.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const blocked = await enforceSubscriptionRateLimit(request);
  if (blocked) return blocked;

  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: false }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }
  const parsed = subscriptionActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Unsupported subscription action." },
      { status: 400 },
    );
  }

  if (parsed.data.action === "switch") {
    const switched = await startFlutterwaveCheckout({ planCode: parsed.data.planCode }, { userId });
    if (!switched.ok) {
      return NextResponse.json({ ok: false, error: switched.error }, { status: 400 });
    }
    return NextResponse.json(switched, { status: 200 });
  }

  const result = await cancelSabiPlusSubscription(userId, {
    refundUnused: parsed.data.refundUnused,
    callProvider: parsed.data.callProvider,
  });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }
  return NextResponse.json(
    {
      ok: true,
      autoRenew: result.autoRenew,
      endsAt: result.endsAt.toISOString(),
      unusedCreditMinor: result.unusedCreditMinor,
      remainingDays: result.remainingDays,
      currency: result.currency,
      ...(result.refundedMinor !== undefined ? { refundedMinor: result.refundedMinor } : {}),
    },
    { status: 200 },
  );
}
