import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Reset Password",
};

export default function ResetPasswordPage() {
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
          Reset password
        </h1>

        <form style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label htmlFor="new-password" style={{ fontWeight: 600 }}>
              New password
            </label>
            <input
              id="new-password"
              type="password"
              name="newPassword"
              style={{
                minHeight: "var(--min-tap-target)",
                padding: "var(--space-2) var(--space-3)",
                border: "var(--border-width-thin) solid var(--color-border)",
              }}
              readOnly
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label htmlFor="confirm-password" style={{ fontWeight: 600 }}>
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              name="confirmPassword"
              style={{
                minHeight: "var(--min-tap-target)",
                padding: "var(--space-2) var(--space-3)",
                border: "var(--border-width-thin) solid var(--color-border)",
              }}
              readOnly
            />
          </div>

          <button type="button" className="button-primary" style={{ width: "100%" }}>
            Reset password
          </button>

          <div
            style={{
              textAlign: "center",
              marginTop: "var(--space-4)",
              fontSize: "var(--font-size-sm)",
            }}
          >
            <Link href="/login" style={{ fontWeight: 600 }}>
              Back to login
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}
