"use client";

import { useState, useEffect, type FormEvent } from "react";
import { DEFAULT_CLASSIFIER_MODEL } from "@/config/ai";
import {
  MAX_QUESTION_CHARS,
  QUESTION_ENERGY_COST,
  RESEARCH_ENERGY_COST,
  PHOTO_ENERGY_COST,
  SAMPLE_STUDY_PROMPTS,
  validateQuestionLength,
  getModeEnergyCost,
  formatRouteLabel,
  previewRouteDecision,
  useDashboardShell,
  type AiProvider,
} from "./dashboard-state";
import {
  ChatResponseCard,
  SectionPanelView,
  requestChatStream,
  type ChatExchangeState,
} from "./chat-answer-panel";
import styles from "./dashboard.module.css";

function ProviderSelectorGroup(props: {
  provider: AiProvider;
  onSelectProvider: (provider: AiProvider) => void;
}) {
  return (
    <div className={styles.modeGroup} role="group" aria-label="AI routing">
      <button
        type="button"
        aria-pressed={props.provider === "auto"}
        className={`${styles.modeBtn} ${props.provider === "auto" ? styles.modeBtnActive : ""}`}
        onClick={() => props.onSelectProvider("auto")}
      >
        Auto (Smart)
      </button>
      <button
        type="button"
        aria-pressed={props.provider === "gemini"}
        className={`${styles.modeBtn} ${props.provider === "gemini" ? styles.modeBtnActive : ""}`}
        onClick={() => props.onSelectProvider("gemini")}
      >
        Gemini
      </button>
      <button
        type="button"
        aria-pressed={props.provider === "deepseek"}
        className={`${styles.modeBtn} ${props.provider === "deepseek" ? styles.modeBtnActive : ""}`}
        onClick={() => props.onSelectProvider("deepseek")}
      >
        DeepSeek
      </button>
    </div>
  );
}

function ChatComposerBar(props: {
  question: string;
  studyMode: "ask" | "research";
  provider: AiProvider;
  shellNotice: string | null;
  isBusy: boolean;
  onQuestionChange: (val: string) => void;
  onSelectMode: (mode: "ask" | "research") => void;
  onSelectProvider: (provider: AiProvider) => void;
  onPhotoTrigger: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const lengthCheck = validateQuestionLength(props.question);
  const canSubmit = !props.isBusy && props.question.trim().length > 0 && lengthCheck.ok;
  const activeCost = getModeEnergyCost(props.studyMode);
  const routePreview = previewRouteDecision(props.question, props.studyMode, props.provider);
  const routeStatusText =
    props.provider === "auto" && props.studyMode === "ask"
      ? `Classifier: ${DEFAULT_CLASSIFIER_MODEL}`
      : `Route: ${formatRouteLabel(routePreview)}`;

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
          <ProviderSelectorGroup
            provider={props.provider}
            onSelectProvider={props.onSelectProvider}
          />
          <span className={styles.charCount} aria-live="polite">
            {routeStatusText} · {props.question.length} / {MAX_QUESTION_CHARS} ({activeCost} Energy)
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
            {props.isBusy ? "..." : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
}

function EmptyStudyWelcome(props: { isResearch: boolean; onPickPrompt: (prompt: string) => void }) {
  return (
    <div className={styles.emptyStateMessage}>
      <h2 style={{ fontSize: "var(--font-size-xl)" }}>
        {props.isResearch
          ? "Research mode: Narrow your project topic"
          : "How can Sabi help you study today?"}
      </h2>
      <p style={{ fontSize: "var(--font-size-sm)" }}>
        {props.isResearch
          ? "Receive checked APA 7th edition sources and a structured outline after up to 3 narrowing questions."
          : "Ask a course question backed by checked academic sources and APA 7th edition citations."}
      </p>
      <div className={styles.promptList}>
        {SAMPLE_STUDY_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className={styles.promptCard}
            onClick={() => props.onPickPrompt(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function DashboardWorkspace() {
  const shell = useDashboardShell();
  const [question, setQuestion] = useState("");
  const [provider, setProvider] = useState<AiProvider>("auto");
  const [shellNotice, setShellNotice] = useState<string | null>(null);
  const [exchange, setExchange] = useState<ChatExchangeState | null>(null);

  useEffect(() => {
    setQuestion("");
    setShellNotice(null);
    setExchange(null);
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

  const runPrompt = async (prompt: string) => {
    setShellNotice(null);
    const awaitingAiClassifier = provider === "auto" && shell.studyMode === "ask";
    const initialRoute = awaitingAiClassifier
      ? null
      : previewRouteDecision(prompt, shell.studyMode, provider);
    setExchange({
      question: prompt,
      answer: "",
      routeProvider: initialRoute?.provider ?? null,
      routeComplexity: initialRoute?.complexity ?? null,
      routeModel: initialRoute?.model ?? null,
      routeReason: initialRoute?.reason ?? null,
      classifiedBy: awaitingAiClassifier ? null : provider === "auto" ? "rule" : "manual",
      classifierModel: null,
      confidenceLabel: null,
      sources: [],
      sourcesLoading: true,
      isStreaming: true,
      error: null,
    });
    try {
      const ok = await requestChatStream(prompt, shell.studyMode, setExchange, provider);
      if (ok) setQuestion("");
    } catch {
      const msg = "Network error. Check your connection and retry; no Energy was charged.";
      setExchange((p) => (p ? { ...p, isStreaming: false, sourcesLoading: false, error: msg } : p));
    }
  };

  return (
    <>
      <main className={styles.chatContent}>
        {exchange ? (
          <ChatResponseCard exchange={exchange} onRetry={() => void runPrompt(exchange.question)} />
        ) : (
          <EmptyStudyWelcome
            isResearch={shell.studyMode === "research"}
            onPickPrompt={(p) => {
              setQuestion(p);
              setShellNotice(null);
            }}
          />
        )}
      </main>

      <ChatComposerBar
        question={question}
        studyMode={shell.studyMode}
        provider={provider}
        shellNotice={shellNotice}
        isBusy={Boolean(exchange?.isStreaming)}
        onQuestionChange={(val) => {
          setQuestion(val);
          setShellNotice(null);
        }}
        onSelectMode={(mode) => {
          shell.setStudyMode(mode);
          shell.setActiveView(mode === "research" ? "research" : "chat");
          setShellNotice(null);
        }}
        onSelectProvider={(nextProvider) => {
          setProvider(nextProvider);
          setShellNotice(null);
        }}
        onPhotoTrigger={() =>
          setShellNotice("Photo question upload and malware scanning will connect in F15.")
        }
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = question.trim();
          if (trimmed && validateQuestionLength(question).ok) void runPrompt(trimmed);
        }}
      />
    </>
  );
}
