import { describe, it, expect } from "vitest";
import {
  MAX_QUESTION_CHARS,
  FREE_DAILY_ENERGY,
  DASHBOARD_NAV_ITEMS,
  validateQuestionLength,
  getModeEnergyCost,
  getChatApiEndpoint,
} from "@/app/dashboard/dashboard-state";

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

  it("F3 routes Gemini to /api/chat by default and DeepSeek to /api/chat/deepseek", () => {
    expect(getChatApiEndpoint("gemini")).toBe("/api/chat");
    expect(getChatApiEndpoint("deepseek")).toBe("/api/chat/deepseek");
  });
});
