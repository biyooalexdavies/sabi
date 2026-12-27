import type { Metadata } from "next";
import Link from "next/link";
import MarketingHeader from "@/components/marketing-header";
import MarketingFooter from "@/components/marketing-footer";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

export default function PrivacyPolicyPage() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <MarketingHeader />
      <main
        style={{
          flex: 1,
          maxWidth: "800px",
          width: "100%",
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
        <h1
          style={{
            fontSize: "var(--typography-headline-large-font-size)",
            marginBottom: "var(--space-4)",
          }}
        >
          Privacy Policy
        </h1>
        <p
          style={{
            fontSize: "var(--typography-title-large-font-size)",
            marginBottom: "var(--space-6)",
          }}
        >
          Details on how Sabi handles student data, privacy guards, and account deletion in
          accordance with Nigerian data protection rules will be supplied by the owner.
        </p>
        <Link href="/" className="button-secondary">
          Back to home
        </Link>
      </main>
      <MarketingFooter />
    </div>
  );
}
