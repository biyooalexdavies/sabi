import {
  getDeepSeekModelForTier,
  getModelIdForTier,
  type AiModelTier,
  type AiProviderId,
} from "@/config/ai";
import type { CheckedChatSource, ConfidenceLabel } from "@/server/chat";
import { getDefaultChatStore, type ChatStore, type SaveExchangeInput } from "@/server/chat-store";

interface PersistedFrameLike {
  type: string;
  text?: string;
  provider?: AiProviderId;
  complexity?: "easy" | "complex";
  tier?: AiModelTier;
  model?: string;
  routeReason?: string;
  classifiedBy?: "ai" | "rule" | "manual";
  classifierModel?: string | null;
  confidenceLabel?: ConfidenceLabel;
  sources?: CheckedChatSource[];
  searchEntryPointHtml?: string | null;
  error?: string;
}

/**
 * Saves a completed question/answer exchange without failing the response if persistence errors.
 */
export async function persistCompletedChatExchange(
  input: SaveExchangeInput,
  store: ChatStore = getDefaultChatStore(),
): Promise<string | null> {
  if (!input.answer.trim()) return null;
  try {
    const saved = await store.saveExchange(input);
    return saved.threadId;
  } catch {
    return null;
  }
}

function resolveModelName(frame: PersistedFrameLike, provider: AiProviderId): string {
  if (frame.model) return frame.model;
  const tier = frame.tier ?? "flash";
  return provider === "deepseek" ? getDeepSeekModelForTier(tier) : getModelIdForTier(tier);
}

/**
 * Streams NDJSON frames while persisting the completed answer and attaching threadId to "done".
 */
export function createPersistedNdjsonResponse<T extends PersistedFrameLike>(options: {
  frames: AsyncIterable<T>;
  userId: string;
  threadId?: string | null;
  question: string;
  mode: "ask" | "research";
  defaultProvider: AiProviderId;
  store?: ChatStore;
}): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let answer = "";
      let activeProvider: AiProviderId = options.defaultProvider;
      try {
        for await (const frame of options.frames) {
          if (frame.type === "routed" && frame.provider) {
            activeProvider = frame.provider;
            answer = "";
          } else if (frame.type === "delta" && frame.text) {
            answer += frame.text;
          } else if (frame.type === "done") {
            const provider = frame.provider ?? activeProvider;
            const savedThreadId = await persistCompletedChatExchange(
              {
                userId: options.userId,
                threadId: options.threadId,
                question: options.question,
                answer,
                mode: options.mode,
                provider,
                model: resolveModelName(frame, provider),
                complexity: frame.complexity ?? null,
                routeReason: frame.routeReason ?? null,
                classifiedBy: frame.classifiedBy ?? "manual",
                classifierModel: frame.classifierModel ?? null,
                confidenceLabel: frame.confidenceLabel ?? null,
                sources: frame.sources ?? [],
                searchEntryPointHtml: frame.searchEntryPointHtml ?? null,
              },
              options.store,
            );
            controller.enqueue(
              encoder.encode(`${JSON.stringify({ ...frame, threadId: savedThreadId })}\n`),
            );
            continue;
          }
          controller.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
        }
      } catch {
        const err = {
          type: "error",
          error: "We could not generate an answer right now. Please retry; no Energy was charged.",
        };
        controller.enqueue(encoder.encode(`${JSON.stringify(err)}\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
