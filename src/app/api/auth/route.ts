import { NextResponse, after } from "next/server";
import { z } from "zod";
import {
  signupUser,
  loginUser,
  logoutSession,
  verifyActiveSession,
  issuePasswordResetToken,
  verifyPasswordResetToken,
} from "@/server/auth";
import {
  checkAuthRateLimit,
  extractClientIp,
  type RateLimitedAuthAction,
} from "@/server/rate-limit";

const SESSION_COOKIE_NAME = "sabi_session";

const authActionPayloadSchema = z.object({
  action: z.enum(["signup", "login", "forgot-password", "reset-password", "logout"]),
  email: z.string().optional(),
  password: z.string().optional(),
  token: z.string().optional(),
});

async function enforceRateLimit(
  request: Request,
  action: RateLimitedAuthAction,
): Promise<NextResponse | null> {
  const decision = await checkAuthRateLimit(action, extractClientIp(request.headers));
  if (decision.allowed) return null;
  return NextResponse.json(
    { ok: false, error: decision.error },
    { status: 429, headers: { "Retry-After": String(decision.retryAfterSeconds) } },
  );
}

function extractSessionCookie(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === SESSION_COOKIE_NAME) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

async function handleForgotPassword(rawEmail: string): Promise<NextResponse> {
  const issued = await issuePasswordResetToken(rawEmail);
  if (!issued.ok) {
    return NextResponse.json({ ok: false, error: issued.error }, { status: 400 });
  }
  return NextResponse.json(
    {
      ok: true,
      message:
        "Password reset instructions have been sent to your email. Proceed to reset your password.",
    },
    { status: 200 },
  );
}

async function handleResetPassword(rawEmail: string, rawToken: string): Promise<NextResponse> {
  const verified = await verifyPasswordResetToken(rawEmail, rawToken);
  if (!verified.ok) {
    return NextResponse.json({ ok: false, error: verified.error }, { status: 400 });
  }
  return NextResponse.json(
    { ok: true, message: "Your password reset token is verified. Please log in." },
    { status: 200 },
  );
}

async function handleLogout(request: Request): Promise<NextResponse> {
  const token = extractSessionCookie(request);
  if (token) {
    await logoutSession(token);
  }
  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: Request): Promise<NextResponse> {
  const blocked = await enforceRateLimit(request, "session-check");
  if (blocked) return blocked;
  const token = extractSessionCookie(request);
  if (!token) {
    return NextResponse.json({ ok: true, authenticated: false }, { status: 200 });
  }
  const userId = await verifyActiveSession(token, { trackActivity: true });
  if (!userId) {
    return NextResponse.json({ ok: true, authenticated: false }, { status: 200 });
  }
  return NextResponse.json({ ok: true, authenticated: true, userId }, { status: 200 });
}

function scheduleBackgroundTask(task: Promise<unknown>): void {
  try {
    after(task);
  } catch {
    void task.catch(() => undefined);
  }
}

async function parseAuthPayload(
  request: Request,
): Promise<z.infer<typeof authActionPayloadSchema> | NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request format. Please enter your email and password." },
      { status: 400 },
    );
  }
  const parsed = authActionPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Unsupported authentication action. Please refresh and try again." },
      { status: 400 },
    );
  }
  return parsed.data;
}

export async function POST(request: Request): Promise<NextResponse> {
  const payload = await parseAuthPayload(request);
  if (payload instanceof NextResponse) return payload;
  if (payload.action === "logout") return handleLogout(request);

  const blocked = await enforceRateLimit(request, payload.action);
  if (blocked) return blocked;
  if (payload.action === "forgot-password") return handleForgotPassword(payload.email ?? "");
  if (payload.action === "reset-password") {
    return handleResetPassword(payload.email ?? "", payload.token ?? "");
  }

  const result =
    payload.action === "signup"
      ? await signupUser(payload, { waitUntil: scheduleBackgroundTask })
      : await loginUser(payload);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }
  const response = NextResponse.json({ ok: true, user: result.user }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, result.sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
