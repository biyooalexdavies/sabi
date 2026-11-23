import type { Metadata } from "next";
import MarketingHeader from "@/components/marketing-header";

export const metadata: Metadata = {
  title: "FAQ",
};

export default function FaqPage() {
  return (
    <div>
      <MarketingHeader />
      <main
        style={{ maxWidth: "800px", margin: "0 auto", padding: "var(--space-8) var(--space-4)" }}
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
    </div>
  );
}
