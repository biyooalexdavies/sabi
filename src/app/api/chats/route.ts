import { NextResponse } from "next/server";
import { verifyActiveSession } from "@/server/auth";
import { getDefaultChatStore } from "@/server/chat-store";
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
 * GET /api/chats: returns the logged-in student's active chats from the last 90 days.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const limit = await checkAuthRateLimit("chat", extractClientIp(request.headers));
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: limit.error },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: false }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const threads = await getDefaultChatStore().listThreads(userId);
  return NextResponse.json({ ok: true, threads }, { status: 200 });
}
