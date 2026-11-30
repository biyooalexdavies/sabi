"use client";

import { useReducer, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";

export type AuthFormType = "signup" | "login" | "forgot-password" | "reset-password";

export const FORM_META: Record<AuthFormType, { title: string; heading: string }> = {
  signup: { title: "Sign Up | Sabi", heading: "Create your account" },
  login: { title: "Log In | Sabi", heading: "Log in" },
  "forgot-password": { title: "Forgot Password | Sabi", heading: "Forgot password" },
  "reset-password": { title: "Reset Password | Sabi", heading: "Reset password" },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const authEmailSchema = z.string().trim().toLowerCase().min(1).regex(EMAIL_PATTERN);
export const authPasswordSchema = z
  .string()
  .trim()
  .min(1)
  .regex(/[A-Z]/)
  .regex(/[a-z]/)
  .regex(/[0-9]/)
  .regex(/[^A-Za-z0-9]/);

export function isValidEmailFormat(value: string): boolean {
  return authEmailSchema.safeParse(value).success;
}

export function isValidPasswordFormat(value: string): boolean {
  return authPasswordSchema.safeParse(value).success;
}

interface AuthState {
  activeForm: AuthFormType;
  email: string;
  password: string;
  newPassword: string;
  confirmPassword: string;
  errorMsg: string | null;
  statusMsg: string | null;
  isSubmitting: boolean;
}

type AuthAction =
  | {
      type: "SET_FIELD";
      field: "email" | "password" | "newPassword" | "confirmPassword";
      value: string;
    }
  | { type: "SELECT_VIEW"; view: AuthFormType }
  | { type: "START_SUBMIT" }
  | { type: "SET_ERROR"; error: string | null }
  | { type: "SET_STATUS"; status: string | null; clearPasswords?: boolean };

const INITIAL_STATE: AuthState = {
  activeForm: "signup",
  email: "",
  password: "",
  newPassword: "",
  confirmPassword: "",
  errorMsg: null,
  statusMsg: null,
  isSubmitting: false,
};

function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "SET_FIELD":
      return { ...state, [action.field]: action.value.trim(), errorMsg: null };
    case "SELECT_VIEW":
      return {
        ...state,
        activeForm: action.view,
        email: "",
        password: "",
        newPassword: "",
        confirmPassword: "",
        errorMsg: null,
        statusMsg: null,
      };
    case "START_SUBMIT":
      return {
        ...state,
        email: state.email.trim().toLowerCase(),
        isSubmitting: true,
        errorMsg: null,
        statusMsg: null,
      };
    case "SET_ERROR":
      return { ...state, isSubmitting: false, errorMsg: action.error, statusMsg: null };
    case "SET_STATUS":
      return {
        ...state,
        isSubmitting: false,
        errorMsg: null,
        statusMsg: action.status,
        newPassword: action.clearPasswords ? "" : state.newPassword,
        confirmPassword: action.clearPasswords ? "" : state.confirmPassword,
      };
  }
}

async function postAuthApi(
  payload: Record<string, string>,
): Promise<{ ok: boolean; error?: string; message?: string }> {
  try {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as { ok?: boolean; error?: string; message?: string };
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        error: data.error ?? "Unable to complete your request. Please try again.",
      };
    }
    return { ok: true, message: data.message };
  } catch {
    return { ok: false, error: "Network error. Please check your connection and try again." };
  }
}

export interface AuthFlowState extends AuthState {
  setEmail: (val: string) => void;
  setPassword: (val: string) => void;
  setNewPassword: (val: string) => void;
  setConfirmPassword: (val: string) => void;
  selectView: (view: AuthFormType) => void;
  submitCredentials: (mode: "signup" | "login") => Promise<void>;
  submitForgotPassword: () => Promise<void>;
  submitResetPassword: () => void;
  canSubmitCredentials: boolean;
  canSubmitForgot: boolean;
  canSubmitReset: boolean;
}

const PASSWORD_RULE_ERROR =
  "Your password must contain at least one uppercase letter, one lowercase letter, one number, and one special character. Please update your password and try again.";

function validateCredentialsBeforeSubmit(email: string, password: string): string | null {
  if (!isValidEmailFormat(email)) {
    return "Please enter a valid email address and try again.";
  }
  if (!isValidPasswordFormat(password)) {
    return PASSWORD_RULE_ERROR;
  }
  return null;
}

function validateResetPasswords(newPass: string, confirmPass: string): string | null {
  if (!isValidPasswordFormat(newPass) || !isValidPasswordFormat(confirmPass)) {
    return PASSWORD_RULE_ERROR;
  }
  if (newPass.length < 8) {
    return "Your password must be at least 8 characters long. Please choose a longer password.";
  }
  if (newPass !== confirmPass) {
    return "Passwords do not match. Please re-enter your new password and try again.";
  }
  return null;
}

export function useAuthFlow(): AuthFlowState {
  const router = useRouter();
  const [state, dispatch] = useReducer(authReducer, INITIAL_STATE);

  useEffect(() => {
    document.title = FORM_META[state.activeForm].title;
  }, [state.activeForm]);

  const selectView = useCallback(
    (view: AuthFormType) => dispatch({ type: "SELECT_VIEW", view }),
    [],
  );

  const submitCredentials = useCallback(
    async (mode: "signup" | "login") => {
      const normalizedEmail = state.email.trim().toLowerCase();
      const err = validateCredentialsBeforeSubmit(normalizedEmail, state.password);
      if (err) return dispatch({ type: "SET_ERROR", error: err });
      dispatch({ type: "START_SUBMIT" });
      const res = await postAuthApi({
        action: mode,
        email: normalizedEmail,
        password: state.password,
      });
      if (!res.ok) return dispatch({ type: "SET_ERROR", error: res.error ?? null });
      router.push("/dashboard");
    },
    [state.email, state.password, router],
  );

  const submitForgotPassword = useCallback(async () => {
    const normalizedEmail = state.email.trim().toLowerCase();
    if (!isValidEmailFormat(normalizedEmail)) {
      return dispatch({
        type: "SET_ERROR",
        error: "Please enter a valid email address and try again.",
      });
    }
    dispatch({ type: "START_SUBMIT" });
    const res = await postAuthApi({ action: "forgot-password", email: normalizedEmail });
    if (!res.ok) return dispatch({ type: "SET_ERROR", error: res.error ?? null });
    dispatch({
      type: "SET_STATUS",
      status: res.message ?? "Password reset instructions have been sent to your email.",
    });
  }, [state.email]);

  const submitResetPassword = useCallback(() => {
    const err = validateResetPasswords(state.newPassword, state.confirmPassword);
    if (err) return dispatch({ type: "SET_ERROR", error: err });
    dispatch({
      type: "SET_STATUS",
      status: "Your password has been updated. Please log in with your new password.",
      clearPasswords: true,
    });
  }, [state.newPassword, state.confirmPassword]);

  return {
    ...state,
    setEmail: (value) => dispatch({ type: "SET_FIELD", field: "email", value }),
    setPassword: (value) => dispatch({ type: "SET_FIELD", field: "password", value }),
    setNewPassword: (value) => dispatch({ type: "SET_FIELD", field: "newPassword", value }),
    setConfirmPassword: (value) => dispatch({ type: "SET_FIELD", field: "confirmPassword", value }),
    selectView,
    submitCredentials,
    submitForgotPassword,
    submitResetPassword,
    canSubmitCredentials: isValidEmailFormat(state.email) && isValidPasswordFormat(state.password),
    canSubmitForgot: isValidEmailFormat(state.email),
    canSubmitReset:
      isValidPasswordFormat(state.newPassword) && isValidPasswordFormat(state.confirmPassword),
  };
}
