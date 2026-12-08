import OpenAI from "openai";
import { z } from "zod";
import {
  getDeepSeekConfig,
  getDeepSeekModelForTier,
  requireDeepSeekApiKey,
  selectModelTier,
  type AiModelTier,
} from "@/config/ai";
import { sanitizeChatText, stripContactDetails } from "@/server/ai-door";
import type { ChatServiceResult, ChatStreamFrame } from "@/server/chat";
import {
  F3_MAX_QUESTION_CHARS,
  Q1_COMPLETE_ANSWER_TIMEOUT_MS,
  Q6_MAX_ANSWER_WORDS,
} from "@/server/limits";
import { logEvent } from "@/server/logger";

const deepSeekInputSchema = z.object({
  userId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  question: z.string().trim().min(1).max(F3_MAX_QUESTION_CHARS),
  mode: z.enum(["ask", "research"]).default("ask"),
  level: z.enum(["100L", "200L", "300L", "400L", "500L", "600L"]).optional(),
  department: z.string().trim().max(80).optional(),
});

export type ValidatedDeepSeekInput = z.infer<typeof deepSeekInputSchema>;

export interface DeepSeekChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ApprovedDeepSeekPayload {
  model: string;
  messages: DeepSeekChatMessage[];
}

export type DeepSeekCompletionFn = (payload: ApprovedDeepSeekPayload) => Promise<string>;
export type DeepSeekStreamFn = (
  payload: ApprovedDeepSeekPayload,
) => AsyncIterable<string> | Promise<AsyncIterable<string>>;

const OUTAGE_ERROR =
  "We could not generate an answer right now. Please retry; no Energy was charged.";

function buildDeepSeekSystemPrompt(input: ValidatedDeepSeekInput): string {
  const parts = [
    "You are Sabi, a Nigerian undergraduate study assistant.",
    `Keep explanations clear, accurate, and within ${Q6_MAX_ANSWER_WORDS} words.`,
    "Never invent academic references or DOIs.",
    "Start directly with the # Title. Do not write greetings, filler, or closing remarks.",
    "Never use asterisk (*) characters anywhere and never use em dashes or en dashes.",
    "Always use standard paragraph format with # Title, ## Headings, body paragraphs, __emphasis__ for key terms, and numbered lists (1., 2., 3.) where listing items or steps.",
  ];
  if (input.level) parts.push(`Match vocabulary to ${input.level} undergraduate level.`);
  if (input.department) parts.push(`Course context: ${stripContactDetails(input.department)}.`);
  return parts.join(" ");
}

/**
 * Builds an outgoing DeepSeek payload using only PRD Q12-approved fields.
 */
export function buildApprovedDeepSeekPayload(
  input: ValidatedDeepSeekInput,
  env?: Record<string, string | undefined>,
  tierOverride?: AiModelTier,
): { tier: AiModelTier; payload: ApprovedDeepSeekPayload } {
  const tier = tierOverride ?? selectModelTier({ mode: input.mode, question: input.question });
  const model = getDeepSeekModelForTier(tier, env);
  return {
    tier,
    payload: {
      model,
      messages: [
        { role: "system", content: buildDeepSeekSystemPrompt(input) },
        { role: "user", content: stripContactDetails(input.question) },
      ],
    },
  };
}

function validateDeepSeekInput(
  rawInput: unknown,
): { ok: true; data: ValidatedDeepSeekInput } | { ok: false; error: string } {
  const parsed = deepSeekInputSchema.safeParse(rawInput);
  if (parsed.success) return { ok: true, data: parsed.data };
  const tooLong = parsed.error.issues.some((i) => i.code === "too_big");
  if (tooLong) {
    return {
      ok: false,
      error: `Your question exceeds ${F3_MAX_QUESTION_CHARS} characters. Please shorten it and try again.`,
    };
  }
  return { ok: false, error: "Please enter a valid study question and try again." };
}

function buildDeepSeekAttemptPlan(
  data: ValidatedDeepSeekInput,
  env?: Record<string, string | undefined>,
  tierOverride?: AiModelTier,
): Array<{ tier: AiModelTier; payload: ApprovedDeepSeekPayload }> {
  const primary = buildApprovedDeepSeekPayload(data, env, tierOverride);
  const plan = [primary];
  if (primary.tier === "long") {
    plan.push({
      tier: "flash",
      payload: {
        ...primary.payload,
        model: getDeepSeekModelForTier("flash", env),
      },
    });
  }
  return plan;
}

function prepareDeepSeekCall(
  rawInput: unknown,
  env?: Record<string, string | undefined>,
  tierOverride?: AiModelTier,
):
  | {
      ok: true;
      userId: string;
      apiKey: string;
      baseUrl: string;
      attempts: Array<{ tier: AiModelTier; payload: ApprovedDeepSeekPayload }>;
    }
  | { ok: false; error: string } {
  const checked = validateDeepSeekInput(rawInput);
  if (!checked.ok) return checked;
  try {
    const apiKey = requireDeepSeekApiKey(env);
    const { baseUrl } = getDeepSeekConfig(env);
    const attempts = buildDeepSeekAttemptPlan(checked.data, env, tierOverride);
    return { ok: true, userId: checked.data.userId, apiKey, baseUrl, attempts };
  } catch {
    logEvent("ai.failed", { userId: checked.data.userId });
    return { ok: false, error: "Sabi AI is unavailable right now. Please try again later." };
  }
}

function createDeepSeekClient(apiKey: string, baseURL: string): OpenAI {
  return new OpenAI({
    apiKey,
    baseURL,
    timeout: Q1_COMPLETE_ANSWER_TIMEOUT_MS,
    maxRetries: 0,
  });
}

async function readSdkCompletion(
  client: OpenAI,
  payload: ApprovedDeepSeekPayload,
): Promise<string> {
  const completion = await client.chat.completions.create({
    model: payload.model,
    messages: payload.messages,
    stream: false,
  });
  return completion.choices[0]?.message?.content ?? "";
}

async function* readSdkStream(
  client: OpenAI,
  payload: ApprovedDeepSeekPayload,
): AsyncGenerator<string> {
  const stream = await client.chat.completions.create({
    model: payload.model,
    messages: payload.messages,
    stream: true,
  });
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content;
    if (delta) yield delta;
  }
}

/**
 * Generates a complete non-streaming chat answer from DeepSeek through the Q12 AI door.
 */
export async function runDeepSeekChat(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    tierOverride?: AiModelTier;
    createCompletionFn?: DeepSeekCompletionFn;
  },
): Promise<ChatServiceResult> {
  const prep = prepareDeepSeekCall(rawInput, options?.env, options?.tierOverride);
  if (!prep.ok) return prep;
  logEvent("ai.requested", { userId: prep.userId });
  const client = options?.createCompletionFn
    ? null
    : createDeepSeekClient(prep.apiKey, prep.baseUrl);

  for (const attempt of prep.attempts) {
    try {
      const rawText = options?.createCompletionFn
        ? await options.createCompletionFn(attempt.payload)
        : await readSdkCompletion(client!, attempt.payload);
      const cleaned = sanitizeChatText(rawText);
      if (!cleaned.trim()) continue;
      return {
        ok: true,
        tier: attempt.tier,
        text: cleaned,
        confidenceLabel: "Not sure",
        sources: [],
        searchEntryPointHtml: null,
      };
    } catch {
      // Fall back from long to flash tier before returning E16 outage error
    }
  }
  logEvent("ai.failed", { userId: prep.userId });
  return { ok: false, error: OUTAGE_ERROR };
}

/**
 * Streams a DeepSeek chat response as Sabi ChatStreamFrame events.
 */
export async function* streamDeepSeekChat(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    tierOverride?: AiModelTier;
    createStreamFn?: DeepSeekStreamFn;
  },
): AsyncGenerator<ChatStreamFrame> {
  const prep = prepareDeepSeekCall(rawInput, options?.env, options?.tierOverride);
  if (!prep.ok) {
    yield { type: "error", error: prep.error };
    return;
  }
  logEvent("ai.requested", { userId: prep.userId });
  const client = options?.createStreamFn ? null : createDeepSeekClient(prep.apiKey, prep.baseUrl);

  for (const attempt of prep.attempts) {
    let emitted = false;
    try {
      const stream = options?.createStreamFn
        ? await options.createStreamFn(attempt.payload)
        : readSdkStream(client!, attempt.payload);
      for await (const rawDelta of stream) {
        if (!rawDelta) continue;
        emitted = true;
        yield { type: "delta", text: sanitizeChatText(rawDelta) };
      }
      if (!emitted) continue;
      yield {
        type: "done",
        tier: attempt.tier,
        confidenceLabel: "Not sure",
        sources: [],
        searchEntryPointHtml: null,
      };
      return;
    } catch {
      if (emitted) break;
    }
  }
  logEvent("ai.failed", { userId: prep.userId });
  yield { type: "error", error: OUTAGE_ERROR };
}
