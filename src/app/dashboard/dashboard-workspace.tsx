"use client";

import { useState, useEffect, useRef, type FormEvent } from "react";
import { DEFAULT_CLASSIFIER_MODEL, type AiProviderId, type QuestionComplexity } from "@/config/ai";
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
  type VerifiedSourceView,
} from "./chat-answer-panel";
import { HistoryPanelView } from "./chat-history-panel";
import { OcrUploadPanel, type UploadedImageItem } from "./ocr-upload-panel";
import { useVoiceRecorder } from "./use-voice-recorder";
import styles from "./dashboard.module.css";

interface ApiThreadMessage {
  role: "user" | "assistant";
  content: string;
  provider: string | null;
  model: string | null;
  complexity: string | null;
  routeReason: string | null;
  classifiedBy: string | null;
  classifierModel: string | null;
  confidenceLabel: string | null;
  sources: VerifiedSourceView[];
}

function mapPersistedMessagesToExchanges(
  threadId: string,
  messages: ApiThreadMessage[],
): ChatExchangeState[] {
  const result: ChatExchangeState[] = [];
  let pendingQuestion: string | null = null;
  for (const msg of messages) {
    if (msg.role === "user") {
      pendingQuestion = msg.content;
      continue;
    }
    if (pendingQuestion === null) continue;
    const provider: AiProviderId = msg.provider === "deepseek" ? "deepseek" : "gemini";
    const complexity: QuestionComplexity = msg.complexity === "complex" ? "complex" : "easy";
    result.push({
      threadId,
      question: pendingQuestion,
      answer: msg.content,
      routeProvider: provider,
      routeComplexity: complexity,
      routeModel: msg.model,
      routeReason: msg.routeReason,
      classifiedBy:
        msg.classifiedBy === "ai" || msg.classifiedBy === "rule" || msg.classifiedBy === "manual"
          ? msg.classifiedBy
          : null,
      classifierModel: msg.classifierModel,
      confidenceLabel: msg.confidenceLabel ?? "Not sure",
      sources: msg.sources ?? [],
      sourcesLoading: false,
      isStreaming: false,
      error: null,
    });
    pendingQuestion = null;
  }
  return result;
}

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

function MicrophoneIcon(props: { recording: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {props.recording ? (
        <rect x="6" y="6" width="12" height="12" fill="currentColor" />
      ) : (
        <>
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </>
      )}
    </svg>
  );
}

function ChatComposerBar(props: {
  question: string;
  studyMode: "ask" | "research";
  provider: AiProvider;
  shellNotice: string | null;
  isBusy: boolean;
  voiceRecording: boolean;
  voiceTranscribing: boolean;
  onQuestionChange: (val: string) => void;
  onSelectMode: (mode: "ask" | "research") => void;
  onSelectProvider: (provider: AiProvider) => void;
  onPhotoTrigger: () => void;
  onToggleVoice: () => void;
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
          <div className={styles.inputFieldWrap}>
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
              type="button"
              className={`${styles.micInsideBtn} ${props.voiceRecording ? styles.micInsideBtnActive : ""}`}
              aria-label={
                props.voiceRecording
                  ? "Stop voice recording"
                  : props.voiceTranscribing
                    ? "Transcribing voice prompt"
                    : "Record voice prompt"
              }
              aria-pressed={props.voiceRecording}
              disabled={props.isBusy || props.voiceTranscribing}
              onClick={props.onToggleVoice}
            >
              <MicrophoneIcon recording={props.voiceRecording} />
            </button>
          </div>
          <button
            type="submit"
            className="button-primary"
            aria-label="Send message"
            disabled={!canSubmit || props.voiceRecording || props.voiceTranscribing}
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
      <h2 style={{ fontSize: "var(--typography-headline-small-font-size)" }}>
        {props.isResearch
          ? "Research mode: Narrow your project topic"
          : "How can Sabi help you study today?"}
      </h2>
      <p style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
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
  const [showOcrPanel, setShowOcrPanel] = useState(false);
  const [attachedImages, setAttachedImages] = useState<UploadedImageItem[]>([]);
  const [exchanges, setExchanges] = useState<ChatExchangeState[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const selfUpdatedThreadRef = useRef<string | null>(null);

  const voice = useVoiceRecorder({
    onTranscript: (text) => {
      setQuestion((prev) =>
        (prev.trim() ? `${prev.trim()} ${text}` : text).slice(0, MAX_QUESTION_CHARS),
      );
    },
    onError: (msg) => setShellNotice(msg),
    onStatus: (msg) => setShellNotice(msg),
  });

  useEffect(() => {
    setQuestion("");
    setShellNotice(null);
    setExchanges([]);
  }, [shell.newChatSignal]);

  useEffect(() => {
    const targetId = shell.activeThreadId;
    if (!targetId) return;
    if (selfUpdatedThreadRef.current === targetId) {
      selfUpdatedThreadRef.current = null;
      return;
    }
    let cancelled = false;
    setLoadingThread(true);
    fetch(`/api/chats/${encodeURIComponent(targetId)}`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          messages?: ApiThreadMessage[];
        } | null;
        if (!cancelled && data?.ok && Array.isArray(data.messages)) {
          setExchanges(mapPersistedMessagesToExchanges(targetId, data.messages));
          setShellNotice(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shell.activeThreadId]);

  if (shell.activeView === "history") {
    return (
      <HistoryPanelView
        threads={shell.recentChats}
        loading={shell.historyLoading}
        onOpenThread={(id, mode) => shell.selectThread(id, mode)}
        onDeleteThread={(id) => void shell.deleteThread(id)}
        onBackToChat={() => shell.setActiveView("chat")}
      />
    );
  }

  if (shell.activeView !== "chat" && shell.activeView !== "research") {
    return (
      <SectionPanelView
        view={shell.activeView}
        lowDataMode={shell.lowDataMode}
        plusStatus={shell.plusStatus}
        onRefreshPlusStatus={shell.refreshPlusStatus}
        onToggleLowData={shell.toggleLowDataMode}
        onBackToChat={() => shell.setActiveView("chat")}
      />
    );
  }

  const updateActiveExchange = (
    index: number,
    updater: (prev: ChatExchangeState | null) => ChatExchangeState | null,
  ) => {
    setExchanges((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        return updater(item) ?? item;
      }),
    );
  };

  const runPrompt = async (prompt: string, replaceIndex?: number) => {
    setShellNotice(null);
    const awaitingAiClassifier = provider === "auto" && shell.studyMode === "ask";
    const initialRoute = awaitingAiClassifier
      ? null
      : previewRouteDecision(prompt, shell.studyMode, provider);
    const freshExchange: ChatExchangeState = {
      threadId: shell.activeThreadId,
      question: prompt,
      images: attachedImages.map((img) => ({ url: img.url, alt: img.fileName })),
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
    };

    const targetIndex = replaceIndex ?? exchanges.length;
    setAttachedImages([]);
    setExchanges((prev) =>
      replaceIndex !== undefined
        ? prev.map((item, idx) => (idx === replaceIndex ? freshExchange : item))
        : [...prev, freshExchange],
    );

    try {
      const result = await requestChatStream(
        prompt,
        shell.studyMode,
        (updater) => updateActiveExchange(targetIndex, updater),
        provider,
        shell.activeThreadId,
      );
      if (result.ok) {
        setQuestion("");
        if (result.threadId && result.threadId !== shell.activeThreadId) {
          selfUpdatedThreadRef.current = result.threadId;
          shell.setActiveThreadId(result.threadId);
        }
        void shell.refreshHistory();
      }
    } catch {
      const msg = "Network error. Check your connection and retry; no Energy was charged.";
      updateActiveExchange(targetIndex, (p) =>
        p ? { ...p, isStreaming: false, sourcesLoading: false, error: msg } : p,
      );
    }
  };

  const isBusy = exchanges.some((item) => item.isStreaming);

  return (
    <>
      <main className={styles.chatContent}>
        {loadingThread ? (
          <p role="status" className={styles.charCount}>
            Loading conversation...
          </p>
        ) : exchanges.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            {exchanges.map((exchange, index) => (
              <ChatResponseCard
                key={`${exchange.threadId ?? "live"}-${index}`}
                exchange={exchange}
                onRetry={() => void runPrompt(exchange.question, index)}
              />
            ))}
          </div>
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

      {showOcrPanel && (
        <OcrUploadPanel
          onUseExtractedItems={(items) => {
            const combinedText = items
              .map((item) => item.extractedText.trim())
              .filter(Boolean)
              .join("\n\n");
            if (combinedText) {
              setQuestion((prev) =>
                (prev.trim() ? `${prev.trim()}\n\n${combinedText}` : combinedText).slice(0, 2000),
              );
            }
            if (items.length > 0) {
              setAttachedImages((prev) => {
                const seen = new Set(prev.map((p) => p.id));
                return [...prev, ...items.filter((item) => !seen.has(item.id))];
              });
            }
            setShowOcrPanel(false);
          }}
          onClose={() => setShowOcrPanel(false)}
        />
      )}

      {attachedImages.length > 0 && (
        <div
          aria-label="Attached images before sending"
          style={{
            border: "var(--border-width-thin) solid var(--color-border)",
            padding: "var(--space-2) var(--space-3)",
            display: "flex",
            flexWrap: "wrap",
            gap: "var(--space-2)",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: "var(--typography-body-small-font-size)", fontWeight: 600 }}>
            Ready to send ({attachedImages.length}):
          </span>
          {attachedImages.map((img) => (
            <div
              key={img.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "var(--space-1)",
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "2px 6px",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={img.fileName}
                style={{ width: "28px", height: "28px", objectFit: "cover" }}
              />
              <span style={{ fontSize: "var(--typography-body-small-font-size)" }}>
                {img.fileName}
              </span>
              <button
                type="button"
                className={styles.modeBtn}
                onClick={() =>
                  setAttachedImages((prev) => prev.filter((entry) => entry.id !== img.id))
                }
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <ChatComposerBar
        question={question}
        studyMode={shell.studyMode}
        provider={provider}
        shellNotice={shellNotice}
        isBusy={isBusy}
        voiceRecording={voice.recording}
        voiceTranscribing={voice.transcribing}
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
        onPhotoTrigger={() => {
          setShowOcrPanel((prev) => !prev);
          setShellNotice(null);
        }}
        onToggleVoice={voice.toggleRecording}
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = question.trim();
          if (trimmed && validateQuestionLength(question).ok) void runPrompt(trimmed);
        }}
      />
    </>
  );
}
