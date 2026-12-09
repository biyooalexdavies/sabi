import { z } from "zod";

export type AiModelTier = "flash" | "long";

export const DEFAULT_FLASH_MODEL = "gemini-3.6-flash";
export const DEFAULT_LONG_MODEL = "gemini-3.8-flash";
export const DEFAULT_CLASSIFIER_MODEL = "gemini-3.1-flash-lite";

const FORBIDDEN_MODEL_PATTERN = /(gemini-2\.5|-pro(?:-|$))/i;

const aiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL_FLASH: z.string().trim().optional(),
  GEMINI_MODEL_LONG: z.string().trim().optional(),
  GEMINI_MODEL_CLASSIFIER: z.string().trim().optional(),
});

export interface AiRuntimeConfig {
  apiKey: string | null;
  models: Record<AiModelTier, string>;
}

function resolveModelId(candidate: string | undefined, fallback: string): string {
  const value = candidate && candidate.length > 0 ? candidate : fallback;
  if (FORBIDDEN_MODEL_PATTERN.test(value)) {
    throw new Error("Configured AI model violates PRD 4.2 launch model rules.");
  }
  return value;
}

export function getAiConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): AiRuntimeConfig {
  const parsed = aiEnvSchema.parse(rawEnv);
  const apiKey =
    parsed.GEMINI_API_KEY && parsed.GEMINI_API_KEY.length > 0 ? parsed.GEMINI_API_KEY : null;

  return {
    apiKey,
    models: {
      flash: resolveModelId(parsed.GEMINI_MODEL_FLASH, DEFAULT_FLASH_MODEL),
      long: resolveModelId(parsed.GEMINI_MODEL_LONG, DEFAULT_LONG_MODEL),
    },
  };
}

export function requireGeminiApiKey(
  rawEnv: Record<string, string | undefined> = process.env,
): string {
  const config = getAiConfig(rawEnv);
  if (!config.apiKey) {
    throw new Error("AI service is not configured yet. Please try again later.");
  }
  return config.apiKey;
}

export function selectModelTier(options: {
  mode: "ask" | "research";
  question?: string;
}): AiModelTier {
  if (options.mode === "research") {
    return "long";
  }
  return "flash";
}

export function getModelIdForTier(
  tier: AiModelTier,
  rawEnv: Record<string, string | undefined> = process.env,
): string {
  return getAiConfig(rawEnv).models[tier];
}

export function getClassifierModelId(
  rawEnv: Record<string, string | undefined> = process.env,
): string {
  const parsed = aiEnvSchema.parse(rawEnv);
  return resolveModelId(parsed.GEMINI_MODEL_CLASSIFIER, DEFAULT_CLASSIFIER_MODEL);
}

export const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_DEEPSEEK_FLASH_MODEL = "deepseek-flash";
export const DEFAULT_DEEPSEEK_LONG_MODEL = "deepseek-v4-pro";

const deepSeekEnvSchema = z.object({
  DEEPSEEK_API_KEY: z.string().trim().optional(),
  DEEPSEEK_BASE_URL: z.string().trim().optional(),
  DEEPSEEK_MODEL_FLASH: z.string().trim().optional(),
  DEEPSEEK_MODEL_LONG: z.string().trim().optional(),
});

export interface DeepSeekRuntimeConfig {
  apiKey: string | null;
  baseUrl: string;
  models: Record<AiModelTier, string>;
}

function resolveDeepSeekValue(candidate: string | undefined, fallback: string): string {
  return candidate && candidate.length > 0 ? candidate : fallback;
}

export function getDeepSeekConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): DeepSeekRuntimeConfig {
  const parsed = deepSeekEnvSchema.parse(rawEnv);
  const apiKey =
    parsed.DEEPSEEK_API_KEY && parsed.DEEPSEEK_API_KEY.length > 0 ? parsed.DEEPSEEK_API_KEY : null;

  return {
    apiKey,
    baseUrl: resolveDeepSeekValue(parsed.DEEPSEEK_BASE_URL, DEFAULT_DEEPSEEK_BASE_URL),
    models: {
      flash: resolveDeepSeekValue(parsed.DEEPSEEK_MODEL_FLASH, DEFAULT_DEEPSEEK_FLASH_MODEL),
      long: resolveDeepSeekValue(parsed.DEEPSEEK_MODEL_LONG, DEFAULT_DEEPSEEK_LONG_MODEL),
    },
  };
}

export function requireDeepSeekApiKey(
  rawEnv: Record<string, string | undefined> = process.env,
): string {
  const config = getDeepSeekConfig(rawEnv);
  if (!config.apiKey) {
    throw new Error("AI service is not configured yet. Please try again later.");
  }
  return config.apiKey;
}

export function getDeepSeekModelForTier(
  tier: AiModelTier,
  rawEnv: Record<string, string | undefined> = process.env,
): string {
  return getDeepSeekConfig(rawEnv).models[tier];
}

export type AiProviderId = "gemini" | "deepseek";
export type RoutingMode = "auto" | AiProviderId;
export type QuestionComplexity = "easy" | "complex";

export const EASY_QUESTION_MAX_WORDS = 30;

const COMPLEX_CUE_PATTERN =
  /\b(compare|contrast|analy[sz]e|evaluate|derive|prove|debug|implement|design|critique|synthesi[sz]e|step[- ]by[- ]step|step by step|mechanism|trade[- ]?offs?|algorithm|differential|theorem|thesis)\b/i;

export interface AiRouteDecision {
  provider: AiProviderId;
  complexity: QuestionComplexity;
  tier: AiModelTier;
  model: string;
  reason: string;
}

function countQuestionWords(question: string): number {
  const trimmed = question.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function detectComplexityReason(options: { mode: "ask" | "research"; question: string }): {
  complexity: QuestionComplexity;
  reason: string;
} {
  if (options.mode === "research") {
    return { complexity: "complex", reason: "Research mode requires deeper synthesis" };
  }
  const words = countQuestionWords(options.question);
  if (words > EASY_QUESTION_MAX_WORDS) {
    return {
      complexity: "complex",
      reason: `Over ${EASY_QUESTION_MAX_WORDS} words (${words} words)`,
    };
  }
  const questionMarks = (options.question.match(/\?/g) ?? []).length;
  if (questionMarks >= 2) {
    return { complexity: "complex", reason: "Multi-part question" };
  }
  if (COMPLEX_CUE_PATTERN.test(options.question)) {
    return { complexity: "complex", reason: "Analytical or multi-step prompt" };
  }
  return { complexity: "easy", reason: "Short single-topic question" };
}

/**
 * Classifies a student question as "easy" or "complex" for model routing.
 */
export function classifyQuestionComplexity(options: {
  mode: "ask" | "research";
  question: string;
}): QuestionComplexity {
  return detectComplexityReason(options).complexity;
}

function buildProviderDecision(
  provider: AiProviderId,
  complexity: QuestionComplexity,
  tier: AiModelTier,
  reason: string,
  rawEnv?: Record<string, string | undefined>,
): AiRouteDecision {
  const model =
    provider === "deepseek"
      ? getDeepSeekModelForTier(tier, rawEnv)
      : getModelIdForTier(tier, rawEnv);
  return { provider, complexity, tier, model, reason };
}

/**
 * Routes complex questions to DeepSeek (stronger model) and easy questions to Gemini (weaker/fast model).
 */
export function resolveAiRoute(
  options: {
    mode: "ask" | "research";
    question: string;
    routingMode?: RoutingMode;
  },
  rawEnv: Record<string, string | undefined> = process.env,
): AiRouteDecision {
  const { complexity, reason } = detectComplexityReason(options);
  const routingMode = options.routingMode ?? "auto";

  if (routingMode === "gemini") {
    const tier = selectModelTier({ mode: options.mode, question: options.question });
    return buildProviderDecision("gemini", complexity, tier, "Manual Gemini selection", rawEnv);
  }
  if (routingMode === "deepseek") {
    const tier: AiModelTier = complexity === "complex" ? "long" : "flash";
    return buildProviderDecision("deepseek", complexity, tier, "Manual DeepSeek selection", rawEnv);
  }
  if (complexity === "complex") {
    return buildProviderDecision("deepseek", complexity, "long", reason, rawEnv);
  }
  return buildProviderDecision("gemini", complexity, "flash", reason, rawEnv);
}
