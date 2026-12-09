import { describe, it, expect } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import {
  DEFAULT_CLASSIFIER_MODEL,
  DEFAULT_DEEPSEEK_LONG_MODEL,
  DEFAULT_FLASH_MODEL,
  getClassifierModelId,
} from "@/config/ai";
import {
  buildApprovedClassifierPayload,
  resolveRouteWithAiClassifier,
} from "@/server/ai-classifier";
import { runRoutedChat, streamRoutedChat, type RoutedChatStreamFrame } from "@/server/chat-router";
import { Q1_CLASSIFIER_TIMEOUT_MS } from "@/server/limits";

describe("F3 Gemini 3.1 Flash-Lite Classifier Routing", () => {
  it("loads GEMINI_MODEL_CLASSIFIER with gemini-3.1-flash-lite default and enforces PRD 4.2 guards", () => {
    expect(Q1_CLASSIFIER_TIMEOUT_MS).toBe(2000);
    expect(getClassifierModelId({})).toBe(DEFAULT_CLASSIFIER_MODEL);
    expect(getClassifierModelId({ GEMINI_MODEL_CLASSIFIER: "gemini-3.1-flash-lite" })).toBe(
      "gemini-3.1-flash-lite",
    );
    expect(() =>
      getClassifierModelId({ GEMINI_MODEL_CLASSIFIER: "gemini-2.5-flash-lite" }),
    ).toThrow("PRD 4.2");
  });

  it("Q12 scrubs inline email and phone numbers from classifier payload", () => {
    const inlineEmail = "student.rep@unilag.edu.ng";
    const inlinePhone = "+2348012345678";
    const payload = buildApprovedClassifierPayload(
      `Explain Bayes theorem and reply to ${inlineEmail} or ${inlinePhone}`,
      {},
    );
    expect(payload.model).toBe(DEFAULT_CLASSIFIER_MODEL);
    expect(payload.contents).toContain("[redacted-email]");
    expect(payload.contents).toContain("[redacted-phone]");
    expect(payload.contents).not.toContain(inlineEmail);
    expect(payload.contents).not.toContain(inlinePhone);
    expect(payload.config.responseMimeType).toBe("application/json");
  });

  it("uses Gemini 3.1 Flash-Lite semantically for Ask prompts and routes easy -> Gemini, complex -> DeepSeek", async () => {
    const shortHardPrompt = "Solve the Schrodinger equation for a 1D infinite square well.";
    const complexResolution = await resolveRouteWithAiClassifier(
      { mode: "ask", question: shortHardPrompt, routingMode: "auto" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        classifyPayloadFn: async (payload) => {
          expect(payload.model).toBe(DEFAULT_CLASSIFIER_MODEL);
          return {
            text: JSON.stringify({
              complexity: "complex",
              reason: "Quantum physics differential equation",
            }),
          } as GenerateContentResponse;
        },
      },
    );
    expect(complexResolution.classifiedBy).toBe("ai");
    expect(complexResolution.classifierModel).toBe(DEFAULT_CLASSIFIER_MODEL);
    expect(complexResolution.decision.provider).toBe("deepseek");
    expect(complexResolution.decision.model).toBe(DEFAULT_DEEPSEEK_LONG_MODEL);
    expect(complexResolution.decision.complexity).toBe("complex");

    const wordyEasyPrompt =
      "Please tell me in simple terms what a noun is because I keep forgetting the basic classroom definition and just want a quick everyday example before my lecture starts soon";
    const easyResolution = await resolveRouteWithAiClassifier(
      { mode: "ask", question: wordyEasyPrompt, routingMode: "auto" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        classifyPayloadFn: async () =>
          ({
            text: '```json\n{"complexity":"easy","reason":"Basic grammar definition"}\n```',
          }) as GenerateContentResponse,
      },
    );
    expect(easyResolution.classifiedBy).toBe("ai");
    expect(easyResolution.decision.provider).toBe("gemini");
    expect(easyResolution.decision.model).toBe(DEFAULT_FLASH_MODEL);
    expect(easyResolution.decision.complexity).toBe("easy");
  });

  it("skips classifier in Research or manual modes and falls back gracefully on outage or bad JSON", async () => {
    let called = false;
    const research = await resolveRouteWithAiClassifier(
      { mode: "research", question: "Macroeconomic stabilization", routingMode: "auto" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        classifyPayloadFn: async () => {
          called = true;
          return { text: '{"complexity":"easy","reason":"unused"}' } as GenerateContentResponse;
        },
      },
    );
    expect(called).toBe(false);
    expect(research.classifiedBy).toBe("rule");
    expect(research.decision.provider).toBe("deepseek");

    const outageFallback = await resolveRouteWithAiClassifier(
      { mode: "ask", question: "Compare mitosis and meiosis.", routingMode: "auto" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        classifyPayloadFn: async () => {
          throw new Error("429 timeout");
        },
      },
    );
    expect(outageFallback.classifiedBy).toBe("rule");
    expect(outageFallback.classifierModel).toBeNull();
    expect(outageFallback.decision.provider).toBe("deepseek");

    const badJsonFallback = await resolveRouteWithAiClassifier(
      { mode: "ask", question: "What is osmosis?", routingMode: "auto" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        classifyPayloadFn: async () => ({ text: "not json" }) as GenerateContentResponse,
      },
    );
    expect(badJsonFallback.classifiedBy).toBe("rule");
    expect(badJsonFallback.decision.provider).toBe("gemini");
  });

  it("emits classifiedBy and classifierModel through runRoutedChat and streamRoutedChat", async () => {
    const jsonRes = await runRoutedChat(
      { userId: "usr_cls_1", question: "Solve eigenvalue decomposition", mode: "ask" },
      {
        classifyRouteFn: async () => ({
          classifiedBy: "ai",
          classifierModel: DEFAULT_CLASSIFIER_MODEL,
          decision: {
            provider: "deepseek",
            complexity: "complex",
            tier: "long",
            model: DEFAULT_DEEPSEEK_LONG_MODEL,
            reason: "Linear algebra derivation",
          },
        }),
        runDeepSeekFn: async () => ({
          ok: true,
          tier: "long",
          text: "# Eigenvalue Decomposition\n\nSteps follow.",
          confidenceLabel: "Not sure",
          sources: [],
          searchEntryPointHtml: null,
        }),
      },
    );
    expect(jsonRes.ok).toBe(true);
    if (jsonRes.ok) {
      expect(jsonRes.classifiedBy).toBe("ai");
      expect(jsonRes.classifierModel).toBe(DEFAULT_CLASSIFIER_MODEL);
    }

    const frames: RoutedChatStreamFrame[] = [];
    for await (const frame of streamRoutedChat(
      { userId: "usr_cls_2", question: "What is ATP?", mode: "ask" },
      {
        classifyRouteFn: async () => ({
          classifiedBy: "ai",
          classifierModel: DEFAULT_CLASSIFIER_MODEL,
          decision: {
            provider: "gemini",
            complexity: "easy",
            tier: "flash",
            model: DEFAULT_FLASH_MODEL,
            reason: "Single biology definition",
          },
        }),
        streamGeminiFn: async function* () {
          yield { type: "delta", text: "Adenosine triphosphate." };
          yield {
            type: "done",
            tier: "flash",
            confidenceLabel: "Not sure",
            sources: [],
            searchEntryPointHtml: null,
          };
        },
      },
    )) {
      frames.push(frame);
    }
    expect(frames[0]?.type).toBe("routed");
    if (frames[0]?.type === "routed") {
      expect(frames[0].classifiedBy).toBe("ai");
      expect(frames[0].classifierModel).toBe(DEFAULT_CLASSIFIER_MODEL);
    }
  });
});
