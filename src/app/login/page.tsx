import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Log In",
};

export default function LoginPage() {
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
          Log in
        </h1>

        <form style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label htmlFor="login-email" style={{ fontWeight: 600 }}>
              Email address
            </label>
            <input
              id="login-email"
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
            Continue with Email
          </button>

          <div
            style={{
              textAlign: "center",
              margin: "var(--space-2) 0",
              fontSize: "var(--font-size-sm)",
              fontWeight: 600,
            }}
          >
            or
          </div>

          <button type="button" className="button-secondary" style={{ width: "100%" }}>
            Continue with Google
          </button>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginTop: "var(--space-4)",
              fontSize: "var(--font-size-sm)",
            }}
          >
            <Link href="/forgot-password">Forgot password?</Link>
            <Link href="/signup">Sign up</Link>
          </div>
        </form>
      </main>
    </div>
  );
}
