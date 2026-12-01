"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, type MouseEvent, type ReactNode } from "react";
import SabiLogo from "@/components/sabi-logo";
import styles from "./dashboard.module.css";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    void fetch("/api/auth", { method: "GET" }).catch(() => undefined);
  }, []);

  const handleLogout = async (event: MouseEvent<HTMLAnchorElement>) => {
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
  };

  return (
    <div className={styles.shell}>
      <aside
        id="dashboard-sidebar"
        className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ""}`}
        aria-label="Dashboard sidebar"
      >
        <div className={styles.sidebarTop}>
          <div className={styles.sidebarBrand}>
            <Link href="/" aria-label="Sabi Home">
              <SabiLogo size="sm" />
            </Link>
            {sidebarOpen && (
              <button
                type="button"
                className="button-secondary"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close sidebar"
                style={{ minHeight: "36px", minWidth: "36px", padding: "var(--space-1)" }}
              >
                ✕
              </button>
            )}
          </div>
          <button type="button" className={`button-primary ${styles.newChatBtn}`}>
            + New chat
          </button>
          <div className={styles.emptyChats}>
            <p>[No past chats yet]</p>
          </div>
        </div>

        <div className={styles.sidebarBottom}>
          <Link
            href="/auth"
            className="button-secondary"
            style={{ width: "100%" }}
            onClick={(e) => void handleLogout(e)}
          >
            Log out
          </Link>
        </div>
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
          <div style={{ width: "var(--min-tap-target)" }} />
        </header>

        {children}
      </div>
    </div>
  );
}
