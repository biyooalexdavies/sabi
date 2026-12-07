import { describe, it, expect } from "vitest";
import { buildApprovedGeminiPayload, sanitizeChatText } from "@/server/ai-door";
import { parseAnswerBlocks, parseInlineEmphasis } from "@/app/dashboard/format-chat-blocks";

describe("F3 Structured Chat Output Formatting", () => {
  it("strips asterisks and replaces em/en dashes while keeping numeric ranges intact", () => {
    const raw = "**Gross Domestic Product** — total output (2020–2024) — *final goods* only.";
    const cleaned = sanitizeChatText(raw);
    expect(cleaned).not.toContain("*");
    expect(cleaned).not.toContain("\u2014");
    expect(cleaned).not.toContain("\u2013");
    expect(cleaned).toBe("Gross Domestic Product, total output (2020-2024), final goods only.");
  });

  it("parses title, section headings, standard paragraphs, emphasis, and numbered lists", () => {
    const sample = [
      "# Understanding Inflation",
      "",
      "## Core Concept",
      "__Inflation__ is a sustained rise in prices across an economy — measured yearly.",
      "",
      "## Main Causes",
      "1. __Demand-Pull Inflation__: Spending grows faster than supply.",
      "2. **Cost-Push Inflation**: Higher input prices raise costs.",
    ].join("\n");

    const blocks = parseAnswerBlocks(sample);
    expect(blocks).toEqual([
      { type: "title", text: "Understanding Inflation" },
      { type: "heading", text: "Core Concept" },
      {
        type: "paragraph",
        text: "__Inflation__ is a sustained rise in prices across an economy, measured yearly.",
      },
      { type: "heading", text: "Main Causes" },
      {
        type: "numbered-list",
        items: [
          "__Demand-Pull Inflation__: Spending grows faster than supply.",
          "Cost-Push Inflation: Higher input prices raise costs.",
        ],
      },
    ]);

    expect(parseInlineEmphasis("__Inflation__ raises __general prices__.")).toEqual([
      { text: "Inflation", emphasized: true },
      { text: " raises ", emphasized: false },
      { text: "general prices", emphasized: true },
      { text: ".", emphasized: false },
    ]);
  });

  it("enforces no-fluff, no-asterisk, no-em-dash, and structured paragraph rules in systemInstruction", () => {
    const { payload } = buildApprovedGeminiPayload({
      userId: "usr_fmt_1",
      question: "Explain opportunity cost",
      mode: "ask",
    });
    expect(payload.config.systemInstruction).toContain(
      "Do not write greetings, filler, or closing remarks",
    );
    expect(payload.config.systemInstruction).toContain("Never use asterisk");
    expect(payload.config.systemInstruction).toContain("never use em dashes");
    expect(payload.config.systemInstruction).toContain("numbered lists");
  });
});
