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
  type StudyMode,
} from "./dashboard-state";
import styles from "./dashboard.module.css";

function SidebarContent(props: {
  sidebarOpen: boolean;
  activeView: DashboardViewId;
  lowDataMode: boolean;
  onCloseSidebar: () => void;
  onNewChat: () => void;
  onSelectView: (view: DashboardViewId) => void;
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
          <p>[No past chats yet]</p>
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
  const dailyEnergy = FREE_DAILY_ENERGY;
  const streakDays = 0;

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

  const handleNewChat = useCallback(() => {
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
            onCloseSidebar={() => setSidebarOpen(false)}
            onNewChat={handleNewChat}
            onSelectView={handleSelectView}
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
            {lowDataMode && <span className={styles.statusChip}>Low-data: Text only</span>}
          </header>

          {children}
        </div>
      </div>
    </DashboardShellProvider>
  );
}
