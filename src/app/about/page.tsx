import type { Metadata } from "next";
import MarketingHeader from "@/components/marketing-header";

export const metadata: Metadata = {
  title: "About",
};

export default function AboutPage() {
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
          About Sabi
        </h1>
        <p style={{ fontSize: "var(--font-size-lg)", marginBottom: "var(--space-4)" }}>
          Sabi is an AI chat application designed for Nigerian undergraduate students. It helps
          explain course concepts and guides research with checked, reliable sources.
        </p>
        <p style={{ fontSize: "var(--font-size-base)", lineHeight: "var(--line-height-normal)" }}>
          Built with an emphasis on academic integrity, Nigerian university curricula, and low-data
          accessibility.
        </p>
      </main>
    </div>
  );
}
