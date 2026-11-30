"use client";

import { useState, useEffect, useRef, type CSSProperties, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type AuthFormType = "signup" | "login" | "forgot-password" | "reset-password";

const FORM_META: Record<AuthFormType, { title: string; heading: string }> = {
  signup: { title: "Sign Up | Sabi", heading: "Create your account" },
  login: { title: "Log In | Sabi", heading: "Log in" },
  "forgot-password": { title: "Forgot Password | Sabi", heading: "Forgot password" },
  "reset-password": { title: "Reset Password | Sabi", heading: "Reset password" },
};

const FORM_STYLE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-4)",
};
const ROW_FOOTER_STYLE: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginTop: "var(--space-2)",
  fontSize: "var(--font-size-sm)",
};
const CENTER_FOOTER_STYLE: CSSProperties = {
  textAlign: "center",
  marginTop: "var(--space-2)",
  fontSize: "var(--font-size-sm)",
};

function TextBtn(props: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      style={{
        background: "none",
        border: "none",
        padding: "0 var(--space-1)",
        minHeight: "var(--min-tap-target)",
        display: "inline-flex",
        alignItems: "center",
        fontWeight: 600,
        cursor: "pointer",
        textDecoration: "underline",
      }}
    >
      {props.label}
    </button>
  );
}

function AuthField(props: {
  id: string;
  label?: string;
  name?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  ariaDescribedBy?: string;
  value?: string;
  onChange?: (val: string) => void;
}) {
  const isEmail = props.id.includes("email");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.autoFocus) inputRef.current?.focus();
  }, [props.autoFocus, props.id]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      <label htmlFor={props.id} style={{ fontWeight: 600 }}>
        {props.label ?? (isEmail ? "Email address" : "Password")}
      </label>
      <input
        ref={inputRef}
        id={props.id}
        type={isEmail ? "email" : "password"}
        name={props.name ?? (isEmail ? "email" : "password")}
        autoComplete={props.autoComplete ?? (isEmail ? "email" : "new-password")}
        autoFocus={props.autoFocus}
        placeholder={isEmail ? "student@university.edu.ng" : undefined}
        aria-describedby={props.ariaDescribedBy}
        style={{ minHeight: "var(--min-tap-target)", padding: "var(--space-2) var(--space-3)" }}
        value={props.value}
        onChange={props.onChange ? (e) => props.onChange?.(e.target.value) : undefined}
      />
    </div>
  );
}

function CredentialsFooter(props: { isSignup: boolean; onSelect: (v: AuthFormType) => void }) {
  if (props.isSignup) {
    return (
      <div style={CENTER_FOOTER_STYLE}>
        Already have an account? <TextBtn label="Log in" onClick={() => props.onSelect("login")} />
      </div>
    );
  }
  return (
    <div style={ROW_FOOTER_STYLE}>
      <TextBtn label="Forgot password?" onClick={() => props.onSelect("forgot-password")} />
      <TextBtn label="Sign up" onClick={() => props.onSelect("signup")} />
    </div>
  );
}

function CredentialsForm(props: {
  mode: "signup" | "login";
  onSelect: (view: AuthFormType) => void;
  onSubmitAuth: (action: "signup" | "login", email: string, password: string) => Promise<void>;
  isSubmitting: boolean;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const isSignup = props.mode === "signup";
  return (
    <form
      aria-labelledby="auth-form-heading"
      style={FORM_STYLE}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        void props.onSubmitAuth(props.mode, email, password);
      }}
    >
      <AuthField id={`${props.mode}-email`} autoFocus value={email} onChange={setEmail} />
      <AuthField
        id={`${props.mode}-password`}
        autoComplete={isSignup ? "new-password" : "current-password"}
        value={password}
        onChange={setPassword}
      />
      <button
        type="submit"
        className="button-primary"
        style={{ width: "100%" }}
        disabled={props.isSubmitting}
      >
        {isSignup ? "Create account" : "Continue with Email"}
      </button>
      <CredentialsFooter isSignup={isSignup} onSelect={props.onSelect} />
    </form>
  );
}

function ForgotPasswordForm({ onSelect }: { onSelect: (view: AuthFormType) => void }) {
  return (
    <form aria-labelledby="auth-form-heading" style={FORM_STYLE}>
      <p id="forgot-email-hint" style={{ fontSize: "var(--font-size-sm)" }}>
        Enter your email address to receive password reset instructions.
      </p>
      <AuthField id="forgot-email" autoFocus ariaDescribedBy="forgot-email-hint" />
      <button type="button" className="button-primary" style={{ width: "100%" }}>
        Send reset link
      </button>
      <div style={ROW_FOOTER_STYLE}>
        <TextBtn label="Log in" onClick={() => onSelect("login")} />
        <TextBtn label="Reset password" onClick={() => onSelect("reset-password")} />
      </div>
    </form>
  );
}

function ResetPasswordForm({ onSelect }: { onSelect: (view: AuthFormType) => void }) {
  return (
    <form aria-labelledby="auth-form-heading" style={FORM_STYLE}>
      <AuthField id="new-password" label="New password" name="newPassword" autoFocus />
      <AuthField id="confirm-password" label="Confirm new password" name="confirmPassword" />
      <button type="button" className="button-primary" style={{ width: "100%" }}>
        Reset password
      </button>
      <div style={CENTER_FOOTER_STYLE}>
        <TextBtn label="Back to login" onClick={() => onSelect("login")} />
      </div>
    </form>
  );
}

async function postAuthCredentials(
  action: "signup" | "login",
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, email, password }),
    });
    const data = (await response.json()) as { ok?: boolean; error?: string };
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        error: data.error ?? "Unable to complete your request. Please try again.",
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error. Please check your connection and try again." };
  }
}

const SHELL_STYLE: CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  padding: "var(--space-4)",
};
const CARD_STYLE: CSSProperties = {
  width: "100%",
  maxWidth: "400px",
  border: "var(--border-width-thin) solid var(--color-border)",
  padding: "var(--space-6)",
};
const ALERT_STYLE: CSSProperties = {
  border: "var(--border-width-thin) solid var(--color-border)",
  padding: "var(--space-2) var(--space-3)",
  marginBottom: "var(--space-4)",
  fontSize: "var(--font-size-sm)",
};

const HEADING_STYLE: CSSProperties = {
  fontSize: "var(--font-size-xl)",
  marginBottom: "var(--space-4)",
  textAlign: "center",
};

export default function AuthPage() {
  const router = useRouter();
  const [activeForm, setActiveForm] = useState<AuthFormType>("signup");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    document.title = FORM_META[activeForm].title;
  }, [activeForm]);

  const handleSelectView = (view: AuthFormType) => {
    setErrorMsg(null);
    setActiveForm(view);
  };

  const handleSubmitAuth = async (action: "signup" | "login", email: string, password: string) => {
    setErrorMsg(null);
    setIsSubmitting(true);
    const result = await postAuthCredentials(action, email, password);
    setIsSubmitting(false);
    if (!result.ok) return setErrorMsg(result.error ?? null);
    router.push("/dashboard");
  };

  return (
    <div style={SHELL_STYLE}>
      <title>{FORM_META[activeForm].title}</title>
      <header style={{ marginBottom: "var(--space-6)" }}>
        <Link
          href="/"
          style={{ fontSize: "var(--font-size-2xl)", fontWeight: 700 }}
          aria-label="Sabi Home"
        >
          Sabi
        </Link>
      </header>
      <main style={CARD_STYLE}>
        <h1 id="auth-form-heading" aria-live="polite" style={HEADING_STYLE}>
          {FORM_META[activeForm].heading}
        </h1>
        {errorMsg && (
          <p role="alert" style={ALERT_STYLE}>
            {errorMsg}
          </p>
        )}
        {(activeForm === "signup" || activeForm === "login") && (
          <CredentialsForm
            key={activeForm}
            mode={activeForm}
            onSelect={handleSelectView}
            onSubmitAuth={handleSubmitAuth}
            isSubmitting={isSubmitting}
          />
        )}
        {activeForm === "forgot-password" && <ForgotPasswordForm onSelect={handleSelectView} />}
        {activeForm === "reset-password" && <ResetPasswordForm onSelect={handleSelectView} />}
      </main>
    </div>
  );
}
