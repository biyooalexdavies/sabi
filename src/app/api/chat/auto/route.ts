import { NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultUserStore, verifyActiveSession } from "@/server/auth";
import {
  createPersistedNdjsonResponse,
  persistCompletedChatExchange,
} from "@/server/chat-persistence-helper";
import { runRoutedChat, streamRoutedChat } from "@/server/chat-router";
import { F3_MAX_QUESTION_CHARS } from "@/server/limits";
import { checkAuthRateLimit, extractClientIp } from "@/server/rate-limit";

const SESSION_COOKIE_NAME = "sabi_session";

const routedBodySchema = z.object({
  question: z.string().trim().min(1).max(F3_MAX_QUESTION_CHARS),
  mode: z.enum(["ask", "research"]).default("ask"),
  routingMode: z.enum(["auto", "gemini", "deepseek"]).default("auto"),
  level: z.enum(["100L", "200L", "300L", "400L", "500L", "600L"]).optional(),
  department: z.string().trim().max(80).optional(),
  threadId: z.string().trim().min(1).max(64).optional(),
  stream: z.boolean().optional(),
});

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

async function parseRoutedRequest(
  request: Request,
): Promise<z.infer<typeof routedBodySchema> | NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request format. Please enter your question and try again." },
      { status: 400 },
    );
  }
  const parsed = routedBodySchema.safeParse(body);
  if (parsed.success) return parsed.data;
  const tooLong = parsed.error.issues.some((i) => i.code === "too_big");
  const error = tooLong
    ? `Your question exceeds ${F3_MAX_QUESTION_CHARS} characters. Please shorten it and try again.`
    : "Please enter a study question and try again.";
  return NextResponse.json({ ok: false, error }, { status: 400 });
}

export async function POST(request: Request): Promise<Response> {
  const token = extractSessionCookie(request);
  const userId = token ? await verifyActiveSession(token, { trackActivity: true }) : null;
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: "Your session has expired. Please log in and try again." },
      { status: 401 },
    );
  }

  const rateLimit = await checkAuthRateLimit("chat", extractClientIp(request.headers));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { ok: false, error: rateLimit.error },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  const parsed = await parseRoutedRequest(request);
  if (parsed instanceof NextResponse) return parsed;

  await getDefaultUserStore().recordActivity({
    userId,
    action: "chat_question",
    createdAt: new Date(),
  });

  const aiInput = {
    userId,
    question: parsed.question,
    mode: parsed.mode,
    routingMode: parsed.routingMode,
    level: parsed.level,
    department: parsed.department,
  };
  if (parsed.stream) {
    return createPersistedNdjsonResponse({
      frames: streamRoutedChat(aiInput),
      userId,
      threadId: parsed.threadId,
      question: parsed.question,
      mode: parsed.mode,
      defaultProvider: parsed.routingMode === "deepseek" ? "deepseek" : "gemini",
    });
  }

  const result = await runRoutedChat(aiInput);
  if (!result.ok) {
    const status = result.error.includes("exceeds") || result.error.includes("enter") ? 400 : 503;
    return NextResponse.json({ ok: false, error: result.error }, { status });
  }
  const savedThreadId = await persistCompletedChatExchange({
    userId,
    threadId: parsed.threadId,
    question: parsed.question,
    answer: result.text,
    mode: parsed.mode,
    provider: result.provider,
    model: result.model,
    complexity: result.complexity,
    routeReason: result.routeReason,
    classifiedBy: result.classifiedBy,
    classifierModel: result.classifierModel,
    confidenceLabel: result.confidenceLabel,
    sources: result.sources,
    searchEntryPointHtml: result.searchEntryPointHtml,
  });
  return NextResponse.json({ ...result, threadId: savedThreadId }, { status: 200 });
}
