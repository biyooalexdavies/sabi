import type { Metadata } from "next";
import MarketingHeader from "@/components/marketing-header";

export const metadata: Metadata = {
  title: "Testimonials",
};

export default function TestimonialsPage() {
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
          Testimonials
        </h1>
        <p style={{ fontSize: "var(--font-size-lg)", marginBottom: "var(--space-6)" }}>
          Real student experiences and feedback will be published here following the university
          pilot. Sabi does not publish invented testimonials or quotes.
        </p>
      </main>
    </div>
  );
}
