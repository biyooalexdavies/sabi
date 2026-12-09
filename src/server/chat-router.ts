import { z } from "zod";
import {
  type AiModelTier,
  type AiProviderId,
  type AiRouteDecision,
  type QuestionComplexity,
  type RoutingMode,
} from "@/config/ai";
import {
  resolveRouteWithAiClassifier,
  type ClassificationOrigin,
  type ClassifierRouteResolution,
} from "@/server/ai-classifier";
import {
  runSabiChat,
  streamSabiChat,
  type ChatServiceResult,
  type ChatStreamFrame,
  type CheckedChatSource,
  type ConfidenceLabel,
} from "@/server/chat";
import { runDeepSeekChat, streamDeepSeekChat } from "@/server/deepseek-door";
import { F3_MAX_QUESTION_CHARS } from "@/server/limits";

const routedChatInputSchema = z.object({
  userId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  question: z.string().trim().min(1).max(F3_MAX_QUESTION_CHARS),
  mode: z.enum(["ask", "research"]).default("ask"),
  routingMode: z.enum(["auto", "gemini", "deepseek"]).default("auto"),
  level: z.enum(["100L", "200L", "300L", "400L", "500L", "600L"]).optional(),
  department: z.string().trim().max(80).optional(),
});

export type ValidatedRoutedInput = z.infer<typeof routedChatInputSchema>;

export type RoutedChatResult =
  | (Extract<ChatServiceResult, { ok: true }> & {
      provider: AiProviderId;
      complexity: QuestionComplexity;
      model: string;
      routeReason: string;
      classifiedBy: ClassificationOrigin;
      classifierModel: string | null;
    })
  | {
      ok: false;
      provider?: AiProviderId;
      complexity?: QuestionComplexity;
      error: string;
    };

export type RoutedChatStreamFrame =
  | {
      type: "routed";
      provider: AiProviderId;
      complexity: QuestionComplexity;
      tier: AiModelTier;
      model: string;
      reason: string;
      classifiedBy: ClassificationOrigin;
      classifierModel: string | null;
    }
  | { type: "delta"; text: string }
  | {
      type: "done";
      provider: AiProviderId;
      complexity: QuestionComplexity;
      tier: AiModelTier;
      model: string;
      routeReason: string;
      classifiedBy: ClassificationOrigin;
      classifierModel: string | null;
      confidenceLabel: ConfidenceLabel;
      sources: CheckedChatSource[];
      searchEntryPointHtml: string | null;
    }
  | { type: "error"; error: string };

export interface RoutedChatDeps {
  env?: Record<string, string | undefined>;
  classifyRouteFn?: (options: {
    mode: "ask" | "research";
    question: string;
    routingMode: RoutingMode;
  }) => Promise<ClassifierRouteResolution>;
  runGeminiFn?: (input: unknown) => Promise<ChatServiceResult>;
  runDeepSeekFn?: (input: unknown, tier: AiModelTier) => Promise<ChatServiceResult>;
  streamGeminiFn?: (input: unknown) => AsyncIterable<ChatStreamFrame>;
  streamDeepSeekFn?: (input: unknown, tier: AiModelTier) => AsyncIterable<ChatStreamFrame>;
}

function validateRoutedInput(
  rawInput: unknown,
): { ok: true; data: ValidatedRoutedInput } | { ok: false; error: string } {
  const parsed = routedChatInputSchema.safeParse(rawInput);
  if (parsed.success) return { ok: true, data: parsed.data };
  const tooLong = parsed.error.issues.some((i) => i.code === "too_big");
  const error = tooLong
    ? `Your question exceeds ${F3_MAX_QUESTION_CHARS} characters. Please shorten it and try again.`
    : "Please enter a valid study question and try again.";
  return { ok: false, error };
}

function buildProviderInput(data: ValidatedRoutedInput) {
  return {
    userId: data.userId,
    question: data.question,
    mode: data.mode,
    level: data.level,
    department: data.department,
  };
}

async function resolveRouteForChat(
  data: ValidatedRoutedInput,
  deps?: RoutedChatDeps,
): Promise<ClassifierRouteResolution> {
  const options = {
    mode: data.mode,
    question: data.question,
    routingMode: data.routingMode as RoutingMode,
  };
  if (deps?.classifyRouteFn) return deps.classifyRouteFn(options);
  return resolveRouteWithAiClassifier(options, { env: deps?.env });
}

/**
 * Executes a non-streaming Sabi chat request via the complexity-selected AI provider.
 */
export async function runRoutedChat(
  rawInput: unknown,
  deps?: RoutedChatDeps,
): Promise<RoutedChatResult> {
  const checked = validateRoutedInput(rawInput);
  if (!checked.ok) return checked;

  const { decision, classifiedBy, classifierModel } = await resolveRouteForChat(checked.data, deps);
  const providerInput = buildProviderInput(checked.data);

  const result =
    decision.provider === "deepseek"
      ? deps?.runDeepSeekFn
        ? await deps.runDeepSeekFn(providerInput, decision.tier)
        : await runDeepSeekChat(providerInput, { env: deps?.env, tierOverride: decision.tier })
      : deps?.runGeminiFn
        ? await deps.runGeminiFn(providerInput)
        : await runSabiChat(providerInput, { env: deps?.env });

  if (!result.ok) {
    return {
      ok: false,
      provider: decision.provider,
      complexity: decision.complexity,
      error: result.error,
    };
  }

  return {
    ...result,
    provider: decision.provider,
    complexity: decision.complexity,
    model: decision.model,
    routeReason: decision.reason,
    classifiedBy,
    classifierModel,
  };
}

function openProviderStream(
  decision: AiRouteDecision,
  providerInput: ReturnType<typeof buildProviderInput>,
  deps?: RoutedChatDeps,
): AsyncIterable<ChatStreamFrame> {
  if (decision.provider === "deepseek") {
    return deps?.streamDeepSeekFn
      ? deps.streamDeepSeekFn(providerInput, decision.tier)
      : streamDeepSeekChat(providerInput, { env: deps?.env, tierOverride: decision.tier });
  }
  return deps?.streamGeminiFn
    ? deps.streamGeminiFn(providerInput)
    : streamSabiChat(providerInput, { env: deps?.env });
}

/**
 * Streams a Sabi chat response, emitting the chosen route before provider output deltas.
 */
export async function* streamRoutedChat(
  rawInput: unknown,
  deps?: RoutedChatDeps,
): AsyncGenerator<RoutedChatStreamFrame> {
  const checked = validateRoutedInput(rawInput);
  if (!checked.ok) {
    yield { type: "error", error: checked.error };
    return;
  }
  const { decision, classifiedBy, classifierModel } = await resolveRouteForChat(checked.data, deps);
  yield {
    type: "routed",
    provider: decision.provider,
    complexity: decision.complexity,
    tier: decision.tier,
    model: decision.model,
    reason: decision.reason,
    classifiedBy,
    classifierModel,
  };
  for await (const frame of openProviderStream(decision, buildProviderInput(checked.data), deps)) {
    if (frame.type === "error") {
      yield { type: "error", error: frame.error };
      return;
    }
    if (frame.type === "delta") {
      yield { type: "delta", text: frame.text };
      continue;
    }
    yield {
      type: "done",
      provider: decision.provider,
      complexity: decision.complexity,
      tier: frame.tier,
      model: decision.model,
      routeReason: decision.reason,
      classifiedBy,
      classifierModel,
      confidenceLabel: frame.confidenceLabel,
      sources: frame.sources,
      searchEntryPointHtml: frame.searchEntryPointHtml,
    };
  }
}
