import { NextResponse } from "next/server";
import { signupUser, loginUser, issueEmailCode } from "@/server/auth";

async function handleForgotPassword(rawEmail: string): Promise<NextResponse> {
  const issued = await issueEmailCode(rawEmail, "password_reset");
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

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request format. Please enter your email and password." },
      { status: 400 },
    );
  }
  const payload =
    typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const action = payload.action;

  if (action === "forgot-password") {
    return handleForgotPassword(typeof payload.email === "string" ? payload.email : "");
  }
  if (action !== "signup" && action !== "login") {
    return NextResponse.json(
      { ok: false, error: "Unsupported authentication action. Please refresh and try again." },
      { status: 400 },
    );
  }

  const result = action === "signup" ? await signupUser(payload) : await loginUser(payload);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  const response = NextResponse.json({ ok: true, user: result.user }, { status: 200 });
  response.cookies.set("sabi_session", result.sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
