"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatMinorCurrency } from "@/server/currency";
import type { ProrationQuote } from "@/server/payment-proration";
import type { PlanCode, SabiPlusPlan } from "@/server/payment-store";

interface PaymentCheckoutProps {
  plans: SabiPlusPlan[];
  authenticated: boolean;
  accountEmail: string | null;
  plusActive: boolean;
  inGracePeriod: boolean;
  autoRenew: boolean;
  plusExpiresAt: string | null;
  graceEndsAt: string | null;
  prorationQuotes?: Record<PlanCode, ProrationQuote> | null;
  initialTxRef: string | null;
  initialTransactionId: string | null;
  initialCallbackStatus: string | null;
}

interface CallbackVerificationState {
  loading: boolean;
  ok: boolean;
  status: string | null;
  message: string | null;
  txRef: string | null;
  amountMinor: number | null;
  currency: string | null;
}

function PlanCardsGroup(props: {
  plans: SabiPlusPlan[];
  selectedPlan: PlanCode;
  onSelect: (code: PlanCode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Sabi Plus billing plans"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "var(--space-3)",
      }}
    >
      {props.plans.map((plan) => {
        const active = props.selectedPlan === plan.code;
        return (
          <button
            key={plan.code}
            type="button"
            aria-pressed={active}
            onClick={() => props.onSelect(plan.code)}
            style={{
              textAlign: "left",
              padding: "var(--space-4)",
              border: "var(--border-width-thin) solid var(--color-border)",
              backgroundColor: active ? "var(--color-primary-bg)" : "var(--color-bg)",
              color: active ? "var(--color-primary-text)" : "var(--color-text)",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-1)",
            }}
          >
            <strong style={{ fontSize: "var(--typography-body-large-font-size)" }}>
              {plan.name}
            </strong>
            <span
              style={{ fontSize: "var(--typography-headline-small-font-size)", fontWeight: 700 }}
            >
              {formatMinorCurrency(plan.amountMinor, plan.currency)}
            </span>
            <span style={{ fontSize: "var(--typography-body-small-font-size)" }}>
              {plan.billingLabel} · Up to 150 questions/day
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function PaymentCheckoutClient(props: PaymentCheckoutProps) {
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>("weekly");
  const [email, setEmail] = useState(props.accountEmail ?? "");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [autoRenewEnabled, setAutoRenewEnabled] = useState(props.autoRenew);
  const [cancelling, setCancelling] = useState(false);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const [verifyState, setVerifyState] = useState<CallbackVerificationState>({
    loading: Boolean(props.initialTxRef || props.initialTransactionId),
    ok: false,
    status: null,
    message: null,
    txRef: props.initialTxRef,
    amountMinor: null,
    currency: null,
  });

  useEffect(() => {
    if (!props.initialTxRef && !props.initialTransactionId) return;
    const qs = new URLSearchParams();
    if (props.initialTxRef) qs.set("tx_ref", props.initialTxRef);
    if (props.initialTransactionId) qs.set("transaction_id", props.initialTransactionId);
    if (props.initialCallbackStatus) qs.set("status", props.initialCallbackStatus);

    fetch(`/api/payments?${qs.toString()}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          status?: string;
          error?: string;
          txRef?: string;
          amountMinor?: number;
          currency?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          setVerifyState({
            loading: false,
            ok: false,
            status: data?.status ?? "failed",
            message: data?.error ?? "Unable to confirm payment right now. Please try again.",
            txRef: props.initialTxRef,
            amountMinor: null,
            currency: null,
          });
          return;
        }
        setVerifyState({
          loading: false,
          ok: true,
          status: data.status ?? "successful",
          message: "Payment verified! Your Sabi Plus access is active and a receipt was emailed.",
          txRef: data.txRef ?? props.initialTxRef,
          amountMinor: data.amountMinor ?? null,
          currency: data.currency ?? "NGN",
        });
      })
      .catch(() => {
        setVerifyState({
          loading: false,
          ok: false,
          status: "activating",
          message: "Payment verification timed out. Please refresh shortly.",
          txRef: props.initialTxRef,
          amountMinor: null,
          currency: null,
        });
      });
  }, [props.initialTxRef, props.initialTransactionId, props.initialCallbackStatus]);

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [selectedPlan, email, name]);

  const activePlan = props.plans.find((p) => p.code === selectedPlan) ?? props.plans[0];
  const activeQuote = props.prorationQuotes?.[selectedPlan] ?? null;
  const dueMinor = activeQuote ? activeQuote.chargeMinor : (activePlan?.amountMinor ?? 0);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    idempotencyKeyRef.current ??=
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sabi-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          planCode: selectedPlan,
          email: email.trim() || undefined,
          name: name.trim() || undefined,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        paymentUrl?: string;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok || !data.paymentUrl) {
        setFormError(data?.error ?? "Unable to start Flutterwave checkout. Please try again.");
        setSubmitting(false);
        return;
      }
      window.location.assign(data.paymentUrl);
    } catch {
      setFormError("Network error while connecting to Flutterwave. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <header style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <h1 style={{ fontSize: "var(--typography-headline-large-font-size)" }}>
          Subscribe to Sabi Plus
        </h1>
        <p style={{ fontSize: "var(--typography-body-large-font-size)" }}>
          {props.authenticated
            ? `Signed in as ${props.accountEmail ?? "your Sabi account"}.`
            : "Guest checkout supported: pay now with your email address, or log in to link your account."}
        </p>
        {props.inGracePeriod && (
          <p
            role="alert"
            style={{
              border: "var(--border-width-thin) solid var(--color-border)",
              padding: "var(--space-2) var(--space-3)",
              fontSize: "var(--typography-body-medium-font-size)",
            }}
          >
            Payment update required: your 3-day grace period ends on{" "}
            {props.graceEndsAt ? props.graceEndsAt.slice(0, 10) : "in 3 days"}. Complete a payment
            below to keep Sabi Plus before moving to the Free plan.
          </p>
        )}
        {props.plusActive && props.plusExpiresAt && !props.inGracePeriod && (
          <div
            role="status"
            style={{
              border: "var(--border-width-thin) solid var(--color-border)",
              padding: "var(--space-2) var(--space-3)",
              fontSize: "var(--typography-body-medium-font-size)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "var(--space-2)",
            }}
          >
            <span>
              {autoRenewEnabled
                ? `Sabi Plus active until ${props.plusExpiresAt.slice(0, 10)}. Paying again extends your plan.`
                : `Auto-renewal is disabled. Your Sabi Plus plan ends on ${props.plusExpiresAt.slice(0, 10)}.`}
            </span>
            {props.authenticated && autoRenewEnabled && (
              <button
                type="button"
                className="button-secondary"
                disabled={cancelling}
                onClick={async () => {
                  setCancelling(true);
                  try {
                    const res = await fetch("/api/payments/subscription", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "cancel" }),
                    });
                    const data = (await res.json().catch(() => null)) as {
                      ok?: boolean;
                      endsAt?: string;
                      error?: string;
                    } | null;
                    if (res.ok && data?.ok) {
                      setAutoRenewEnabled(false);
                      setCancelNotice(
                        `Auto-renewal disabled. Your Sabi Plus plan ends on ${(data.endsAt ?? props.plusExpiresAt ?? "").slice(0, 10)}.`,
                      );
                    } else {
                      setCancelNotice(data?.error ?? "Unable to cancel auto-renewal.");
                    }
                  } finally {
                    setCancelling(false);
                  }
                }}
              >
                {cancelling ? "Cancelling..." : "Cancel auto-renewal"}
              </button>
            )}
          </div>
        )}
        {cancelNotice && (
          <p role="status" style={{ fontSize: "var(--typography-body-medium-font-size)" }}>
            {cancelNotice}
          </p>
        )}
      </header>

      {(verifyState.loading || verifyState.message) && (
        <section
          aria-live="polite"
          style={{
            border: "var(--border-width-thin) solid var(--color-border)",
            padding: "var(--space-4)",
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-2)",
          }}
        >
          <strong>
            {verifyState.loading
              ? "Verifying Flutterwave payment..."
              : verifyState.ok
                ? "Payment Confirmed"
                : "Payment Status"}
          </strong>
          {verifyState.message && <p>{verifyState.message}</p>}
          {verifyState.txRef && (
            <p style={{ fontSize: "var(--typography-body-small-font-size)" }}>
              Reference: {verifyState.txRef}
              {verifyState.amountMinor !== null
                ? ` · Amount: ${formatMinorCurrency(verifyState.amountMinor, verifyState.currency ?? "NGN")}`
                : ""}
            </p>
          )}
        </section>
      )}

      <form
        onSubmit={handleSubmit}
        style={{
          border: "var(--border-width-thin) solid var(--color-border)",
          padding: "var(--space-6)",
          display: "flex",
          flexDirection: "column",
          gap: "var(--space-4)",
        }}
      >
        <PlanCardsGroup
          plans={props.plans}
          selectedPlan={selectedPlan}
          onSelect={setSelectedPlan}
        />

        {activeQuote &&
          (activeQuote.action === "upgrade" || activeQuote.action === "downgrade") && (
            <p
              role="status"
              style={{
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-2) var(--space-3)",
                fontSize: "var(--typography-body-medium-font-size)",
              }}
            >
              Prorated {activeQuote.action}:{" "}
              {formatMinorCurrency(activeQuote.creditMinor, activeQuote.currency)} unused credit
              applied from your {activeQuote.currentPlanCode} plan ({activeQuote.remainingDays} days
              left).{" "}
              {dueMinor === 0
                ? `Due today: ${formatMinorCurrency(0, activeQuote.currency)} (${activeQuote.grantedDays} days on ${activeQuote.targetPlanCode}).`
                : `Due today: ${formatMinorCurrency(dueMinor, activeQuote.currency)}.`}
            </p>
          )}

        {activeQuote &&
          (activeQuote.action === "upgrade" || activeQuote.action === "downgrade") && (
            <p
              role="status"
              style={{
                border: "var(--border-width-thin) solid var(--color-border)",
                padding: "var(--space-2) var(--space-3)",
                fontSize: "var(--typography-body-medium-font-size)",
              }}
            >
              Prorated {activeQuote.action}:{" "}
              {formatMinorCurrency(activeQuote.creditMinor, activeQuote.currency)} unused credit
              applied from your {activeQuote.currentPlanCode} plan ({activeQuote.remainingDays} days
              left).{" "}
              {dueMinor === 0
                ? `Due today: ${formatMinorCurrency(0, activeQuote.currency)} (${activeQuote.grantedDays} days on ${activeQuote.targetPlanCode}).`
                : `Due today: ${formatMinorCurrency(dueMinor, activeQuote.currency)}.`}
            </p>
          )}

        <label style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          <span style={{ fontSize: "var(--typography-body-medium-font-size)", fontWeight: 600 }}>
            Email address for receipt
          </span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@university.edu.ng"
            style={{ padding: "var(--space-2) var(--space-3)", minHeight: "var(--min-tap-target)" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          <span style={{ fontSize: "var(--typography-body-medium-font-size)", fontWeight: 600 }}>
            Full name (optional)
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Chinedu Okafor"
            style={{ padding: "var(--space-2) var(--space-3)", minHeight: "var(--min-tap-target)" }}
          />
        </label>

        {formError && (
          <p
            role="alert"
            style={{
              border: "var(--border-width-thin) solid var(--color-border)",
              padding: "var(--space-2) var(--space-3)",
              fontSize: "var(--typography-body-medium-font-size)",
            }}
          >
            {formError}
          </p>
        )}

        <p style={{ fontSize: "var(--typography-body-small-font-size)" }}>
          Pay securely via Flutterwave using card, bank transfer, or USSD. Sabi stores zero card
          numbers.
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)" }}>
          <button type="submit" className="button-primary" disabled={submitting}>
            {submitting
              ? "Starting checkout..."
              : dueMinor === 0 && activeQuote && activeQuote.action !== "subscribe"
                ? `Switch to ${activePlan?.name ?? "plan"} (${formatMinorCurrency(0, activeQuote.currency)})`
                : `Pay ${activePlan ? formatMinorCurrency(dueMinor, activePlan.currency) : ""} with Flutterwave`}
          </button>
          {props.authenticated ? (
            <Link href="/dashboard" className="button-secondary">
              Back to Dashboard
            </Link>
          ) : (
            <Link href="/auth" className="button-secondary">
              Log in or Sign up
            </Link>
          )}
        </div>
      </form>
    </div>
  );
}
