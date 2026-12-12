import { NextResponse } from "next/server";
import { verifyActiveSession } from "@/server/auth";
import { getDefaultChatStore } from "@/server/chat-store";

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

async function resolveUserId(request: Request): Promise<string | null> {
  const token = extractSessionCookie(request);
  return token ? verifyActiveSession(token, { trackActivity: false }) : null;
}

/**
 * GET /api/chats/[threadId]: loads all persisted messages for an owned chat thread.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ threadId: string }> },
): Promise<NextResponse> {
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const { threadId } = await context.params;
  const detail = await getDefaultChatStore().getThread(threadId, userId);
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
  const userId = await resolveUserId(request);
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const { threadId } = await context.params;
  const deleted = await getDefaultChatStore().softDeleteThread(threadId, userId);
  if (!deleted) {
    return NextResponse.json({ ok: false, error: "Chat thread not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, deletedId: threadId }, { status: 200 });
}
