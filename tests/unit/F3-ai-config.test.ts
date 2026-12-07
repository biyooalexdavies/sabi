import { describe, it, expect } from "vitest";
import {
  DEFAULT_FLASH_MODEL,
  DEFAULT_LONG_MODEL,
  getAiConfig,
  requireGeminiApiKey,
  selectModelTier,
  getModelIdForTier,
} from "@/config/ai";
import {
  Q1_FIRST_WORDS_TIMEOUT_MS,
  Q1_COMPLETE_ANSWER_TIMEOUT_MS,
  Q11_CITATION_CHECK_TIMEOUT_MS,
  F3_MAX_QUESTION_CHARS,
  Q6_MAX_ANSWER_WORDS,
  F6_FREE_DAILY_ENERGY,
  F6_QUESTION_ENERGY_COST,
  F6_RESEARCH_ENERGY_COST,
} from "@/server/limits";

describe("F3 AI Model Config and PRD Limits", () => {
  it("loads Gemini API key and flash/long model tiers with approved defaults", () => {
    const defaults = getAiConfig({});
    expect(defaults.apiKey).toBeNull();
    expect(defaults.models.flash).toBe(DEFAULT_FLASH_MODEL);
    expect(defaults.models.long).toBe(DEFAULT_LONG_MODEL);

    const configured = getAiConfig({
      GEMINI_API_KEY: "  test-api-key-value  ",
      GEMINI_MODEL_FLASH: "gemini-3.6-flash",
      GEMINI_MODEL_LONG: "gemini-3.8-flash",
    });
    expect(configured.apiKey).toBe("test-api-key-value");
    expect(getModelIdForTier("flash", { GEMINI_MODEL_FLASH: "gemini-3.6-flash" })).toBe(
      "gemini-3.6-flash",
    );
    expect(selectModelTier({ mode: "ask" })).toBe("flash");
    expect(selectModelTier({ mode: "research" })).toBe("long");
  });

  it("rejects missing API keys with a Q13 safe error and blocks forbidden PRD 4.2 models", () => {
    expect(() => requireGeminiApiKey({})).toThrow("not configured");
    expect(() => getAiConfig({ GEMINI_MODEL_FLASH: "gemini-2.5-flash" })).toThrow("PRD 4.2");
    expect(() => getAiConfig({ GEMINI_MODEL_LONG: "gemini-3.1-pro-preview" })).toThrow("PRD 4.2");
  });

  it("exposes exact PRD numeric limits in src/server/limits.ts", () => {
    expect(Q1_FIRST_WORDS_TIMEOUT_MS).toBe(5000);
    expect(Q1_COMPLETE_ANSWER_TIMEOUT_MS).toBe(20000);
    expect(Q11_CITATION_CHECK_TIMEOUT_MS).toBe(15000);
    expect(F3_MAX_QUESTION_CHARS).toBe(2000);
    expect(Q6_MAX_ANSWER_WORDS).toBe(600);
    expect(F6_FREE_DAILY_ENERGY).toBe(10);
    expect(F6_QUESTION_ENERGY_COST).toBe(1);
    expect(F6_RESEARCH_ENERGY_COST).toBe(3);
  });
});
