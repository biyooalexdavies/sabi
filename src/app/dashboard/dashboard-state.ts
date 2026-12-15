"use client";

import { createContext, useContext } from "react";
import {
  resolveAiRoute,
  type AiProviderId,
  type AiRouteDecision,
  type QuestionComplexity,
  type RoutingMode,
} from "@/config/ai";

export type DashboardViewId = "chat" | "research" | "history" | "saved" | "energy" | "settings";
export type StudyMode = "ask" | "research";
export type AiProvider = RoutingMode;

export function getChatApiEndpoint(provider: AiProvider): string {
  if (provider === "deepseek") return "/api/chat/deepseek";
  if (provider === "gemini") return "/api/chat";
  return "/api/chat/auto";
}

export function previewRouteDecision(
  question: string,
  mode: StudyMode,
  provider: AiProvider,
): AiRouteDecision {
  return resolveAiRoute({ mode, question, routingMode: provider });
}

export function formatRouteLabel(params: {
  provider: AiProviderId;
  complexity: QuestionComplexity;
  model: string;
}): string {
  const providerName = params.provider === "deepseek" ? "DeepSeek" : "Gemini";
  const complexityName = params.complexity === "complex" ? "Complex" : "Easy";
  return `${complexityName} -> ${providerName} (${params.model})`;
}

export function formatClassifierMeta(params: {
  classifiedBy: "ai" | "rule" | "manual" | null;
  classifierModel: string | null;
  routeReason: string | null;
}): string | null {
  if (!params.routeReason) return null;
  if (params.classifiedBy === "ai" && params.classifierModel) {
    return `Classified by ${params.classifierModel}: ${params.routeReason}`;
  }
  if (params.classifiedBy === "rule") {
    return `Fallback rule: ${params.routeReason}`;
  }
  return params.routeReason;
}

export const MAX_QUESTION_CHARS = 2000;
export const FREE_DAILY_ENERGY = 10;
export const QUESTION_ENERGY_COST = 1;
export const RESEARCH_ENERGY_COST = 3;
export const PHOTO_ENERGY_COST = 1;

export interface DashboardNavItem {
  id: DashboardViewId;
  label: string;
}

export const DASHBOARD_NAV_ITEMS: ReadonlyArray<DashboardNavItem> = [
  { id: "chat", label: "Ask Sabi" },
  { id: "research", label: "Research" },
  { id: "history", label: "History" },
  { id: "saved", label: "Saved" },
  { id: "energy", label: "Energy & Plan" },
  { id: "settings", label: "Settings" },
];

export const SAMPLE_STUDY_PROMPTS: ReadonlyArray<string> = [
  "Explain opportunity cost using a Nigerian market example.",
  "Compare passive diffusion and active transport for 200L Biology.",
  "Help me narrow a final-year Mass Communication project topic.",
];

export function validateQuestionLength(
  question: string,
): { ok: true } | { ok: false; error: string } {
  if (question.length > MAX_QUESTION_CHARS) {
    return {
      ok: false,
      error: `Your question is ${question.length} characters. Please shorten it to ${MAX_QUESTION_CHARS} characters or fewer.`,
    };
  }
  return { ok: true };
}

export function getModeEnergyCost(mode: StudyMode): number {
  return mode === "research" ? RESEARCH_ENERGY_COST : QUESTION_ENERGY_COST;
}

export interface RecentChatSummary {
  id: string;
  title: string;
  mode: string;
  lastProvider: string | null;
  lastModel: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlusStatusView {
  active: boolean;
  tier: "free" | "plus" | "grace";
  inGracePeriod: boolean;
  autoRenew: boolean;
  plusExpiresAt: string | null;
  cancelledAt: string | null;
  graceEndsAt: string | null;
}

export interface DashboardShellContextValue {
  activeView: DashboardViewId;
  setActiveView: (view: DashboardViewId) => void;
  studyMode: StudyMode;
  setStudyMode: (mode: StudyMode) => void;
  lowDataMode: boolean;
  toggleLowDataMode: () => void;
  newChatSignal: number;
  startNewChat: () => void;
  dailyEnergy: number;
  streakDays: number;
  recentChats: RecentChatSummary[];
  historyLoading: boolean;
  activeThreadId: string | null;
  setActiveThreadId: (threadId: string | null) => void;
  selectThread: (threadId: string, mode?: string) => void;
  deleteThread: (threadId: string) => Promise<boolean>;
  refreshHistory: () => Promise<void>;
  plusStatus: PlusStatusView | null;
  refreshPlusStatus: () => Promise<void>;
}

const DashboardShellContext = createContext<DashboardShellContextValue | null>(null);

export const DashboardShellProvider = DashboardShellContext.Provider;

export function useDashboardShell(): DashboardShellContextValue {
  const ctx = useContext(DashboardShellContext);
  if (!ctx) {
    throw new Error("useDashboardShell must be used within DashboardShellProvider.");
  }
  return ctx;
}
