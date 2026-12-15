import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyActiveSession } from "@/server/auth";
import { cancelSabiPlusSubscription } from "@/server/payment-refunds";
import { getDefaultPaymentStore } from "@/server/payment-store";

const SESSION_COOKIE_NAME = "sabi_session";
const cancelSchema = z.object({ action: z.literal("cancel") });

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
 * GET /api/payments/subscription: returns the authenticated student's Sabi Plus & grace status.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: false }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const plusStatus = await getDefaultPaymentStore().getUserPlusStatus(userId);
  return NextResponse.json({ ok: true, plusStatus }, { status: 200 });
}

/**
 * POST /api/payments/subscription: disables auto-renewal while preserving access until endsAt.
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }
  const parsed = cancelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Unsupported subscription action." },
      { status: 400 },
    );
  }

  const result = await cancelSabiPlusSubscription(userId);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }
  return NextResponse.json(
    { ok: true, autoRenew: result.autoRenew, endsAt: result.endsAt.toISOString() },
    { status: 200 },
  );
}
