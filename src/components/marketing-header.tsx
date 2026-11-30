"use client";

import Link from "next/link";
import { useState } from "react";
import SabiLogo from "@/components/sabi-logo";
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
          <SabiLogo size="md" />
        </button>
      ) : (
        <Link href="/" className={styles.brand} aria-label="Sabi Home">
          <SabiLogo size="md" />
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
          <Link href="/auth" className="button-primary" onClick={() => setIsOpen(false)}>
            Get Started
          </Link>
        </div>
      </nav>
    </header>
  );
}
