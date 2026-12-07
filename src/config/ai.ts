import { z } from "zod";

export type AiModelTier = "flash" | "long";

export const DEFAULT_FLASH_MODEL = "gemini-3.6-flash";
export const DEFAULT_LONG_MODEL = "gemini-3.8-flash";

const FORBIDDEN_MODEL_PATTERN = /(gemini-2\.5|-pro(?:-|$))/i;

const aiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL_FLASH: z.string().trim().optional(),
  GEMINI_MODEL_LONG: z.string().trim().optional(),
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
