import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyActiveSession } from "@/server/auth";
import { getDefaultOcrStore } from "@/server/ocr-store";
import { checkAuthRateLimit, extractClientIp } from "@/server/rate-limit";

const SESSION_COOKIE_NAME = "sabi_session";
const imageIdSchema = z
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

/**
 * GET /api/ocr/[id]: serves the student's uploaded lecture note image bytes from PostgreSQL.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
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

  const parsedId = imageIdSchema.safeParse((await context.params).id);
  if (!parsedId.success) {
    return NextResponse.json({ ok: false, error: "Invalid image ID." }, { status: 400 });
  }

  const record = await getDefaultOcrStore().findImageById(parsedId.data, userId);
  if (!record) {
    return NextResponse.json({ ok: false, error: "Image not found." }, { status: 404 });
  }

  return new NextResponse(Buffer.from(record.imageData), {
    status: 200,
    headers: {
      "Content-Type": record.mimeType,
      "Content-Length": String(record.imageData.byteLength),
      "Cache-Control": "private, max-age=3600",
    },
  });
}
