"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./marketing-header.module.css";

export type MarketingView = "hero" | "pricing" | "testimonials" | "about" | "faq";

interface MarketingHeaderProps {
  activeView?: MarketingView;
  onSelectView?: (view: MarketingView) => void;
}

export default function MarketingHeader({ activeView, onSelectView }: MarketingHeaderProps) {
  const [isOpen, setIsOpen] = useState(false);

  const handleSelect = (view: MarketingView) => {
    setIsOpen(false);
    onSelectView?.(view);
  };

  return (
    <header className={styles.header}>
      {onSelectView ? (
        <button
          type="button"
          onClick={() => handleSelect("hero")}
          className={styles.brand}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "inherit",
            font: "inherit",
            padding: 0,
          }}
          aria-label="Sabi Home"
        >
          Sabi
        </button>
      ) : (
        <Link href="/" className={styles.brand} aria-label="Sabi Home">
          Sabi
        </Link>
      )}

      <button
        type="button"
        className={styles.menuButton}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-controls="marketing-navigation"
        aria-label="Toggle navigation menu"
      >
        Menu
      </button>

      <nav
        id="marketing-navigation"
        className={`${styles.nav} ${isOpen ? styles.navOpen : ""}`}
        aria-label="Marketing navigation"
      >
        <div className={styles.navLinks}>
          <button
            type="button"
            className={`${styles.navLink} ${activeView === "pricing" ? styles.navLinkActive : ""}`}
            onClick={() => handleSelect("pricing")}
          >
            Pricing
          </button>
          <button
            type="button"
            className={`${styles.navLink} ${activeView === "testimonials" ? styles.navLinkActive : ""}`}
            onClick={() => handleSelect("testimonials")}
          >
            Testimonials
          </button>
          <button
            type="button"
            className={`${styles.navLink} ${activeView === "about" ? styles.navLinkActive : ""}`}
            onClick={() => handleSelect("about")}
          >
            About
          </button>
          <button
            type="button"
            className={`${styles.navLink} ${activeView === "faq" ? styles.navLinkActive : ""}`}
            onClick={() => handleSelect("faq")}
          >
            FAQ
          </button>
        </div>

        <div className={styles.navActions}>
          <Link href="/login" className="button-secondary" onClick={() => setIsOpen(false)}>
            Login
          </Link>
          <Link href="/signup" className="button-primary" onClick={() => setIsOpen(false)}>
            Sign up
          </Link>
        </div>
      </nav>
    </header>
  );
}
