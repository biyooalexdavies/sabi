import type { Metadata } from "next";
import styles from "./dashboard.module.css";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default function DashboardPage() {
  return (
    <>
      <main className={styles.chatContent}>
        <div className={styles.emptyStateMessage}>
          <h2 style={{ fontSize: "var(--font-size-xl)", marginBottom: "var(--space-2)" }}>
            How can Sabi help you study today?
          </h2>
          <p style={{ fontSize: "var(--font-size-sm)" }}>[Placeholder: owner to supply]</p>
        </div>
      </main>

      <div className={styles.inputBar}>
        <form className={styles.inputForm} aria-label="Course question form">
          <input
            type="text"
            className={styles.chatInput}
            placeholder="Ask a question about your course..."
            aria-label="Chat question input"
            readOnly
          />
          <button type="button" className="button-primary" aria-label="Send message">
            Send
          </button>
        </form>
      </div>
    </>
  );
}
