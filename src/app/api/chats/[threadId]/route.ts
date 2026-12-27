import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyActiveSession } from "@/server/auth";
import { getDefaultChatStore } from "@/server/chat-store";
import { checkAuthRateLimit, extractClientIp } from "@/server/rate-limit";

const SESSION_COOKIE_NAME = "sabi_session";
const threadIdSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/);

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

async function resolveUserId(request: Request): Promise<string | null> {
  const token = extractSessionCookie(request);
  return token ? verifyActiveSession(token, { trackActivity: false }) : null;
}

async function enforceChatRateLimit(request: Request): Promise<NextResponse | null> {
  const limit = await checkAuthRateLimit("chat", extractClientIp(request.headers));
  if (limit.allowed) return null;
  return NextResponse.json(
    { ok: false, error: limit.error },
    { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
  );
}

/**
 * GET /api/chats/[threadId]: loads all persisted messages for an owned chat thread.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ threadId: string }> },
): Promise<NextResponse> {
  const blocked = await enforceChatRateLimit(request);
  if (blocked) return blocked;

  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const parsedId = threadIdSchema.safeParse((await context.params).threadId);
  if (!parsedId.success) {
    return NextResponse.json({ ok: false, error: "Invalid chat thread ID." }, { status: 400 });
  }

  const detail = await getDefaultChatStore().getThread(parsedId.data, userId);
  if (!detail) {
    return NextResponse.json({ ok: false, error: "Chat thread not found." }, { status: 404 });
  }
  return NextResponse.json(
    { ok: true, thread: detail.thread, messages: detail.messages },
    { status: 200 },
  );
}

/**
 * DELETE /api/chats/[threadId]: immediately removes an owned chat from history lists.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ threadId: string }> },
): Promise<NextResponse> {
  const blocked = await enforceChatRateLimit(request);
  if (blocked) return blocked;

  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const parsedId = threadIdSchema.safeParse((await context.params).threadId);
  if (!parsedId.success) {
    return NextResponse.json({ ok: false, error: "Invalid chat thread ID." }, { status: 400 });
  }

  const deleted = await getDefaultChatStore().softDeleteThread(parsedId.data, userId);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Chat thread not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deletedId: parsedId.data }, { status: 200 });
}
