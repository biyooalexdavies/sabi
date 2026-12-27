"use client";

import type { RecentChatSummary } from "./dashboard-state";
import styles from "./dashboard.module.css";

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function formatProviderBadge(provider: string | null, model: string | null): string | null {
  if (!provider) return null;
  const label = provider === "deepseek" ? "DeepSeek" : "Gemini";
  return model ? `${label} (${model})` : label;
}

export function HistoryPanelView(props: {
  threads: RecentChatSummary[];
  loading: boolean;
  onOpenThread: (threadId: string, mode: string) => void;
  onDeleteThread: (threadId: string) => void;
  onBackToChat: () => void;
}) {
  return (
    <main className={styles.chatContent}>
      <section className={styles.panelCard} aria-label="Chat history">
        <h2 style={{ fontSize: "var(--typography-headline-small-font-size)" }}>Chat history</h2>
        <p style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
          Past chats are stored for 90 days so you can revisit explanations before exams.
        </p>

        {props.loading ? (
          <p role="status" className={styles.charCount}>
            Loading chat history...
          </p>
        ) : props.threads.length === 0 ? (
          <ul
            style={{
              marginLeft: "var(--space-4)",
              fontSize: "var(--typography-body-medium-font-size)",
            }}
          >
            <li>[No past chats yet]</li>
            <li>Ask your first course question to start a 90-day history.</li>
          </ul>
        ) : (
          <ul
            aria-label="Saved chat threads"
            style={{
              listStyle: "none",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-3)",
            }}
          >
            {props.threads.map((thread) => {
              const badge = formatProviderBadge(thread.lastProvider, thread.lastModel);
              const exchangeCount = Math.max(1, Math.floor(thread.messageCount / 2));
              return (
                <li
                  key={thread.id}
                  style={{
                    border: "var(--border-width-thin) solid var(--color-border)",
                    padding: "var(--space-3)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "var(--space-2)",
                  }}
                >
                  <strong style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
                    {thread.title}
                  </strong>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                    <span className={styles.statusChip}>
                      {thread.mode === "research" ? "Research" : "Ask"}
                    </span>
                    {badge && <span className={styles.statusChip}>{badge}</span>}
                    <span className={styles.charCount}>
                      {exchangeCount} {exchangeCount === 1 ? "exchange" : "exchanges"} ·{" "}
                      {formatShortDate(thread.updatedAt)}
                    </span>
                  </div>
                  <div className={styles.modeGroup}>
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => props.onOpenThread(thread.id, thread.mode)}
                    >
                      Open chat
                    </button>
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => props.onDeleteThread(thread.id)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className={styles.modeGroup}>
          <button type="button" className="button-primary" onClick={props.onBackToChat}>
            Back to Ask Sabi
          </button>
        </div>
      </section>
    </main>
  );
}
