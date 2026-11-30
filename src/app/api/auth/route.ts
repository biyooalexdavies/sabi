import { NextResponse } from "next/server";
import { z } from "zod";
import { signupUser, loginUser, issuePasswordResetToken } from "@/server/auth";

const authActionPayloadSchema = z.object({
  action: z.enum(["signup", "login", "forgot-password"]),
  email: z.string().optional(),
  password: z.string().optional(),
});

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

  const parsed = authActionPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Unsupported authentication action. Please refresh and try again." },
      { status: 400 },
    );
  }

  if (parsed.data.action === "forgot-password") {
    return handleForgotPassword(parsed.data.email ?? "");
  }

  const result =
    parsed.data.action === "signup" ? await signupUser(parsed.data) : await loginUser(parsed.data);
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
