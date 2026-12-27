import { z } from "zod";
import { toMajorUnits, toMinorUnits } from "@/server/currency";
import {
  getDefaultPaymentLogStore,
  recordPaymentLog,
  type PaymentLogSource,
  type PaymentLogStore,
} from "@/server/payment-logs";
import { calculateCancelProration } from "@/server/payment-proration";
import {
  F12_GRACE_PERIOD_DAYS,
  getDefaultPaymentStore,
  getFlutterwaveConfig,
  getSabiPlusPlans,
  type PaymentRecord,
  type PaymentStore,
} from "@/server/payment-store";
import type { FetchLike } from "@/server/payments";

const FLW_BASE_URL = "https://api.flutterwave.com/v3";

const refundRequestSchema = z
  .object({
    txRef: z.string().trim().min(1).max(120).optional(),
    transactionId: z.string().trim().min(1).max(80).optional(),
    amountMinor: z.number().int().positive().optional(),
    reason: z.string().trim().max(200).optional(),
    callProvider: z.boolean().default(false),
  })
  .refine((v) => Boolean(v.txRef || v.transactionId), {
    message: "Provide txRef or transactionId.",
  });

export type RefundProcessResult =
  | {
      ok: true;
      status: "refunded" | "partially_refunded";
      txRef: string;
      refundedMinor: number;
      remainingMinor: number;
      expiresAt: Date | null;
    }
  | { ok: false; code: "invalid" | "not_found" | "provider_error"; error: string };

export interface RefundServiceOptions {
  userId?: string | null;
  source?: PaymentLogSource;
  now?: Date;
  env?: Record<string, string | undefined>;
  store?: PaymentStore;
  logStore?: PaymentLogStore;
  fetchFn?: FetchLike;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

async function callFlutterwaveRefund(params: {
  secretKey: string;
  flwTransactionId: string;
  amountMajor: number;
  fetchFn: FetchLike;
}): Promise<boolean> {
  try {
    const res = await params.fetchFn(
      `${FLW_BASE_URL}/transactions/${encodeURIComponent(params.flwTransactionId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ amount: params.amountMajor }),
      },
    );
    if (!res.ok) return false;
    const body = (await res.json()) as { status?: string };
    return body.status === "success";
  } catch {
    return false;
  }
}

function computeReducedExpiry(params: {
  payment: PaymentRecord;
  nextRefundedMinor: number;
  durationDays: number;
  now: Date;
}): Date {
  const { payment, nextRefundedMinor, durationDays, now } = params;
  if (nextRefundedMinor >= payment.amountMinor) {
    return new Date(now.getTime() - 1000);
  }
  const anchor = payment.paidAt ?? payment.createdAt;
  const remainingRatio = Math.max(0, payment.amountMinor - nextRefundedMinor) / payment.amountMinor;
  const reducedMs = Math.round(durationDays * 24 * 60 * 60 * 1000 * remainingRatio);
  const candidate = new Date(anchor.getTime() + reducedMs);
  const existingMs = payment.expiresAt?.getTime() ?? candidate.getTime();
  return new Date(Math.min(existingMs, candidate.getTime()));
}

/**
 * Processes a full or partial refund, calls Flutterwave when requested, and removes/reduces Plus access.
 */
export async function processPaymentRefund(
  rawInput: unknown,
  options?: RefundServiceOptions,
): Promise<RefundProcessResult> {
  const parsed = refundRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, code: "invalid", error: "Please provide a valid payment reference." };
  }

  const store = options?.store ?? getDefaultPaymentStore();
  const logStore = options?.logStore ?? getDefaultPaymentLogStore();
  const source: PaymentLogSource = options?.source ?? "verify_api";
  const now = options?.now ?? new Date();

  let payment = parsed.data.txRef ? await store.findByTxRef(parsed.data.txRef) : null;
  if (!payment && parsed.data.transactionId) {
    payment = await store.findByTransactionId(parsed.data.transactionId);
  }
  if (!payment) {
    return { ok: false, code: "not_found", error: "Payment record not found." };
  }
  if (payment.status !== "successful" && payment.status !== "partially_refunded") {
    return {
      ok: false,
      code: "invalid",
      error: "Only completed payments can be refunded.",
    };
  }

  const remainingRefundable = payment.amountMinor - payment.refundedMinor;
  const refundMinor = parsed.data.amountMinor ?? remainingRefundable;
  if (refundMinor <= 0 || refundMinor > remainingRefundable) {
    return {
      ok: false,
      code: "invalid",
      error: "Refund amount exceeds the remaining refundable payment balance.",
    };
  }

  if (parsed.data.callProvider) {
    const config = getFlutterwaveConfig(options?.env);
    if (!config.secretKey || !payment.flwTransactionId) {
      return {
        ok: false,
        code: "provider_error",
        error: "Unable to initiate Flutterwave refund for this transaction.",
      };
    }
    await recordPaymentLog(
      {
        paymentId: payment.id,
        txRef: payment.txRef,
        flwTransactionId: payment.flwTransactionId,
        event: "refund.initiated",
        source,
        amountMinor: refundMinor,
        currency: payment.currency,
        message: "Refund requested from Flutterwave.",
      },
      logStore,
    );
    const ok = await callFlutterwaveRefund({
      secretKey: config.secretKey,
      flwTransactionId: payment.flwTransactionId,
      amountMajor: toMajorUnits(refundMinor, payment.currency),
      fetchFn: options?.fetchFn ?? fetch,
    });
    if (!ok) {
      return {
        ok: false,
        code: "provider_error",
        error: "Flutterwave refund request failed. Please retry shortly.",
      };
    }
  }

  const nextRefundedMinor = payment.refundedMinor + refundMinor;
  const isFull = nextRefundedMinor >= payment.amountMinor;
  const nextStatus = isFull ? "refunded" : "partially_refunded";
  const plan = getSabiPlusPlans(options?.env)[
    payment.planCode === "monthly" ? "monthly" : "weekly"
  ];
  const nextExpiresAt = computeReducedExpiry({
    payment,
    nextRefundedMinor,
    durationDays: plan.durationDays,
    now,
  });

  await store.updatePayment(payment.txRef, {
    status: nextStatus,
    refundedMinor: nextRefundedMinor,
    refundedAt: now,
    expiresAt: nextExpiresAt,
    autoRenew: isFull ? false : payment.autoRenew,
    graceEndsAt: isFull ? null : payment.graceEndsAt,
  });

  await recordPaymentLog(
    {
      paymentId: payment.id,
      txRef: payment.txRef,
      flwTransactionId: payment.flwTransactionId,
      event: isFull ? "refund.full" : "refund.partial",
      source,
      status: nextStatus,
      amountMinor: refundMinor,
      currency: payment.currency,
      message: isFull
        ? "Full refund processed and Sabi Plus access removed."
        : "Partial refund processed and Sabi Plus duration reduced.",
    },
    logStore,
  );

  return {
    ok: true,
    status: nextStatus,
    txRef: payment.txRef,
    refundedMinor: nextRefundedMinor,
    remainingMinor: payment.amountMinor - nextRefundedMinor,
    expiresAt: nextExpiresAt,
  };
}

/**
 * Disables automatic renewal on the student's active subscription while keeping access until endsAt.
 */
export async function cancelSabiPlusSubscription(
  userId: string,
  options?: {
    now?: Date;
    refundUnused?: boolean;
    callProvider?: boolean;
    env?: Record<string, string | undefined>;
    store?: PaymentStore;
    logStore?: PaymentLogStore;
    fetchFn?: FetchLike;
  },
): Promise<
  | {
      ok: true;
      autoRenew: false;
      endsAt: Date;
      unusedCreditMinor: number;
      remainingDays: number;
      currency: string;
      refundedMinor?: number;
    }
  | { ok: false; error: string }
> {
  const store = options?.store ?? getDefaultPaymentStore();
  const logStore = options?.logStore ?? getDefaultPaymentLogStore();
  const now = options?.now ?? new Date();
  const latest = await store.findLatestPaidPaymentForUser(userId);
  if (!latest || !latest.expiresAt || latest.expiresAt <= now) {
    return { ok: false, error: "No active Sabi Plus subscription found to cancel." };
  }

  const plans = getSabiPlusPlans(options?.env);
  const cancelQuote = calculateCancelProration({ activePayment: latest, plans, now });
  const maxRefundable = Math.max(0, latest.amountMinor - latest.refundedMinor);
  const proratedRefundMinor = Math.min(cancelQuote.unusedCreditMinor, maxRefundable);

  if (options?.refundUnused && proratedRefundMinor > 0) {
    const refundRes = await processPaymentRefund(
      {
        txRef: latest.txRef,
        amountMinor: proratedRefundMinor,
        callProvider: Boolean(options.callProvider),
      },
      {
        userId,
        source: "verify_api",
        now,
        env: options.env,
        store,
        logStore,
        fetchFn: options.fetchFn,
      },
    );
    if (!refundRes.ok) return { ok: false, error: refundRes.error };
    await store.updatePayment(latest.txRef, {
      autoRenew: false,
      cancelledAt: latest.cancelledAt ?? now,
      expiresAt: now,
      graceEndsAt: null,
    });
    await recordPaymentLog(
      {
        paymentId: latest.id,
        txRef: latest.txRef,
        flwTransactionId: latest.flwTransactionId,
        event: "subscription.prorated_cancel",
        source: "verify_api",
        status: refundRes.status,
        amountMinor: proratedRefundMinor,
        currency: latest.currency,
        message: `Cancelled with prorated refund for ${cancelQuote.remainingDays} unused days.`,
      },
      logStore,
    );
    return {
      ok: true,
      autoRenew: false,
      endsAt: now,
      unusedCreditMinor: proratedRefundMinor,
      remainingDays: cancelQuote.remainingDays,
      currency: latest.currency,
      refundedMinor: proratedRefundMinor,
    };
  }

  await store.updatePayment(latest.txRef, {
    autoRenew: false,
    cancelledAt: latest.cancelledAt ?? now,
    graceEndsAt: null,
  });
  await recordPaymentLog(
    {
      paymentId: latest.id,
      txRef: latest.txRef,
      flwTransactionId: latest.flwTransactionId,
      event: "subscription.cancelled",
      source: "verify_api",
      status: latest.status,
      amountMinor: cancelQuote.unusedCreditMinor,
      currency: latest.currency,
      message: `Student cancelled auto-renewal (${cancelQuote.remainingDays} unused days remaining).`,
    },
    logStore,
  );
  return {
    ok: true,
    autoRenew: false,
    endsAt: latest.expiresAt,
    unusedCreditMinor: cancelQuote.unusedCreditMinor,
    remainingDays: cancelQuote.remainingDays,
    currency: latest.currency,
  };
}

/**
 * Starts the 3-day grace period when a subscription renewal charge fails.
 */
export async function handleRenewalFailureGrace(
  params: { txRef?: string; transactionId?: string },
  options?: {
    now?: Date;
    source?: PaymentLogSource;
    store?: PaymentStore;
    logStore?: PaymentLogStore;
  },
): Promise<{ handled: boolean; graceEndsAt: Date | null }> {
  const store = options?.store ?? getDefaultPaymentStore();
  const logStore = options?.logStore ?? getDefaultPaymentLogStore();
  const now = options?.now ?? new Date();
  const source: PaymentLogSource = options?.source ?? "webhook";

  let payment = params.txRef ? await store.findByTxRef(params.txRef) : null;
  if (!payment && params.transactionId) {
    payment = await store.findByTransactionId(params.transactionId);
  }
  if (
    !payment ||
    (payment.status !== "successful" && payment.status !== "partially_refunded") ||
    !payment.autoRenew
  ) {
    return { handled: false, graceEndsAt: null };
  }

  const baseAnchor = payment.expiresAt && payment.expiresAt <= now ? payment.expiresAt : now;
  const graceEndsAt = addDays(baseAnchor, F12_GRACE_PERIOD_DAYS);
  await store.updatePayment(payment.txRef, {
    expiresAt: baseAnchor,
    graceEndsAt,
  });
  await recordPaymentLog(
    {
      paymentId: payment.id,
      txRef: payment.txRef,
      flwTransactionId: payment.flwTransactionId,
      event: "subscription.grace_started",
      source,
      status: payment.status,
      message: `Started ${F12_GRACE_PERIOD_DAYS}-day payment grace period.`,
    },
    logStore,
  );
  return { handled: true, graceEndsAt };
}

export { toMinorUnits };
