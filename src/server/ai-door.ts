import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { z } from "zod";
import {
  getModelIdForTier,
  requireGeminiApiKey,
  selectModelTier,
  type AiModelTier,
} from "@/config/ai";
import { F3_MAX_QUESTION_CHARS, Q6_MAX_ANSWER_WORDS } from "@/server/limits";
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
    tools: Array<{ googleSearch: Record<string, never> }>;
  };
}

export interface GroundingSourceCandidate {
  title: string;
  url: string;
}

export type AiDoorResult =
  | {
      ok: true;
      tier: AiModelTier;
      model: string;
      text: string;
      searchQueries: string[];
      sources: GroundingSourceCandidate[];
    }
  | { ok: false; error: string };

// TODO-confirm (issue I6): owner to decide whether in-question email/phone stripping stays permanent.
export function stripContactDetails(text: string): string {
  return text
    .replace(EMAIL_IN_TEXT_PATTERN, "[redacted-email]")
    .replace(PHONE_IN_TEXT_PATTERN, "[redacted-phone]");
}

function buildSystemInstruction(input: ValidatedAiInput): string {
  const parts = [
    "You are Sabi, a Nigerian undergraduate study assistant.",
    `Keep explanations clear, accurate, and within ${Q6_MAX_ANSWER_WORDS} words.`,
    "Never invent academic references or DOIs.",
  ];
  if (input.level) parts.push(`Match vocabulary to ${input.level} undergraduate level.`);
  if (input.department) {
    parts.push(`Course context: ${stripContactDetails(input.department)}.`);
  }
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
      config: {
        systemInstruction: buildSystemInstruction(input),
        tools: [{ googleSearch: {} }],
      },
    },
  };
}

function extractGroundingData(response: GenerateContentResponse): {
  searchQueries: string[];
  sources: GroundingSourceCandidate[];
} {
  const metadata = response.candidates?.[0]?.groundingMetadata;
  const searchQueries = metadata?.webSearchQueries ?? [];
  const sources: GroundingSourceCandidate[] = [];
  for (const chunk of metadata?.groundingChunks ?? []) {
    if (chunk.web?.uri) {
      sources.push({
        title: chunk.web.title ?? chunk.web.uri,
        url: chunk.web.uri,
      });
    }
  }
  return { searchQueries, sources };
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

export async function generateGroundedAnswer(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    generateContentFn?: (payload: ApprovedAiPayload) => Promise<GenerateContentResponse>;
  },
): Promise<AiDoorResult> {
  const checked = validateAiDoorInput(rawInput);
  if (!checked.ok) return checked;

  let apiKey: string;
  try {
    apiKey = requireGeminiApiKey(options?.env);
  } catch {
    logEvent("ai.failed", { userId: checked.data.userId });
    return { ok: false, error: "Sabi AI is unavailable right now. Please try again later." };
  }

  const { tier, payload } = buildApprovedGeminiPayload(checked.data, options?.env);
  logEvent("ai.requested", { userId: checked.data.userId });

  try {
    const response = options?.generateContentFn
      ? await options.generateContentFn(payload)
      : await new GoogleGenAI({ apiKey }).models.generateContent(payload);
    const { searchQueries, sources } = extractGroundingData(response);
    return {
      ok: true,
      tier,
      model: payload.model,
      text: response.text ?? "",
      searchQueries,
      sources,
    };
  } catch {
    logEvent("ai.failed", { userId: checked.data.userId });
    return {
      ok: false,
      error: "We could not generate an answer right now. Please retry; no Energy was charged.",
    };
  }
}
