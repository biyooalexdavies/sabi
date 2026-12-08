"use client";

import { createContext, useContext } from "react";

export type DashboardViewId = "chat" | "research" | "history" | "saved" | "energy" | "settings";
export type StudyMode = "ask" | "research";
export type AiProvider = "gemini" | "deepseek";

export function getChatApiEndpoint(provider: AiProvider): string {
  return provider === "deepseek" ? "/api/chat/deepseek" : "/api/chat";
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
