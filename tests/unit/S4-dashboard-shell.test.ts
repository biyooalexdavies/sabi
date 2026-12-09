import { describe, it, expect } from "vitest";
import {
  MAX_QUESTION_CHARS,
  FREE_DAILY_ENERGY,
  DASHBOARD_NAV_ITEMS,
  validateQuestionLength,
  getModeEnergyCost,
  getChatApiEndpoint,
  previewRouteDecision,
  formatRouteLabel,
  formatClassifierMeta,
} from "@/app/dashboard/dashboard-state";
import {
  DEFAULT_CLASSIFIER_MODEL,
  DEFAULT_DEEPSEEK_LONG_MODEL,
  DEFAULT_FLASH_MODEL,
} from "@/config/ai";

describe("S4 Dashboard Shell Rules and Boundaries", () => {
  it("F3 accepts 2,000 characters and rejects 2,001 characters with a clear limit message", () => {
    expect(MAX_QUESTION_CHARS).toBe(2000);
    expect(validateQuestionLength("a".repeat(2000)).ok).toBe(true);
    const overLimit = validateQuestionLength("a".repeat(2001));
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) {
      expect(overLimit.error).toContain("2000");
    }
  });

  it("F6 S4 provides 10 daily Energy defaults, mode costs, and all 6 navigation sections", () => {
    expect(FREE_DAILY_ENERGY).toBe(10);
    expect(getModeEnergyCost("ask")).toBe(1);
    expect(getModeEnergyCost("research")).toBe(3);
    expect(DASHBOARD_NAV_ITEMS.map((item) => item.id)).toEqual([
      "chat",
      "research",
      "history",
      "saved",
      "energy",
      "settings",
    ]);
  });

  it("F3 routes auto to /api/chat/auto and previews Easy -> Gemini and Complex -> DeepSeek", () => {
    expect(getChatApiEndpoint("auto")).toBe("/api/chat/auto");
    expect(getChatApiEndpoint("gemini")).toBe("/api/chat");
    expect(getChatApiEndpoint("deepseek")).toBe("/api/chat/deepseek");

    const easyPreview = previewRouteDecision("What is GDP?", "ask", "auto");
    expect(easyPreview.provider).toBe("gemini");
    expect(easyPreview.complexity).toBe("easy");
    expect(formatRouteLabel(easyPreview)).toBe(`Easy -> Gemini (${DEFAULT_FLASH_MODEL})`);

    const complexPreview = previewRouteDecision(
      "Compare passive diffusion and active transport for 200L Biology.",
      "ask",
      "auto",
    );
    expect(complexPreview.provider).toBe("deepseek");
    expect(complexPreview.complexity).toBe("complex");
    expect(formatRouteLabel(complexPreview)).toBe(
      `Complex -> DeepSeek (${DEFAULT_DEEPSEEK_LONG_MODEL})`,
    );
    expect(
      formatClassifierMeta({
        classifiedBy: "ai",
        classifierModel: DEFAULT_CLASSIFIER_MODEL,
        routeReason: "Differential equation solving",
      }),
    ).toBe(`Classified by ${DEFAULT_CLASSIFIER_MODEL}: Differential equation solving`);
    expect(
      formatClassifierMeta({
        classifiedBy: "rule",
        classifierModel: null,
        routeReason: "Research mode requires deeper synthesis",
      }),
    ).toBe("Fallback rule: Research mode requires deeper synthesis");
  });
});
