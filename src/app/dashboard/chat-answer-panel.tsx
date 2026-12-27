"use client";

import Link from "next/link";
import { useState } from "react";
import {
  FREE_DAILY_ENERGY,
  PHOTO_ENERGY_COST,
  QUESTION_ENERGY_COST,
  RESEARCH_ENERGY_COST,
  formatClassifierMeta,
  formatRouteLabel,
  getChatApiEndpoint,
  type AiProvider,
  type DashboardViewId,
  type PlusStatusView,
} from "./dashboard-state";
import { DEFAULT_CLASSIFIER_MODEL, type AiProviderId, type QuestionComplexity } from "@/config/ai";
import { parseAnswerBlocks, parseInlineEmphasis } from "./format-chat-blocks";
import styles from "./dashboard.module.css";

interface SectionMeta {
  heading: string;
  summary: string;
  details: ReadonlyArray<string>;
}

const SECTION_PANELS: Record<Exclude<DashboardViewId, "chat" | "research">, SectionMeta> = {
  history: {
    heading: "Chat history",
    summary: "Past chats are stored for 90 days so you can revisit explanations before exams.",
    details: ["[No past chats yet]", "Ask your first course question to start a 90-day history."],
  },
  saved: {
    heading: "Saved answers",
    summary: "Save useful explanations and APA 7th edition reference lists for quick revision.",
    details: ["[No saved answers yet]", "Shared read-only links appear here once created."],
  },
  energy: {
    heading: "Energy and daily plan",
    summary: `Free student accounts receive ${FREE_DAILY_ENERGY} Energy at 00:00 West Africa Time each day.`,
    details: [
      `Course question: ${QUESTION_ENERGY_COST} Energy`,
      `Research task: ${RESEARCH_ENERGY_COST} Energy`,
      `Photo question: ${PHOTO_ENERGY_COST} Energy`,
      "Simpler / More detail rewrite: 0 Energy (up to 2 per answer)",
      "Sabi Plus: ₦3,000/week or ₦12,000/month (up to 150 questions/day)",
    ],
  },
  settings: {
    heading: "Settings",
    summary: "Manage low-data mode and review how Sabi handles your study data.",
    details: [
      "Low-data mode sends text only with no animations or extra assets.",
      "Course profile editing (university, department, level) connects in F2.",
    ],
  },
};

export function SectionPanelView(props: {
  view: Exclude<DashboardViewId, "chat" | "research">;
  lowDataMode: boolean;
  plusStatus?: PlusStatusView | null;
  onRefreshPlusStatus?: () => Promise<void>;
  onToggleLowData: () => void;
  onBackToChat: () => void;
}) {
  const panel = SECTION_PANELS[props.view];
  const [cancelling, setCancelling] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);

  const handleCancelRenewal = async () => {
    setCancelling(true);
    setCancelMessage(null);
    try {
      const res = await fetch("/api/payments/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        endsAt?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setCancelMessage(data?.error ?? "Unable to cancel auto-renewal right now.");
      } else {
        const endDate = data.endsAt ? data.endsAt.slice(0, 10) : "the end of your billing period";
        setCancelMessage(`Auto-renewal is off. Your Sabi Plus plan ends on ${endDate}.`);
        if (props.onRefreshPlusStatus) await props.onRefreshPlusStatus();
      }
    } catch {
      setCancelMessage("Network error while updating subscription. Please try again.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <main className={styles.chatContent}>
      <section className={styles.panelCard} aria-label={panel.heading}>
        <h2 style={{ fontSize: "var(--typography-headline-small-font-size)" }}>{panel.heading}</h2>
        <p style={{ fontSize: "var(--typography-body-medium-font-size)" }}>{panel.summary}</p>
        {props.view === "energy" && props.plusStatus?.active && props.plusStatus.plusExpiresAt && (
          <p
            role="status"
            className={styles.banner}
            style={{ fontSize: "var(--typography-body-medium-font-size)" }}
          >
            {props.plusStatus.inGracePeriod
              ? `Grace period active until ${props.plusStatus.graceEndsAt?.slice(0, 10) ?? "3 days"}. Please update your payment method.`
              : props.plusStatus.autoRenew
                ? `Sabi Plus active (renews after ${props.plusStatus.plusExpiresAt.slice(0, 10)}).`
                : `Auto-renewal disabled. Your Sabi Plus plan ends on ${props.plusStatus.plusExpiresAt.slice(0, 10)}.`}
          </p>
        )}
        {cancelMessage && (
          <p
            role="status"
            className={styles.banner}
            style={{ fontSize: "var(--typography-body-medium-font-size)" }}
          >
            {cancelMessage}
          </p>
        )}
        <ul
          style={{
            marginLeft: "var(--space-4)",
            fontSize: "var(--typography-body-medium-font-size)",
          }}
        >
          {panel.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <div className={styles.modeGroup}>
          {props.view === "settings" && (
            <button
              type="button"
              className="button-secondary"
              aria-pressed={props.lowDataMode}
              onClick={props.onToggleLowData}
            >
              Low-data mode: {props.lowDataMode ? "On" : "Off"}
            </button>
          )}
          {props.view === "energy" && (
            <>
              <Link href="/pay" className="button-secondary">
                {props.plusStatus?.inGracePeriod ? "Update payment" : "Upgrade to Sabi Plus"}
              </Link>
              {props.plusStatus?.tier === "plus" && props.plusStatus.autoRenew && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={cancelling}
                  onClick={() => void handleCancelRenewal()}
                >
                  {cancelling ? "Cancelling..." : "Cancel auto-renewal"}
                </button>
              )}
            </>
          )}
          <button type="button" className="button-primary" onClick={props.onBackToChat}>
            Back to Ask Sabi
          </button>
        </div>
        {props.view === "settings" && (
          <p style={{ fontSize: "var(--typography-body-small-font-size)" }}>
            <Link href="/privacy" style={{ textDecoration: "underline" }}>
              Privacy Policy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" style={{ textDecoration: "underline" }}>
              Terms of Service
            </Link>
          </p>
        )}
      </section>
    </main>
  );
}

export interface VerifiedSourceView {
  title: string;
  url: string;
  label: string;
  apaCitation: string;
}

export interface ChatExchangeState {
  threadId?: string | null;
  question: string;
  images?: Array<{ url: string; alt: string }>;
  answer: string;
  routeProvider: AiProviderId | null;
  routeComplexity: QuestionComplexity | null;
  routeModel: string | null;
  routeReason: string | null;
  classifiedBy: "ai" | "rule" | "manual" | null;
  classifierModel: string | null;
  confidenceLabel: string | null;
  sources: VerifiedSourceView[];
  sourcesLoading: boolean;
  isStreaming: boolean;
  error: string | null;
}

interface ParsedChatFrame {
  type: "routed" | "delta" | "done" | "error";
  text?: string;
  provider?: AiProviderId;
  complexity?: QuestionComplexity;
  model?: string;
  reason?: string;
  routeReason?: string;
  classifiedBy?: "ai" | "rule" | "manual";
  classifierModel?: string | null;
  confidenceLabel?: string;
  sources?: VerifiedSourceView[];
  threadId?: string | null;
  error?: string;
}

function applyChatFrame(
  prev: ChatExchangeState | null,
  frame: ParsedChatFrame,
): ChatExchangeState | null {
  if (!prev) return prev;
  if (frame.type === "routed") {
    return {
      ...prev,
      routeProvider: frame.provider ?? prev.routeProvider,
      routeComplexity: frame.complexity ?? prev.routeComplexity,
      routeModel: frame.model ?? prev.routeModel,
      routeReason: frame.reason ?? prev.routeReason,
      classifiedBy: frame.classifiedBy ?? prev.classifiedBy,
      classifierModel:
        frame.classifierModel !== undefined ? frame.classifierModel : prev.classifierModel,
    };
  }
  if (frame.type === "delta" && frame.text) {
    return { ...prev, answer: prev.answer + frame.text };
  }
  if (frame.type === "done") {
    return {
      ...prev,
      isStreaming: false,
      sourcesLoading: false,
      threadId: frame.threadId !== undefined ? frame.threadId : prev.threadId,
      routeProvider: frame.provider ?? prev.routeProvider,
      routeComplexity: frame.complexity ?? prev.routeComplexity,
      routeModel: frame.model ?? prev.routeModel,
      routeReason: frame.routeReason ?? prev.routeReason,
      classifiedBy: frame.classifiedBy ?? prev.classifiedBy,
      classifierModel:
        frame.classifierModel !== undefined ? frame.classifierModel : prev.classifierModel,
      confidenceLabel: frame.confidenceLabel ?? "Not sure",
      sources: frame.sources ?? [],
    };
  }
  if (frame.type === "error") {
    return { ...prev, isStreaming: false, sourcesLoading: false, error: frame.error ?? null };
  }
  return prev;
}

export async function requestChatStream(
  question: string,
  mode: "ask" | "research",
  onUpdate: (updater: (prev: ChatExchangeState | null) => ChatExchangeState | null) => void,
  provider: AiProvider = "auto",
  threadId: string | null = null,
): Promise<{ ok: boolean; threadId: string | null }> {
  const response = await fetch(getChatApiEndpoint(provider), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      mode,
      routingMode: provider,
      threadId: threadId ?? undefined,
      stream: true,
    }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    const msg = data?.error ?? "Unable to answer right now. Please try again.";
    onUpdate((p) => (p ? { ...p, isStreaming: false, sourcesLoading: false, error: msg } : p));
    return { ok: false, threadId: null };
  }
  if (!response.body) throw new Error("Missing response body.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let savedThreadId: string | null = threadId;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const frame = JSON.parse(line) as ParsedChatFrame;
      if (frame.type === "done" && frame.threadId) {
        savedThreadId = frame.threadId;
      }
      onUpdate((prev) => applyChatFrame(prev, frame));
    }
  }
  return { ok: true, threadId: savedThreadId };
}

function renderInlineSegments(text: string) {
  return parseInlineEmphasis(text).map((seg, idx) =>
    seg.emphasized ? (
      <strong key={idx} className={styles.answerEmphasis}>
        {seg.text}
      </strong>
    ) : (
      <span key={idx}>{seg.text}</span>
    ),
  );
}

function FormattedAnswerBody({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  if (!text) {
    return <p className={styles.answerParagraph}>{isStreaming ? "Thinking..." : ""}</p>;
  }
  const blocks = parseAnswerBlocks(text);
  return (
    <div className={styles.answerBody}>
      {blocks.map((block, index) => {
        if (block.type === "title") {
          return (
            <h2 key={index} className={styles.answerTitle}>
              {renderInlineSegments(block.text)}
            </h2>
          );
        }
        if (block.type === "heading") {
          return (
            <h3 key={index} className={styles.answerHeading}>
              {renderInlineSegments(block.text)}
            </h3>
          );
        }
        if (block.type === "numbered-list") {
          return (
            <ol key={index} className={styles.answerList}>
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineSegments(item)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={index} className={styles.answerParagraph}>
            {renderInlineSegments(block.text)}
          </p>
        );
      })}
    </div>
  );
}

export function ChatResponseCard(props: { exchange: ChatExchangeState; onRetry: () => void }) {
  const { exchange } = props;
  const classifierMeta = formatClassifierMeta({
    classifiedBy: exchange.classifiedBy,
    classifierModel: exchange.classifierModel,
    routeReason: exchange.routeReason,
  });
  return (
    <section className={styles.panelCard} aria-label="Sabi answer">
      <p style={{ fontSize: "var(--typography-body-small-font-size)", fontWeight: 600 }}>
        Question: {exchange.question}
      </p>
      {exchange.images && exchange.images.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap: "var(--space-2)",
          }}
        >
          {exchange.images.map((img, idx) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${img.url}-${idx}`}
              src={img.url}
              alt={img.alt}
              style={{
                width: "100%",
                maxHeight: "220px",
                objectFit: "contain",
                border: "var(--border-width-thin) solid var(--color-border)",
              }}
            />
          ))}
        </div>
      )}
      {exchange.routeProvider && exchange.routeComplexity && exchange.routeModel ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "var(--space-2)",
          }}
        >
          <span className={styles.statusChip}>
            {formatRouteLabel({
              provider: exchange.routeProvider,
              complexity: exchange.routeComplexity,
              model: exchange.routeModel,
            })}
          </span>
          {classifierMeta && <span className={styles.charCount}>{classifierMeta}</span>}
        </div>
      ) : (
        exchange.isStreaming && (
          <p role="status" className={styles.charCount}>
            Classifying difficulty with {DEFAULT_CLASSIFIER_MODEL}...
          </p>
        )
      )}
      {exchange.error ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <p role="alert" className={styles.banner}>
            {exchange.error}
          </p>
          <button type="button" className="button-secondary" onClick={props.onRetry}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <FormattedAnswerBody text={exchange.answer} isStreaming={exchange.isStreaming} />
          {exchange.sourcesLoading ? (
            <p role="status" className={styles.charCount}>
              Sources loading
            </p>
          ) : (
            exchange.confidenceLabel && (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                <span className={styles.statusChip}>{exchange.confidenceLabel}</span>
                {exchange.sources.length > 0 && (
                  <ul
                    style={{
                      marginLeft: "var(--space-4)",
                      fontSize: "var(--typography-body-small-font-size)",
                    }}
                  >
                    {exchange.sources.map((src) => (
                      <li key={src.url}>
                        <strong>{src.label}:</strong>{" "}
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ textDecoration: "underline" }}
                        >
                          {src.apaCitation}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}
