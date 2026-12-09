"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import MarketingHeader, { type MarketingView } from "@/components/marketing-header";
import MarketingFooter from "@/components/marketing-footer";
import styles from "./page.module.css";

const VIEW_TITLES: Record<MarketingView, string> = {
  hero: "Sabi - AI Study Companion for Nigerian Undergraduates",
  pricing: "Pricing | Sabi",
  testimonials: "Testimonials | Sabi",
  about: "About | Sabi",
  faq: "FAQ | Sabi",
};

export default function HomePage() {
  const [activeView, setActiveView] = useState<MarketingView>("hero");

  useEffect(() => {
    document.title = VIEW_TITLES[activeView];
  }, [activeView]);

  return (
    <div>
      <div className={styles.container}>
        <title>{VIEW_TITLES[activeView]}</title>

        <MarketingHeader activeView={activeView} onSelectView={setActiveView} />

        {activeView === "hero" && (
          <main className={styles.hero}>
            <span className={styles.placeholder}>[Placeholder: owner to supply]</span>
            <h1 className={styles.title}>Sabi</h1>
            <p className={styles.description}>AI study companion for Nigerian undergraduates.</p>
            <div className={styles.ctaGroup}>
              <Link href="/auth" className="button-primary">
                Get Started
              </Link>
            </div>
          </main>
        )}

        {activeView === "pricing" && (
          <main
            style={{
              maxWidth: "800px",
              margin: "0 auto",
              padding: "var(--space-8) var(--space-4)",
              width: "100%",
            }}
          >
            <p
              style={{
                display: "inline-block",
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-1) var(--space-2)",
                marginBottom: "var(--space-4)",
                fontWeight: 600,
              }}
            >
              [Placeholder: owner to supply]
            </p>
            <h1 style={{ fontSize: "var(--font-size-2xl)", marginBottom: "var(--space-4)" }}>
              Pricing
            </h1>
            <p style={{ fontSize: "var(--font-size-lg)", marginBottom: "var(--space-6)" }}>
              Start free with daily Energy refills, or upgrade to Sabi Plus via Flutterwave.
            </p>
            <div
              style={{
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-6)",
                marginBottom: "var(--space-6)",
              }}
            >
              <h2 style={{ fontSize: "var(--font-size-xl)", marginBottom: "var(--space-2)" }}>
                Sabi Free
              </h2>
              <p style={{ marginBottom: "var(--space-4)" }}>
                Daily Energy refill for undergraduate coursework and study support.
              </p>
              <Link href="/auth" className="button-secondary">
                Get started for free
              </Link>
            </div>
            <div
              style={{
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-6)",
                marginBottom: "var(--space-6)",
              }}
            >
              <h2 style={{ fontSize: "var(--font-size-xl)", marginBottom: "var(--space-2)" }}>
                Sabi Plus
              </h2>
              <p style={{ marginBottom: "var(--space-4)" }}>
                Weekly (₦3,000) or Monthly (₦12,000) · Up to 150 questions/day · Pay with card, bank
                transfer, or USSD.
              </p>
              <Link href="/pay" className="button-primary">
                Pay with Flutterwave
              </Link>
            </div>
          </main>
        )}

        {activeView === "testimonials" && (
          <main
            style={{
              maxWidth: "800px",
              margin: "0 auto",
              padding: "var(--space-8) var(--space-4)",
              width: "100%",
            }}
          >
            <p
              style={{
                display: "inline-block",
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-1) var(--space-2)",
                marginBottom: "var(--space-4)",
                fontWeight: 600,
              }}
            >
              [Placeholder: owner to supply]
            </p>
            <h1 style={{ fontSize: "var(--font-size-2xl)", marginBottom: "var(--space-4)" }}>
              Testimonials
            </h1>
            <p style={{ fontSize: "var(--font-size-lg)", marginBottom: "var(--space-6)" }}>
              Real student experiences and feedback will be published here following the university
              pilot. Sabi does not publish invented testimonials or quotes.
            </p>
          </main>
        )}

        {activeView === "about" && (
          <main
            style={{
              maxWidth: "800px",
              margin: "0 auto",
              padding: "var(--space-8) var(--space-4)",
              width: "100%",
            }}
          >
            <p
              style={{
                display: "inline-block",
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-1) var(--space-2)",
                marginBottom: "var(--space-4)",
                fontWeight: 600,
              }}
            >
              [Placeholder: owner to supply]
            </p>
            <h1 style={{ fontSize: "var(--font-size-2xl)", marginBottom: "var(--space-4)" }}>
              About Sabi
            </h1>
            <p style={{ fontSize: "var(--font-size-lg)", marginBottom: "var(--space-4)" }}>
              Sabi is an AI chat application designed for Nigerian undergraduate students. It helps
              explain course concepts and guides research with checked, reliable sources.
            </p>
            <p
              style={{ fontSize: "var(--font-size-base)", lineHeight: "var(--line-height-normal)" }}
            >
              Built with an emphasis on academic integrity, Nigerian university curricula, and
              low-data accessibility.
            </p>
          </main>
        )}

        {activeView === "faq" && (
          <main
            style={{
              maxWidth: "800px",
              margin: "0 auto",
              padding: "var(--space-8) var(--space-4)",
              width: "100%",
            }}
          >
            <p
              style={{
                display: "inline-block",
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-1) var(--space-2)",
                marginBottom: "var(--space-4)",
                fontWeight: 600,
              }}
            >
              [Placeholder: owner to supply]
            </p>
            <h1 style={{ fontSize: "var(--font-size-2xl)", marginBottom: "var(--space-4)" }}>
              Frequently Asked Questions
            </h1>
            <p style={{ fontSize: "var(--font-size-lg)", marginBottom: "var(--space-6)" }}>
              Answers to common questions about Sabi, Energy, citations, and device support will be
              provided by the owner.
            </p>
          </main>
        )}
      </div>
      <MarketingFooter />
    </div>
  );
}
