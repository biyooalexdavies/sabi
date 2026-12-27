import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileFlutterwavePayments } from "@/server/payment-reconcile";

function isAuthorizedCronRequest(request: Request, secret: string): boolean {
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const actualBuf = Buffer.from(authHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

async function runCronHandler(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured." },
      { status: 503 },
    );
  }
  if (!isAuthorizedCronRequest(request, secret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }
  const result = await reconcileFlutterwavePayments();
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
  }
  return NextResponse.json(result, { status: 200 });
}

/**
 * GET /api/cron/reconcile-payments: Vercel Cron entrypoint (every 48 hours).
 */
export async function GET(request: Request): Promise<NextResponse> {
  return runCronHandler(request);
}

/**
 * POST /api/cron/reconcile-payments: Manual/external authenticated trigger.
 */
export async function POST(request: Request): Promise<NextResponse> {
  return runCronHandler(request);
}
