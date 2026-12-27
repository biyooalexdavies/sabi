import {
  recordPaymentLog,
  type PaymentLogSource,
  type PaymentLogStore,
} from "@/server/payment-logs";
import {
  getDefaultPaymentStore,
  getSabiPlusPlans,
  type PaymentRecord,
  type PaymentStore,
  type PlanCode,
  type SabiPlusPlan,
} from "@/server/payment-store";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ProrationAction = "subscribe" | "upgrade" | "downgrade" | "same_plan";

export interface ProrationQuote {
  action: ProrationAction;
  currentPlanCode: PlanCode | null;
  targetPlanCode: PlanCode;
  targetAmountMinor: number;
  creditMinor: number;
  chargeMinor: number;
  remainingDays: number;
  grantedDays: number;
  currency: string;
}

export interface CancelProrationQuote {
  planCode: PlanCode;
  unusedCreditMinor: number;
  remainingDays: number;
  endsAt: Date;
  currency: string;
}

function toPlanCode(raw: string): PlanCode {
  return raw === "monthly" ? "monthly" : "weekly";
}

function computeUnusedCredit(params: {
  active: PaymentRecord;
  currentPlan: SabiPlusPlan;
  now: Date;
}): { creditMinor: number; remainingDays: number } {
  if (!params.active.expiresAt || params.active.expiresAt <= params.now) {
    return { creditMinor: 0, remainingDays: 0 };
  }
  const remainingMs = params.active.expiresAt.getTime() - params.now.getTime();
  const totalMs = Math.max(DAY_MS, params.currentPlan.durationDays * DAY_MS);
  const ratio = Math.min(1, remainingMs / totalMs);
  const netPaidMinor = Math.max(0, params.active.amountMinor - params.active.refundedMinor);
  const creditMinor = Math.round(netPaidMinor * ratio);
  const remainingDays = Math.max(1, Math.ceil(remainingMs / DAY_MS));
  return { creditMinor, remainingDays };
}

/**
 * Calculates prorated credit, net charge, and granted days for subscribe, upgrade, or downgrade.
 */
export function calculateSubscriptionProration(params: {
  activePayment: PaymentRecord | null;
  targetPlanCode: PlanCode;
  plans: Record<PlanCode, SabiPlusPlan>;
  now?: Date;
}): ProrationQuote {
  const now = params.now ?? new Date();
  const target = params.plans[params.targetPlanCode];
  const active = params.activePayment;
  if (!active || !active.expiresAt || active.expiresAt <= now) {
    return {
      action: "subscribe",
      currentPlanCode: null,
      targetPlanCode: target.code,
      targetAmountMinor: target.amountMinor,
      creditMinor: 0,
      chargeMinor: target.amountMinor,
      remainingDays: 0,
      grantedDays: target.durationDays,
      currency: target.currency,
    };
  }

  const currentCode = toPlanCode(active.planCode);
  const currentPlan = params.plans[currentCode];
  if (currentCode === target.code) {
    const { remainingDays } = computeUnusedCredit({ active, currentPlan, now });
    return {
      action: "same_plan",
      currentPlanCode: currentCode,
      targetPlanCode: target.code,
      targetAmountMinor: target.amountMinor,
      creditMinor: 0,
      chargeMinor: target.amountMinor,
      remainingDays,
      grantedDays: target.durationDays,
      currency: target.currency,
    };
  }

  const { creditMinor, remainingDays } = computeUnusedCredit({ active, currentPlan, now });
  const action: ProrationAction =
    target.amountMinor > currentPlan.amountMinor ? "upgrade" : "downgrade";
  const chargeMinor = Math.max(0, target.amountMinor - creditMinor);
  const dailyRateMinor = target.amountMinor / target.durationDays;
  const grantedDays =
    chargeMinor === 0 && dailyRateMinor > 0
      ? Math.max(target.durationDays, Math.round(creditMinor / dailyRateMinor))
      : target.durationDays;

  return {
    action,
    currentPlanCode: currentCode,
    targetPlanCode: target.code,
    targetAmountMinor: target.amountMinor,
    creditMinor,
    chargeMinor,
    remainingDays,
    grantedDays,
    currency: target.currency,
  };
}

/**
 * Calculates the unused prorated value when a student cancels an active subscription.
 */
export function calculateCancelProration(params: {
  activePayment: PaymentRecord;
  plans: Record<PlanCode, SabiPlusPlan>;
  now?: Date;
}): CancelProrationQuote {
  const now = params.now ?? new Date();
  const planCode = toPlanCode(params.activePayment.planCode);
  const plan = params.plans[planCode];
  const { creditMinor, remainingDays } = computeUnusedCredit({
    active: params.activePayment,
    currentPlan: plan,
    now,
  });
  return {
    planCode,
    unusedCreditMinor: creditMinor,
    remainingDays,
    endsAt: params.activePayment.expiresAt ?? now,
    currency: params.activePayment.currency,
  };
}

/**
 * Applies a zero-charge prorated plan switch (e.g. downgrade covered by unused credit).
 */
export async function applyZeroChargePlanSwitch(params: {
  userId: string;
  activePayment: PaymentRecord;
  quote: ProrationQuote;
  now?: Date;
  source?: PaymentLogSource;
  store?: PaymentStore;
  logStore?: PaymentLogStore;
}): Promise<{ ok: true; expiresAt: Date; quote: ProrationQuote }> {
  const now = params.now ?? new Date();
  const store = params.store ?? getDefaultPaymentStore();
  const logStore = params.logStore;
  const nextExpiresAt = new Date(now.getTime() + params.quote.grantedDays * DAY_MS);

  await store.updatePayment(params.activePayment.txRef, {
    planCode: params.quote.targetPlanCode,
    expiresAt: nextExpiresAt,
    autoRenew: true,
    cancelledAt: null,
    graceEndsAt: null,
  });
  await store.activateUserPlus({
    txRef: params.activePayment.txRef,
    userId: params.userId,
    customerEmail: params.activePayment.customerEmail,
    durationDays: params.quote.grantedDays,
    paidAt: now,
    resetCycleFromPaidAt: true,
  });

  await recordPaymentLog(
    {
      paymentId: params.activePayment.id,
      txRef: params.activePayment.txRef,
      flwTransactionId: params.activePayment.flwTransactionId,
      event:
        params.quote.action === "upgrade" ? "subscription.upgraded" : "subscription.downgraded",
      source: params.source ?? "verify_api",
      status: params.activePayment.status,
      amountMinor: 0,
      currency: params.quote.currency,
      message: `Prorated ${params.quote.action} from ${params.quote.currentPlanCode} to ${params.quote.targetPlanCode} with ${params.quote.grantedDays} days.`,
    },
    logStore,
  );

  return { ok: true, expiresAt: nextExpiresAt, quote: params.quote };
}

/**
 * Returns proration quotes for all Sabi Plus plans for an optional authenticated user.
 */
export async function getProrationQuotesForUser(
  userId: string | null,
  options?: {
    now?: Date;
    env?: Record<string, string | undefined>;
    store?: PaymentStore;
    plans?: Record<PlanCode, SabiPlusPlan>;
  },
): Promise<Record<PlanCode, ProrationQuote>> {
  const now = options?.now ?? new Date();
  const store = options?.store ?? getDefaultPaymentStore();
  const plans = options?.plans ?? getSabiPlusPlans(options?.env);
  const activePayment =
    userId && typeof store.findLatestPaidPaymentForUser === "function"
      ? await store.findLatestPaidPaymentForUser(userId)
      : null;
  return {
    weekly: calculateSubscriptionProration({
      activePayment,
      targetPlanCode: "weekly",
      plans,
      now,
    }),
    monthly: calculateSubscriptionProration({
      activePayment,
      targetPlanCode: "monthly",
      plans,
      now,
    }),
  };
}
