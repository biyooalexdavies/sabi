"use client";

import { useState, useEffect, type CSSProperties } from "react";
import Link from "next/link";

type AuthFormType = "signup" | "login" | "forgot-password" | "reset-password";

const FORM_TITLES: Record<AuthFormType, string> = {
  signup: "Sign Up | Sabi",
  login: "Log In | Sabi",
  "forgot-password": "Forgot Password | Sabi",
  "reset-password": "Reset Password | Sabi",
};

const TEXT_BTN_STYLE: CSSProperties = {
  background: "none",
  border: "none",
  padding: 0,
  fontWeight: 600,
  cursor: "pointer",
  textDecoration: "underline",
};

const INPUT_STYLE: CSSProperties = {
  minHeight: "var(--min-tap-target)",
  padding: "var(--space-2) var(--space-3)",
};

function SignupForm({ onSelect }: { onSelect: (view: AuthFormType) => void }) {
  return (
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
          style={INPUT_STYLE}
          readOnly
        />
      </div>
      <button type="button" className="button-primary" style={{ width: "100%" }}>
        Create account
      </button>
      <div
        style={{
          textAlign: "center",
          marginTop: "var(--space-4)",
          fontSize: "var(--font-size-sm)",
        }}
      >
        Already have an account?{" "}
        <button type="button" style={TEXT_BTN_STYLE} onClick={() => onSelect("login")}>
          Log in
        </button>
      </div>
    </form>
  );
}

function LoginForm({ onSelect }: { onSelect: (view: AuthFormType) => void }) {
  return (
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
          style={INPUT_STYLE}
          readOnly
        />
      </div>
      <button type="button" className="button-primary" style={{ width: "100%" }}>
        Continue with Email
      </button>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: "var(--space-4)",
          fontSize: "var(--font-size-sm)",
        }}
      >
        <button type="button" style={TEXT_BTN_STYLE} onClick={() => onSelect("forgot-password")}>
          Forgot password?
        </button>
        <button type="button" style={TEXT_BTN_STYLE} onClick={() => onSelect("signup")}>
          Sign up
        </button>
      </div>
    </form>
  );
}

function ForgotPasswordForm({ onSelect }: { onSelect: (view: AuthFormType) => void }) {
  return (
    <form style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <p style={{ fontSize: "var(--font-size-sm)" }}>
        Enter your email address to receive password reset instructions.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <label htmlFor="forgot-email" style={{ fontWeight: 600 }}>
          Email address
        </label>
        <input
          id="forgot-email"
          type="email"
          name="email"
          placeholder="student@university.edu.ng"
          style={INPUT_STYLE}
          readOnly
        />
      </div>
      <button type="button" className="button-primary" style={{ width: "100%" }}>
        Send reset link
      </button>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginTop: "var(--space-4)",
          fontSize: "var(--font-size-sm)",
        }}
      >
        <button type="button" style={TEXT_BTN_STYLE} onClick={() => onSelect("login")}>
          Log in
        </button>
        <button type="button" style={TEXT_BTN_STYLE} onClick={() => onSelect("reset-password")}>
          Reset password
        </button>
      </div>
    </form>
  );
}

function ResetPasswordForm({ onSelect }: { onSelect: (view: AuthFormType) => void }) {
  return (
    <form style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <label htmlFor="new-password" style={{ fontWeight: 600 }}>
          New password
        </label>
        <input id="new-password" type="password" name="newPassword" style={INPUT_STYLE} readOnly />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <label htmlFor="confirm-password" style={{ fontWeight: 600 }}>
          Confirm new password
        </label>
        <input
          id="confirm-password"
          type="password"
          name="confirmPassword"
          style={INPUT_STYLE}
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
        <button type="button" style={TEXT_BTN_STYLE} onClick={() => onSelect("login")}>
          Back to login
        </button>
      </div>
    </form>
  );
}

const HEADING_TEXT: Record<AuthFormType, string> = {
  signup: "Create your account",
  login: "Log in",
  "forgot-password": "Forgot password",
  "reset-password": "Reset password",
};

export default function AuthPage() {
  const [activeForm, setActiveForm] = useState<AuthFormType>("signup");

  useEffect(() => {
    document.title = FORM_TITLES[activeForm];
  }, [activeForm]);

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
      <title>{FORM_TITLES[activeForm]}</title>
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
          {HEADING_TEXT[activeForm]}
        </h1>
        {activeForm === "signup" && <SignupForm onSelect={setActiveForm} />}
        {activeForm === "login" && <LoginForm onSelect={setActiveForm} />}
        {activeForm === "forgot-password" && <ForgotPasswordForm onSelect={setActiveForm} />}
        {activeForm === "reset-password" && <ResetPasswordForm onSelect={setActiveForm} />}
      </main>
    </div>
  );
}
