import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentResponse,
  type ThinkingConfig,
} from "@google/genai";
import { z } from "zod";
import {
  getClassifierModelId,
  getModelIdForTier,
  requireGeminiApiKey,
  selectModelTier,
  type AiModelTier,
} from "@/config/ai";
import {
  F3_MAX_QUESTION_CHARS,
  Q1_ATTEMPT_TIMEOUT_MS,
  Q1_COMPLETE_ANSWER_TIMEOUT_MS,
  Q6_MAX_ANSWER_WORDS,
} from "@/server/limits";
import { logEvent } from "@/server/logger";

const EMAIL_IN_TEXT_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_IN_TEXT_PATTERN = /(?:\+?\d[\d\s-]{7,}\d)/g;

const aiRequestInputSchema = z.object({
  userId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  question: z.string().trim().min(1).max(F3_MAX_QUESTION_CHARS),
  mode: z.enum(["ask", "research"]).default("ask"),
  level: z.enum(["100L", "200L", "300L", "400L", "500L", "600L"]).optional(),
  department: z.string().trim().max(80).optional(),
});

export type ValidatedAiInput = z.infer<typeof aiRequestInputSchema>;

export interface ApprovedAiPayload {
  model: string;
  contents: string;
  config: {
    systemInstruction: string;
    tools?: Array<{ googleSearch: Record<string, never> }>;
    thinkingConfig?: ThinkingConfig;
  };
}

export interface GroundingSourceCandidate {
  title: string;
  url: string;
}

export interface GroundingExtract {
  searchQueries: string[];
  sources: GroundingSourceCandidate[];
  searchEntryPointHtml: string | null;
}

export type AiDoorResult =
  | ({ ok: true; tier: AiModelTier; model: string; text: string } & GroundingExtract)
  | { ok: false; error: string };

export type AiStreamEvent =
  | { type: "delta"; text: string }
  | {
      type: "complete";
      tier: AiModelTier;
      model: string;
      text: string;
      grounding: GroundingExtract;
    }
  | { type: "error"; error: string };

// TODO-confirm (issue I6): owner to decide whether in-question email/phone stripping stays permanent.
export function stripContactDetails(text: string): string {
  return text
    .replace(EMAIL_IN_TEXT_PATTERN, "[redacted-email]")
    .replace(PHONE_IN_TEXT_PATTERN, "[redacted-phone]");
}

export function sanitizeChatText(text: string): string {
  return text
    .replace(/(\d)[\u2014\u2013](\d)/g, "$1-$2")
    .replace(/ *[\u2014\u2013] */g, ", ")
    .replace(/\*+/g, "");
}

export function buildSystemInstruction(input: ValidatedAiInput): string {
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

export function buildApprovedGeminiPayload(
  input: ValidatedAiInput,
  env?: Record<string, string | undefined>,
): { tier: AiModelTier; payload: ApprovedAiPayload } {
  const tier = selectModelTier({ mode: input.mode, question: input.question });
  const model = getModelIdForTier(tier, env);
  return {
    tier,
    payload: {
      model,
      contents: stripContactDetails(input.question),
      config: { systemInstruction: buildSystemInstruction(input), tools: [{ googleSearch: {} }] },
    },
  };
}

function extractGroundingData(response: GenerateContentResponse): GroundingExtract {
  const metadata = response.candidates?.[0]?.groundingMetadata;
  const searchQueries = metadata?.webSearchQueries ?? [];
  const searchEntryPointHtml = metadata?.searchEntryPoint?.renderedContent ?? null;
  const sources: GroundingSourceCandidate[] = [];
  for (const chunk of metadata?.groundingChunks ?? []) {
    if (chunk.web?.uri)
      sources.push({ title: chunk.web.title ?? chunk.web.uri, url: chunk.web.uri });
  }
  return { searchQueries, sources, searchEntryPointHtml };
}

function mergeGrounding(acc: GroundingExtract, next: GroundingExtract): GroundingExtract {
  const querySet = new Set([...acc.searchQueries, ...next.searchQueries]);
  const seenUrls = new Set(acc.sources.map((s) => s.url));
  const sources = [...acc.sources];
  for (const source of next.sources) {
    if (!seenUrls.has(source.url)) {
      seenUrls.add(source.url);
      sources.push(source);
    }
  }
  return {
    searchQueries: [...querySet],
    sources,
    searchEntryPointHtml: next.searchEntryPointHtml ?? acc.searchEntryPointHtml,
  };
}

function validateAiDoorInput(
  rawInput: unknown,
): { ok: true; data: ValidatedAiInput } | { ok: false; error: string } {
  const parsed = aiRequestInputSchema.safeParse(rawInput);
  if (parsed.success) return { ok: true, data: parsed.data };
  const questionTooLong = parsed.error.issues.some((i) => i.code === "too_big");
  if (questionTooLong) {
    return {
      ok: false,
      error: `Your question exceeds ${F3_MAX_QUESTION_CHARS} characters. Please shorten it and try again.`,
    };
  }
  return { ok: false, error: "Please enter a valid study question and try again." };
}

interface PreparedCall {
  userId: string;
  apiKey: string;
  attempts: Array<{ tier: AiModelTier; payload: ApprovedAiPayload }>;
}

const OUTAGE_ERROR =
  "We could not generate an answer right now. Please retry; no Energy was charged.";

function makePlainAttempt(
  model: string,
  primary: { payload: ApprovedAiPayload },
  thinkingConfig?: ThinkingConfig,
): { tier: AiModelTier; payload: ApprovedAiPayload } {
  const config: ApprovedAiPayload["config"] = {
    systemInstruction: primary.payload.config.systemInstruction,
  };
  if (thinkingConfig) config.thinkingConfig = thinkingConfig;
  return {
    tier: "flash",
    payload: { model, contents: primary.payload.contents, config },
  };
}

function buildAttemptPlan(
  data: ValidatedAiInput,
  env?: Record<string, string | undefined>,
): Array<{ tier: AiModelTier; payload: ApprovedAiPayload }> {
  const primary = buildApprovedGeminiPayload(data, env);
  const flashModel = getModelIdForTier("flash", env);
  const liteModel = getClassifierModelId(env);
  const plan = [primary];
  if (primary.tier === "long") {
    plan.push({ tier: "flash", payload: { ...primary.payload, model: flashModel } });
  }
  plan.push(makePlainAttempt(flashModel, primary));
  if (liteModel !== flashModel) {
    plan.push(makePlainAttempt(liteModel, primary, { thinkingLevel: ThinkingLevel.MINIMAL }));
  }
  return plan;
}

const EMPTY_GROUNDING: GroundingExtract = {
  searchQueries: [],
  sources: [],
  searchEntryPointHtml: null,
};

function createGenAiClient(apiKey: string): GoogleGenAI {
  const httpOptions = { timeout: Q1_COMPLETE_ANSWER_TIMEOUT_MS, retryOptions: { attempts: 1 } };
  return new GoogleGenAI({ apiKey, httpOptions });
}

function attachAbortSignal(payload: ApprovedAiPayload, hasMore: boolean): ApprovedAiPayload {
  const ms = hasMore ? Q1_ATTEMPT_TIMEOUT_MS : Q1_COMPLETE_ANSWER_TIMEOUT_MS;
  return {
    ...payload,
    config: {
      ...payload.config,
      abortSignal: AbortSignal.timeout(ms),
    } as ApprovedAiPayload["config"],
  };
}

function prepareAiCall(
  rawInput: unknown,
  env?: Record<string, string | undefined>,
): ({ ok: true } & PreparedCall) | { ok: false; error: string } {
  const checked = validateAiDoorInput(rawInput);
  if (!checked.ok) return checked;
  try {
    const apiKey = requireGeminiApiKey(env);
    const attempts = buildAttemptPlan(checked.data, env);
    return { ok: true, userId: checked.data.userId, apiKey, attempts };
  } catch {
    logEvent("ai.failed", { userId: checked.data.userId });
    return { ok: false, error: "Sabi AI is unavailable right now. Please try again later." };
  }
}

export async function generateGroundedAnswer(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    generateContentFn?: (payload: ApprovedAiPayload) => Promise<GenerateContentResponse>;
  },
): Promise<AiDoorResult> {
  const prep = prepareAiCall(rawInput, options?.env);
  if (!prep.ok) return prep;
  logEvent("ai.requested", { userId: prep.userId });
  const client = options?.generateContentFn ? null : createGenAiClient(prep.apiKey);

  for (let i = 0; i < prep.attempts.length; i += 1) {
    const attempt = prep.attempts[i]!;
    const hasMore = i < prep.attempts.length - 1;
    try {
      const response = options?.generateContentFn
        ? await options.generateContentFn(attempt.payload)
        : await client!.models.generateContent(attachAbortSignal(attempt.payload, hasMore));
      const { searchQueries, sources, searchEntryPointHtml } = extractGroundingData(response);
      return {
        ok: true,
        tier: attempt.tier,
        model: attempt.payload.model,
        text: sanitizeChatText(response.text ?? ""),
        searchQueries,
        sources,
        searchEntryPointHtml,
      };
    } catch {
      // Fall back across model/grounding tiers before returning E16 outage error
    }
  }
  logEvent("ai.failed", { userId: prep.userId });
  return { ok: false, error: OUTAGE_ERROR };
}

export async function* streamGroundedAnswer(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    generateContentStreamFn?: (
      payload: ApprovedAiPayload,
    ) => AsyncIterable<GenerateContentResponse> | Promise<AsyncIterable<GenerateContentResponse>>;
  },
): AsyncGenerator<AiStreamEvent> {
  const prep = prepareAiCall(rawInput, options?.env);
  if (!prep.ok) {
    yield { type: "error", error: prep.error };
    return;
  }
  logEvent("ai.requested", { userId: prep.userId });
  const client = options?.generateContentStreamFn ? null : createGenAiClient(prep.apiKey);

  for (let i = 0; i < prep.attempts.length; i += 1) {
    const attempt = prep.attempts[i]!;
    const hasMore = i < prep.attempts.length - 1;
    let emitted = false;
    try {
      const stream = options?.generateContentStreamFn
        ? await options.generateContentStreamFn(attempt.payload)
        : await client!.models.generateContentStream(attachAbortSignal(attempt.payload, hasMore));
      let fullText = "";
      let grounding: GroundingExtract = EMPTY_GROUNDING;
      for await (const chunk of stream) {
        if (chunk.text) {
          emitted = true;
          const cleanDelta = sanitizeChatText(chunk.text);
          fullText += cleanDelta;
          yield { type: "delta", text: cleanDelta };
        }
        grounding = mergeGrounding(grounding, extractGroundingData(chunk));
      }
      yield {
        type: "complete",
        tier: attempt.tier,
        model: attempt.payload.model,
        text: fullText,
        grounding,
      };
      return;
    } catch {
      if (emitted) break;
    }
  }
  logEvent("ai.failed", { userId: prep.userId });
  yield { type: "error", error: OUTAGE_ERROR };
}
