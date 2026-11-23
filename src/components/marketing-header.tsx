"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./marketing-header.module.css";

export default function MarketingHeader() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <header className={styles.header}>
      <Link href="/" className={styles.brand} aria-label="Sabi Home">
        Sabi
      </Link>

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
          <Link href="/pricing" className={styles.navLink} onClick={() => setIsOpen(false)}>
            Pricing
          </Link>
          <Link href="/testimonials" className={styles.navLink} onClick={() => setIsOpen(false)}>
            Testimonials
          </Link>
          <Link href="/about" className={styles.navLink} onClick={() => setIsOpen(false)}>
            About
          </Link>
          <Link href="/faq" className={styles.navLink} onClick={() => setIsOpen(false)}>
            FAQ
          </Link>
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
