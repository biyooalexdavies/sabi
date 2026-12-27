"use client";

import { useEffect, useRef, type CSSProperties, type FormEvent } from "react";
import Link from "next/link";
import SabiLogo from "@/components/sabi-logo";
import {
  useAuthFlow,
  FORM_META,
  isValidEmailFormat,
  isValidPasswordFormat,
  type AuthFormType,
  type AuthFlowState,
} from "@/app/auth/use-auth-flow";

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
  fontSize: "var(--typography-body-medium-font-size)",
};
const CENTER_FOOTER_STYLE: CSSProperties = {
  textAlign: "center",
  marginTop: "var(--space-2)",
  fontSize: "var(--typography-body-medium-font-size)",
};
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
const HEADING_STYLE: CSSProperties = {
  fontSize: "var(--typography-headline-small-font-size)",
  marginBottom: "var(--space-4)",
  textAlign: "center",
};
const BANNER_STYLE: CSSProperties = {
  border: "var(--border-width-thin) solid var(--color-border)",
  padding: "var(--space-2) var(--space-3)",
  marginBottom: "var(--space-4)",
  fontSize: "var(--typography-body-medium-font-size)",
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

function SubmitButton(props: { label: string; disabled: boolean }) {
  return (
    <button
      type="submit"
      className="button-primary"
      style={{ width: "100%" }}
      disabled={props.disabled}
      aria-disabled={props.disabled}
    >
      {props.label}
    </button>
  );
}

function InlineFieldValidation({ isEmail, value }: { isEmail: boolean; value: string }) {
  if (value.length === 0) return null;
  if (isEmail) {
    if (isValidEmailFormat(value)) return null;
    return (
      <p style={{ fontSize: "var(--typography-body-medium-font-size)", margin: 0 }}>
        Enter a valid email address
      </p>
    );
  }
  if (isValidPasswordFormat(value)) return null;
  return (
    <div style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
      <p style={{ margin: 0 }}>Your password must contain:</p>
      <ul style={{ margin: "var(--space-1) 0 0 var(--space-4)", padding: 0 }}>
        <li>At least one uppercase letter</li>
        <li>At least one lowercase letter</li>
        <li>At least one number</li>
        <li>At least one special character</li>
      </ul>
    </div>
  );
}

const FIELD_META: Record<string, { label: string; name: string }> = {
  "new-password": { label: "New password", name: "newPassword" },
  "confirm-password": { label: "Confirm new password", name: "confirmPassword" },
};

function AuthField(props: {
  id: string;
  autoComplete?: string;
  autoFocus?: boolean;
  ariaDescribedBy?: string;
  value: string;
  onChange: (val: string) => void;
}) {
  const isEmail = props.id.includes("email");
  const meta = FIELD_META[props.id];
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.autoFocus) inputRef.current?.focus();
  }, [props.autoFocus, props.id]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      <label htmlFor={props.id} style={{ fontWeight: 600 }}>
        {meta?.label ?? (isEmail ? "Email address" : "Password")}
      </label>
      <input
        ref={inputRef}
        id={props.id}
        type={isEmail ? "email" : "password"}
        name={meta?.name ?? (isEmail ? "email" : "password")}
        autoComplete={props.autoComplete ?? (isEmail ? "email" : "new-password")}
        autoFocus={props.autoFocus}
        placeholder={isEmail ? "student@university.edu.ng" : undefined}
        aria-describedby={props.ariaDescribedBy}
        style={{ minHeight: "var(--min-tap-target)", padding: "var(--space-2) var(--space-3)" }}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value.trim())}
      />
      <InlineFieldValidation isEmail={isEmail} value={props.value} />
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

function CredentialsForm({ flow, mode }: { flow: AuthFlowState; mode: "signup" | "login" }) {
  const isSignup = mode === "signup";
  return (
    <form
      noValidate
      aria-labelledby="auth-form-heading"
      aria-busy={flow.isSubmitting}
      style={FORM_STYLE}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        void flow.submitCredentials(mode);
      }}
    >
      <AuthField id={`${mode}-email`} autoFocus value={flow.email} onChange={flow.setEmail} />
      <AuthField
        id={`${mode}-password`}
        autoComplete={isSignup ? "new-password" : "current-password"}
        value={flow.password}
        onChange={flow.setPassword}
      />
      <SubmitButton
        label={isSignup ? "Create account" : "Continue with Email"}
        disabled={flow.isSubmitting || !flow.canSubmitCredentials}
      />
      <CredentialsFooter isSignup={isSignup} onSelect={flow.selectView} />
    </form>
  );
}

function ForgotPasswordForm({ flow }: { flow: AuthFlowState }) {
  return (
    <form
      noValidate
      aria-labelledby="auth-form-heading"
      aria-busy={flow.isSubmitting}
      style={FORM_STYLE}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        void flow.submitForgotPassword();
      }}
    >
      <p id="forgot-email-hint" style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
        Enter your email address to receive password reset instructions.
      </p>
      <AuthField
        id="forgot-email"
        autoFocus
        ariaDescribedBy="forgot-email-hint"
        value={flow.email}
        onChange={flow.setEmail}
      />
      <SubmitButton label="Send reset link" disabled={flow.isSubmitting || !flow.canSubmitForgot} />
      <div style={ROW_FOOTER_STYLE}>
        <TextBtn label="Log in" onClick={() => flow.selectView("login")} />
        <TextBtn label="Reset password" onClick={() => flow.selectView("reset-password")} />
      </div>
    </form>
  );
}

function ResetPasswordForm({ flow }: { flow: AuthFlowState }) {
  return (
    <form
      noValidate
      aria-labelledby="auth-form-heading"
      style={FORM_STYLE}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        flow.submitResetPassword();
      }}
    >
      <AuthField
        id="new-password"
        autoFocus
        value={flow.newPassword}
        onChange={flow.setNewPassword}
      />
      <AuthField
        id="confirm-password"
        value={flow.confirmPassword}
        onChange={flow.setConfirmPassword}
      />
      <SubmitButton label="Reset password" disabled={!flow.canSubmitReset} />
      <div style={CENTER_FOOTER_STYLE}>
        <TextBtn label="Back to login" onClick={() => flow.selectView("login")} />
      </div>
    </form>
  );
}

export default function AuthPage() {
  const flow = useAuthFlow();
  const { activeForm, errorMsg, statusMsg } = flow;
  return (
    <div style={SHELL_STYLE}>
      <title>{FORM_META[activeForm].title}</title>
      <header style={{ marginBottom: "var(--space-6)" }}>
        <Link
          href="/"
          aria-label="Sabi Home"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "var(--min-tap-target)",
            minWidth: "var(--min-tap-target)",
          }}
        >
          <SabiLogo size="lg" />
        </Link>
      </header>
      <main style={CARD_STYLE}>
        <h1 id="auth-form-heading" aria-live="polite" style={HEADING_STYLE}>
          {FORM_META[activeForm].heading}
        </h1>
        {errorMsg && (
          <p role="alert" style={BANNER_STYLE}>
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p role="status" aria-live="polite" style={BANNER_STYLE}>
            {statusMsg}
          </p>
        )}
        {(activeForm === "signup" || activeForm === "login") && (
          <CredentialsForm key={activeForm} flow={flow} mode={activeForm} />
        )}
        {activeForm === "forgot-password" && <ForgotPasswordForm flow={flow} />}
        {activeForm === "reset-password" && <ResetPasswordForm flow={flow} />}
      </main>
    </div>
  );
}
