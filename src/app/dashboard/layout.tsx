"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import styles from "./dashboard.module.css";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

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
              Sabi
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
          <Link href="/login" className="button-secondary" style={{ width: "100%" }}>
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
          <span style={{ fontWeight: 700 }}>Sabi</span>
          <div style={{ width: "var(--min-tap-target)" }} />
        </header>

        {children}
      </div>
    </div>
  );
}
