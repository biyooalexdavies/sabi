import type { Metadata } from "next";
import MarketingHeader from "@/components/marketing-header";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Pricing",
};

export default function PricingPage() {
  return (
    <div>
      <MarketingHeader />
      <main
        style={{
          maxWidth: "800px",
          margin: "0 auto",
          padding: "var(--space-8) var(--space-4)",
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
          Sabi Plus pricing and billing options are currently undecided per PRD OQ1. Free tier
          accounts receive daily Energy for course questions.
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
          <Link href="/signup" className="button-primary">
            Get started for free
          </Link>
        </div>
      </main>
    </div>
  );
}
