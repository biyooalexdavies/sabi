"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useCallback, type MouseEvent, type ReactNode } from "react";
import SabiLogo from "@/components/sabi-logo";
import {
  DASHBOARD_NAV_ITEMS,
  FREE_DAILY_ENERGY,
  DashboardShellProvider,
  type DashboardViewId,
  type PlusStatusView,
  type RecentChatSummary,
  type StudyMode,
} from "./dashboard-state";
import styles from "./dashboard.module.css";

function SidebarContent(props: {
  sidebarOpen: boolean;
  activeView: DashboardViewId;
  lowDataMode: boolean;
  recentChats: RecentChatSummary[];
  activeThreadId: string | null;
  onCloseSidebar: () => void;
  onNewChat: () => void;
  onSelectView: (view: DashboardViewId) => void;
  onSelectThread: (threadId: string, mode: string) => void;
  onToggleLowData: () => void;
  onLogout: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <>
      <div className={styles.sidebarTop}>
        <div className={styles.sidebarBrand}>
          <Link href="/" aria-label="Sabi Home" onClick={props.onCloseSidebar}>
            <SabiLogo size="sm" />
          </Link>
          {props.sidebarOpen && (
            <button
              type="button"
              className={`button-secondary ${styles.closeDrawerBtn}`}
              onClick={props.onCloseSidebar}
              aria-label="Close sidebar"
            >
              ✕
            </button>
          )}
        </div>
        <button
          type="button"
          className={`button-primary ${styles.newChatBtn}`}
          onClick={props.onNewChat}
        >
          + New chat
        </button>
        <nav aria-label="Study sections" className={styles.navList}>
          {DASHBOARD_NAV_ITEMS.map((item) => {
            const isCurrent = props.activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                className={`${styles.navItem} ${isCurrent ? styles.navItemActive : ""}`}
                onClick={() => props.onSelectView(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className={styles.emptyChats}>
          <p className={styles.sectionCaption}>Recent chats (90 days)</p>
          {props.recentChats.length === 0 ? (
            <p>[No past chats yet]</p>
          ) : (
            <div className={styles.navList} aria-label="Recent chats list">
              {props.recentChats.slice(0, 5).map((chat) => {
                const isSelected = chat.id === props.activeThreadId;
                return (
                  <button
                    key={chat.id}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    className={`${styles.navItem} ${isSelected ? styles.navItemActive : ""}`}
                    style={{ fontSize: "var(--typography-body-small-font-size)" }}
                    onClick={() => props.onSelectThread(chat.id, chat.mode)}
                  >
                    {chat.title}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className={styles.sidebarBottom}>
        <button
          type="button"
          className="button-secondary"
          aria-pressed={props.lowDataMode}
          onClick={props.onToggleLowData}
          style={{ width: "100%" }}
        >
          Low-data: {props.lowDataMode ? "On" : "Off"}
        </button>
        <Link
          href="/auth"
          className="button-secondary"
          style={{ width: "100%" }}
          onClick={props.onLogout}
        >
          Log out
        </Link>
      </div>
    </>
  );
}

export default function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeView, setActiveView] = useState<DashboardViewId>("chat");
  const [studyMode, setStudyMode] = useState<StudyMode>("ask");
  const [lowDataMode, setLowDataMode] = useState(false);
  const [newChatSignal, setNewChatSignal] = useState(0);
  const [recentChats, setRecentChats] = useState<RecentChatSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [plusStatus, setPlusStatus] = useState<PlusStatusView | null>(null);
  const dailyEnergy = FREE_DAILY_ENERGY;
  const streakDays = 0;

  const refreshPlusStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/payments/subscription");
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        plusStatus?: PlusStatusView;
      } | null;
      if (data?.ok && data.plusStatus) {
        setPlusStatus(data.plusStatus);
      }
    } catch {
      // Keep cached subscription state when offline
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/chats");
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        threads?: RecentChatSummary[];
      } | null;
      if (data?.ok && Array.isArray(data.threads)) {
        setRecentChats(data.threads);
      }
    } catch {
      // Keep cached sidebar history when offline
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
    void refreshPlusStatus();
  }, [refreshHistory, refreshPlusStatus]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  const handleSelectView = useCallback((view: DashboardViewId) => {
    setActiveView(view);
    if (view === "research") setStudyMode("research");
    if (view === "chat") setStudyMode("ask");
    setSidebarOpen(false);
  }, []);

  const handleSelectThread = useCallback((threadId: string, mode?: string) => {
    setActiveThreadId(threadId);
    const nextMode: StudyMode = mode === "research" ? "research" : "ask";
    setStudyMode(nextMode);
    setActiveView(nextMode === "research" ? "research" : "chat");
    setSidebarOpen(false);
  }, []);

  const handleDeleteThread = useCallback(
    async (threadId: string) => {
      const previous = recentChats;
      setRecentChats((list) => list.filter((item) => item.id !== threadId));
      if (activeThreadId === threadId) {
        setActiveThreadId(null);
        setNewChatSignal((prev) => prev + 1);
      }
      try {
        const res = await fetch(`/api/chats/${encodeURIComponent(threadId)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          setRecentChats(previous);
          return false;
        }
        return true;
      } catch {
        setRecentChats(previous);
        return false;
      }
    },
    [activeThreadId, recentChats],
  );

  const handleNewChat = useCallback(() => {
    setActiveThreadId(null);
    setActiveView("chat");
    setStudyMode("ask");
    setNewChatSignal((prev) => prev + 1);
    setSidebarOpen(false);
  }, []);

  const handleLogout = useCallback(
    async (event: MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      try {
        await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "logout" }),
        });
      } finally {
        router.push("/auth");
      }
    },
    [router],
  );

  return (
    <DashboardShellProvider
      value={{
        activeView,
        setActiveView: handleSelectView,
        studyMode,
        setStudyMode,
        lowDataMode,
        toggleLowDataMode: () => setLowDataMode((prev) => !prev),
        newChatSignal,
        startNewChat: handleNewChat,
        dailyEnergy,
        streakDays,
        recentChats,
        historyLoading,
        activeThreadId,
        setActiveThreadId,
        selectThread: handleSelectThread,
        deleteThread: handleDeleteThread,
        refreshHistory,
        plusStatus,
        refreshPlusStatus,
      }}
    >
      <div className={styles.shell} data-low-data={lowDataMode ? "true" : "false"}>
        {sidebarOpen && (
          <button
            type="button"
            className={styles.backdrop}
            aria-label="Close sidebar overlay"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        <aside
          id="dashboard-sidebar"
          className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ""}`}
          aria-label="Dashboard sidebar"
        >
          <SidebarContent
            sidebarOpen={sidebarOpen}
            activeView={activeView}
            lowDataMode={lowDataMode}
            recentChats={recentChats}
            activeThreadId={activeThreadId}
            onCloseSidebar={() => setSidebarOpen(false)}
            onNewChat={handleNewChat}
            onSelectView={handleSelectView}
            onSelectThread={handleSelectThread}
            onToggleLowData={() => setLowDataMode((prev) => !prev)}
            onLogout={(e) => void handleLogout(e)}
          />
        </aside>

        <div className={styles.mainArea}>
          <header className={styles.mobileHeader}>
            <button
              type="button"
              className="button-secondary"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-expanded={sidebarOpen}
              aria-controls="dashboard-sidebar"
              aria-label="Open sidebar menu"
            >
              Menu
            </button>
            <SabiLogo size="sm" />
            <span className={styles.statusChip}>{dailyEnergy} Energy</span>
          </header>

          <header className={styles.statusBar} aria-label="Study status">
            <span className={styles.statusChip}>
              {dailyEnergy} / {FREE_DAILY_ENERGY} Energy (Resets 00:00 WAT)
            </span>
            <span className={styles.statusChip}>{streakDays} day streak</span>
            {plusStatus?.tier === "plus" && <span className={styles.statusChip}>Sabi Plus</span>}
            {lowDataMode && <span className={styles.statusChip}>Low-data: Text only</span>}
          </header>

          {plusStatus?.inGracePeriod && (
            <div
              role="alert"
              className={styles.banner}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-2)",
                margin: "var(--space-2) var(--space-4) 0",
              }}
            >
              <span>
                Payment update required: please update your payment method or complete payment
                {plusStatus.graceEndsAt ? ` by ${plusStatus.graceEndsAt.slice(0, 10)}` : ""} (3-day
                grace period) before your account moves to the Free plan.
              </span>
              <Link href="/pay" className="button-secondary">
                Update payment
              </Link>
            </div>
          )}

          {children}
        </div>
      </div>
    </DashboardShellProvider>
  );
}
