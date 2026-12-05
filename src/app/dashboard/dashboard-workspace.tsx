"use client";

import Link from "next/link";
import { useState, useEffect, type FormEvent } from "react";
import {
  MAX_QUESTION_CHARS,
  FREE_DAILY_ENERGY,
  QUESTION_ENERGY_COST,
  RESEARCH_ENERGY_COST,
  PHOTO_ENERGY_COST,
  SAMPLE_STUDY_PROMPTS,
  validateQuestionLength,
  getModeEnergyCost,
  useDashboardShell,
  type DashboardViewId,
} from "./dashboard-state";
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

function SectionPanelView(props: {
  view: Exclude<DashboardViewId, "chat" | "research">;
  lowDataMode: boolean;
  onToggleLowData: () => void;
  onBackToChat: () => void;
}) {
  const panel = SECTION_PANELS[props.view];
  return (
    <main className={styles.chatContent}>
      <section className={styles.panelCard} aria-label={panel.heading}>
        <h2 style={{ fontSize: "var(--font-size-xl)" }}>{panel.heading}</h2>
        <p style={{ fontSize: "var(--font-size-sm)" }}>{panel.summary}</p>
        <ul style={{ marginLeft: "var(--space-4)", fontSize: "var(--font-size-sm)" }}>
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
          <button type="button" className="button-primary" onClick={props.onBackToChat}>
            Back to Ask Sabi
          </button>
        </div>
        {props.view === "settings" && (
          <p style={{ fontSize: "var(--font-size-xs)" }}>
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

function ChatComposerBar(props: {
  question: string;
  studyMode: "ask" | "research";
  shellNotice: string | null;
  onQuestionChange: (val: string) => void;
  onSelectMode: (mode: "ask" | "research") => void;
  onPhotoTrigger: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const lengthCheck = validateQuestionLength(props.question);
  const canSubmit = props.question.trim().length > 0 && lengthCheck.ok;
  const activeCost = getModeEnergyCost(props.studyMode);

  return (
    <div className={styles.inputBar}>
      <div className={styles.composerWrapper}>
        {!lengthCheck.ok && (
          <p role="alert" className={styles.banner}>
            {lengthCheck.error}
          </p>
        )}
        {props.shellNotice && lengthCheck.ok && (
          <p role="status" aria-live="polite" className={styles.banner}>
            {props.shellNotice}
          </p>
        )}
        <div className={styles.modeRow}>
          <div className={styles.modeGroup} role="group" aria-label="Study mode">
            <button
              type="button"
              aria-pressed={props.studyMode === "ask"}
              className={`${styles.modeBtn} ${props.studyMode === "ask" ? styles.modeBtnActive : ""}`}
              onClick={() => props.onSelectMode("ask")}
            >
              Ask ({QUESTION_ENERGY_COST} Energy)
            </button>
            <button
              type="button"
              aria-pressed={props.studyMode === "research"}
              className={`${styles.modeBtn} ${props.studyMode === "research" ? styles.modeBtnActive : ""}`}
              onClick={() => props.onSelectMode("research")}
            >
              Research ({RESEARCH_ENERGY_COST} Energy)
            </button>
            <button type="button" className={styles.modeBtn} onClick={props.onPhotoTrigger}>
              Photo ({PHOTO_ENERGY_COST} Energy)
            </button>
          </div>
          <span className={styles.charCount}>
            {props.question.length} / {MAX_QUESTION_CHARS} ({activeCost} Energy)
          </span>
        </div>

        <form
          className={styles.inputForm}
          aria-label="Course question form"
          onSubmit={props.onSubmit}
        >
          <input
            type="text"
            className={styles.chatInput}
            placeholder={
              props.studyMode === "research"
                ? "Enter a project or assignment topic to research..."
                : "Ask a question about your course..."
            }
            aria-label="Chat question input"
            value={props.question}
            onChange={(e) => props.onQuestionChange(e.target.value)}
          />
          <button
            type="submit"
            className="button-primary"
            aria-label="Send message"
            disabled={!canSubmit}
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

export default function DashboardWorkspace() {
  const shell = useDashboardShell();
  const [question, setQuestion] = useState("");
  const [shellNotice, setShellNotice] = useState<string | null>(null);

  useEffect(() => {
    setQuestion("");
    setShellNotice(null);
  }, [shell.newChatSignal]);

  if (shell.activeView !== "chat" && shell.activeView !== "research") {
    return (
      <SectionPanelView
        view={shell.activeView}
        lowDataMode={shell.lowDataMode}
        onToggleLowData={shell.toggleLowDataMode}
        onBackToChat={() => shell.setActiveView("chat")}
      />
    );
  }

  const isResearch = shell.studyMode === "research";
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!question.trim() || !validateQuestionLength(question).ok) return;
    setShellNotice(
      isResearch
        ? "Research topic captured. Guided Research mode connects in F13."
        : "Your question is ready. Checked Sabi answers connect in F3.",
    );
  };

  return (
    <>
      <main className={styles.chatContent}>
        <div className={styles.emptyStateMessage}>
          <h2 style={{ fontSize: "var(--font-size-xl)" }}>
            {isResearch
              ? "Research mode: Narrow your project topic"
              : "How can Sabi help you study today?"}
          </h2>
          <p style={{ fontSize: "var(--font-size-sm)" }}>
            {isResearch
              ? "Receive checked APA 7th edition sources and a structured outline after up to 3 narrowing questions."
              : "Ask a course question backed by checked academic sources and APA 7th edition citations."}
          </p>
          <div className={styles.promptList}>
            {SAMPLE_STUDY_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className={styles.promptCard}
                onClick={() => {
                  setQuestion(prompt);
                  setShellNotice(null);
                }}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </main>

      <ChatComposerBar
        question={question}
        studyMode={shell.studyMode}
        shellNotice={shellNotice}
        onQuestionChange={(val) => {
          setQuestion(val);
          setShellNotice(null);
        }}
        onSelectMode={(mode) => {
          shell.setStudyMode(mode);
          shell.setActiveView(mode === "research" ? "research" : "chat");
          setShellNotice(null);
        }}
        onPhotoTrigger={() =>
          setShellNotice("Photo question upload and malware scanning will connect in F15.")
        }
        onSubmit={handleSubmit}
      />
    </>
  );
}
