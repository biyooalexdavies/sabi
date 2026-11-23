import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default function ForgotPasswordPage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-4)",
      }}
    >
      <header style={{ marginBottom: "var(--space-6)" }}>
        <Link
          href="/"
          style={{ fontSize: "var(--font-size-2xl)", fontWeight: 700 }}
          aria-label="Sabi Home"
        >
          Sabi
        </Link>
      </header>

      <main
        style={{
          width: "100%",
          maxWidth: "400px",
          border: "var(--border-width-thin) solid var(--color-border)",
          padding: "var(--space-6)",
        }}
      >
        <h1
          style={{
            fontSize: "var(--font-size-xl)",
            marginBottom: "var(--space-4)",
            textAlign: "center",
          }}
        >
          Forgot password
        </h1>
        <p style={{ fontSize: "var(--font-size-sm)", marginBottom: "var(--space-4)" }}>
          Enter your email address to receive password reset instructions.
        </p>

        <form style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label htmlFor="forgot-email" style={{ fontWeight: 600 }}>
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              name="email"
              placeholder="student@university.edu.ng"
              style={{
                minHeight: "var(--min-tap-target)",
                padding: "var(--space-2) var(--space-3)",
                border: "var(--border-width-thin) solid var(--color-border)",
              }}
              readOnly
            />
          </div>

          <button type="button" className="button-primary" style={{ width: "100%" }}>
            Send reset link
          </button>

          <div
            style={{
              textAlign: "center",
              marginTop: "var(--space-4)",
              fontSize: "var(--font-size-sm)",
            }}
          >
            Remember your credentials?{" "}
            <Link href="/login" style={{ fontWeight: 600 }}>
              Log in
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}
