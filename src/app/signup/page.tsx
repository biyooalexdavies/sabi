import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Sign Up",
};

export default function SignupPage() {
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
          maxWidth: "440px",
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
          Create your account
        </h1>

        <form style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
            <label htmlFor="signup-email" style={{ fontWeight: 600 }}>
              Email address
            </label>
            <input
              id="signup-email"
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

          <fieldset
            style={{
              border: "var(--border-width-thin) solid var(--color-border)",
              padding: "var(--space-3)",
            }}
          >
            <legend style={{ fontWeight: 600, padding: "0 var(--space-2)" }}>
              Age band (PRD F24)
            </legend>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-2)",
                marginTop: "var(--space-2)",
              }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  minHeight: "var(--min-tap-target)",
                }}
              >
                <input type="radio" name="age-band" value="under-16" readOnly />
                <span>Under 16</span>
              </label>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  minHeight: "var(--min-tap-target)",
                }}
              >
                <input type="radio" name="age-band" value="16-17" readOnly />
                <span>16 to 17</span>
              </label>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  minHeight: "var(--min-tap-target)",
                }}
              >
                <input type="radio" name="age-band" value="18-plus" defaultChecked readOnly />
                <span>18 and over</span>
              </label>
            </div>
          </fieldset>

          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "var(--space-2)",
              padding: "var(--space-2) 0",
            }}
          >
            <input
              id="shared-phone"
              type="checkbox"
              name="shared-phone"
              style={{ marginTop: "4px" }}
              readOnly
            />
            <label htmlFor="shared-phone" style={{ fontSize: "var(--font-size-sm)" }}>
              Shared phone (PRD F1: log out automatically after 10 minutes without use)
            </label>
          </div>

          <button type="button" className="button-primary" style={{ width: "100%" }}>
            Create account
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
              textAlign: "center",
              marginTop: "var(--space-4)",
              fontSize: "var(--font-size-sm)",
            }}
          >
            Already have an account?{" "}
            <Link href="/login" style={{ fontWeight: 600 }}>
              Log in
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}
