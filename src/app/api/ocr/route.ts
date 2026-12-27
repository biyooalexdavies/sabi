import { NextResponse } from "next/server";
import { verifyActiveSession } from "@/server/auth";
import { logEvent } from "@/server/logger";
import { getOcrQuotaStatus, processLectureNoteOcr } from "@/server/ocr";
import { getDefaultOcrStore } from "@/server/ocr-store";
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

async function requireUserId(request: Request): Promise<string | NextResponse> {
  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: false }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }
  return userId;
}

/**
 * GET /api/ocr: returns the authenticated student's 24h OCR quota and recent lecture note uploads.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireUserId(request);
  if (auth instanceof NextResponse) return auth;

  const ocrStore = getDefaultOcrStore();
  const [quota, recentImages] = await Promise.all([
    getOcrQuotaStatus(auth, { ocrStore }),
    ocrStore.listRecentForUser(auth, 10),
  ]);
  return NextResponse.json({ ok: true, quota, recentImages }, { status: 200 });
}

/**
 * POST /api/ocr: accepts a shrunk PNG/WEBP/JPG lecture note image, runs OCR, and saves to DB.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const auth = await requireUserId(request);
  if (auth instanceof NextResponse) return auth;

  const limit = await checkAuthRateLimit("chat", extractClientIp(request.headers));
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: limit.error },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Expected multipart form data with an image file." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { ok: false, error: "Please select a PNG, WEBP, or JPG lecture note image." },
      { status: 400 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  logEvent("ai.requested", { userId: auth });
  const result = await processLectureNoteOcr({
    userId: auth,
    fileName: file.name || "lecture-note",
    mimeType: file.type,
    bytes,
  });

  if (!result.ok) {
    logEvent("ai.failed", { userId: auth });
    const status = result.code === "limit_reached" ? 429 : result.code === "ai_failed" ? 502 : 400;
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error, quota: result.quota },
      { status },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      image: result.image,
      extractedText: result.extractedText,
      quota: result.quota,
    },
    { status: 200 },
  );
}
