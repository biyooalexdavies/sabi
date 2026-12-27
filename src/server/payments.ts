import { randomBytes } from "node:crypto";
import { z } from "zod";
import { toMajorUnits, toMinorUnits } from "@/server/currency";
import {
  getDefaultPaymentLogStore,
  recordPaymentLog,
  type PaymentLogSource,
  type PaymentLogStore,
} from "@/server/payment-logs";
import {
  applyZeroChargePlanSwitch,
  calculateSubscriptionProration,
  type ProrationAction,
} from "@/server/payment-proration";
import {
  getDefaultPaymentStore,
  getFlutterwaveConfig,
  getSabiPlusPlans,
  type FlutterwaveConfig,
  type PaymentRecord,
  type PaymentStore,
  type PlanCode,
  type SabiPlusPlan,
} from "@/server/payment-store";

export { getFlutterwaveConfig, getSabiPlusPlans, type FlutterwaveConfig, type SabiPlusPlan };

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type ReceiptMailerFn = (params: {
  toEmail: string;
  planName: string;
  amountMinor: number;
  currency: string;
  txRef: string;
  paidAt: Date;
}) => Promise<void>;

export type CheckoutInitResult =
  | {
      ok: true;
      txRef: string;
      paymentUrl: string;
      amountMinor: number;
      currency: string;
      planCode: PlanCode;
      idempotentReplay?: boolean;
      proratedSwitch?: boolean;
      creditMinor?: number;
      prorationAction?: ProrationAction;
    }
  | { ok: false; error: string; conflict?: boolean };

export type PaymentVerifyResult =
  | {
      ok: true;
      status: "successful";
      alreadyVerified: boolean;
      payment: PaymentRecord;
      plusActivated: boolean;
      plusExpiresAt: Date | null;
    }
  | {
      ok: false;
      status: "failed" | "cancelled" | "activating" | "not_found";
      error: string;
      payment?: PaymentRecord;
    };

export interface PaymentServiceOptions {
  userId?: string | null;
  idempotencyKey?: string | null;
  source?: PaymentLogSource;
  env?: Record<string, string | undefined>;
  store?: PaymentStore;
  logStore?: PaymentLogStore;
  fetchFn?: FetchLike;
  sendReceiptFn?: ReceiptMailerFn;
}

const FLW_BASE_URL = "https://api.flutterwave.com/v3";
const PENDING_CHECKOUT_REUSE_MS = 10 * 60 * 1000;
const checkoutBodySchema = z.object({
  planCode: z.enum(["weekly", "monthly"]),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)
    .optional(),
  name: z.string().trim().min(1).max(80).optional(),
  idempotencyKey: z
    .string()
    .trim()
    .min(8)
    .max(128)
    .regex(/^[a-zA-Z0-9._:-]+$/)
    .optional(),
});

async function resolveCustomerEmail(
  parsedEmail: string | undefined,
  userId: string | null,
  store: PaymentStore,
): Promise<string | null> {
  if (parsedEmail) return parsedEmail;
  if (!userId) return null;
  const accountEmail = await store.findUserEmailById(userId);
  return accountEmail ? accountEmail.toLowerCase() : null;
}

async function requestHostedLink(
  config: FlutterwaveConfig,
  body: Record<string, unknown>,
  fetchFn: FetchLike,
): Promise<string | null> {
  try {
    const res = await fetchFn(`${FLW_BASE_URL}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.secretKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { status?: string; data?: { link?: string } };
    return payload.status === "success" && payload.data?.link ? payload.data.link : null;
  } catch {
    return null;
  }
}

function buildReplayResult(existing: PaymentRecord): CheckoutInitResult | null {
  if (existing.status !== "pending" || !existing.checkoutUrl) return null;
  return {
    ok: true,
    txRef: existing.txRef,
    paymentUrl: existing.checkoutUrl,
    amountMinor: existing.amountMinor,
    currency: existing.currency,
    planCode: existing.planCode === "monthly" ? "monthly" : "weekly",
    idempotentReplay: true,
  };
}

async function tryReuseCheckout(params: {
  idempotencyKey: string | null;
  email: string;
  plan: SabiPlusPlan;
  store: PaymentStore;
  logStore: PaymentLogStore;
}): Promise<CheckoutInitResult | null> {
  if (params.idempotencyKey) {
    const byKey = await params.store.findByIdempotencyKey(params.idempotencyKey);
    if (byKey) {
      const sameIntent =
        byKey.planCode === params.plan.code &&
        byKey.customerEmail.toLowerCase() === params.email &&
        byKey.amountMinor === params.plan.amountMinor;
      if (!sameIntent) {
        return {
          ok: false,
          conflict: true,
          error: "This payment attempt key was already used for a different plan or email.",
        };
      }
      const replay = buildReplayResult(byKey);
      if (replay) {
        await recordPaymentLog(
          {
            paymentId: byKey.id,
            txRef: byKey.txRef,
            event: "checkout.idempotent",
            source: "checkout_api",
            status: byKey.status,
            amountMinor: byKey.amountMinor,
            currency: byKey.currency,
            message: "Reused existing pending checkout via idempotency key.",
          },
          params.logStore,
        );
        return replay;
      }
    }
  }

  const recent = await params.store.findRecentPendingCheckout({
    customerEmail: params.email,
    planCode: params.plan.code,
    amountMinor: params.plan.amountMinor,
    currency: params.plan.currency,
    since: new Date(Date.now() - PENDING_CHECKOUT_REUSE_MS),
  });
  const recentReplay = recent ? buildReplayResult(recent) : null;
  if (recent && recentReplay) {
    await recordPaymentLog(
      {
        paymentId: recent.id,
        txRef: recent.txRef,
        event: "checkout.idempotent",
        source: "checkout_api",
        status: recent.status,
        amountMinor: recent.amountMinor,
        currency: recent.currency,
        message: "Reused active pending checkout within idempotency window.",
      },
      params.logStore,
    );
    return recentReplay;
  }
  return null;
}

async function createCheckoutRecordAndLink(params: {
  userId: string | null;
  idempotencyKey: string | null;
  email: string;
  name?: string;
  plan: SabiPlusPlan;
  config: FlutterwaveConfig;
  store: PaymentStore;
  logStore: PaymentLogStore;
  fetchFn: FetchLike;
}): Promise<CheckoutInitResult> {
  const reused = await tryReuseCheckout({
    idempotencyKey: params.idempotencyKey,
    email: params.email,
    plan: params.plan,
    store: params.store,
    logStore: params.logStore,
  });
  if (reused) return reused;

  const txRef = `SABI-${params.plan.code.toUpperCase()}-${randomBytes(8).toString("hex")}`;
  let created: PaymentRecord;
  try {
    created = await params.store.createPayment({
      userId: params.userId,
      customerEmail: params.email,
      customerName: params.name ?? null,
      txRef,
      idempotencyKey: params.idempotencyKey,
      planCode: params.plan.code,
      amountMinor: params.plan.amountMinor,
      currency: params.plan.currency,
    });
  } catch (err) {
    if ((err as { code?: string } | null)?.code === "P2002" && params.idempotencyKey) {
      const winner = await params.store.findByIdempotencyKey(params.idempotencyKey);
      const replay = winner ? buildReplayResult(winner) : null;
      if (replay) return replay;
      return {
        ok: false,
        conflict: true,
        error: "A payment checkout is already in progress. Please wait a moment and try again.",
      };
    }
    throw err;
  }

  const gatewayAmount = toMajorUnits(params.plan.amountMinor, params.plan.currency);
  const link = await requestHostedLink(
    params.config,
    {
      tx_ref: txRef,
      amount: gatewayAmount,
      currency: params.plan.currency,
      redirect_url: `${params.config.appUrl}/pay`,
      payment_options: "card,banktransfer,ussd",
      customer: { email: params.email, name: params.name ?? "Sabi Student" },
      customizations: {
        title: params.plan.name,
        description: `${params.plan.billingLabel} - Sabi Plus`,
      },
      meta: { planCode: params.plan.code, mode: params.userId ? "account" : "guest" },
    },
    params.fetchFn,
  );
  if (!link) {
    await params.store.updatePayment(txRef, { status: "failed", providerRawStatus: "init_failed" });
    await recordPaymentLog(
      {
        paymentId: created.id,
        txRef,
        event: "checkout.link_failed",
        source: "checkout_api",
        status: "failed",
        amountMinor: params.plan.amountMinor,
        currency: params.plan.currency,
        providerCode: "init_failed",
        message: "Flutterwave checkout initialization did not return a link.",
      },
      params.logStore,
    );
    return {
      ok: false,
      error: "Could not start payment checkout right now. You have not been charged.",
    };
  }
  await params.store.updatePayment(txRef, { checkoutUrl: link });
  await recordPaymentLog(
    {
      paymentId: created.id,
      txRef,
      event: "checkout.initiated",
      source: "checkout_api",
      status: "pending",
      amountMinor: params.plan.amountMinor,
      currency: params.plan.currency,
      message: `Checkout initiated for ${params.plan.code} plan.`,
    },
    params.logStore,
  );
  return {
    ok: true,
    txRef,
    paymentUrl: link,
    amountMinor: params.plan.amountMinor,
    currency: params.plan.currency,
    planCode: params.plan.code,
  };
}

/**
 * Initializes Flutterwave Hosted Checkout for logged-in or guest users without collecting card data.
 */
export async function startFlutterwaveCheckout(
  rawInput: unknown,
  options?: PaymentServiceOptions,
): Promise<CheckoutInitResult> {
  const parsed = checkoutBodySchema.safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "Please select a valid plan and enter a valid email address." };
  const store = options?.store ?? getDefaultPaymentStore();
  const userId = options?.userId ?? null;
  const email = await resolveCustomerEmail(parsed.data.email, userId, store);
  if (!email)
    return { ok: false, error: "Please enter a valid email address for your payment receipt." };
  const config = getFlutterwaveConfig(options?.env);
  if (!config.secretKey)
    return { ok: false, error: "Payments are temporarily unavailable. Please try again shortly." };
  const plans = getSabiPlusPlans(options?.env);
  const plan = plans[parsed.data.planCode];
  const logStore = options?.logStore ?? getDefaultPaymentLogStore();
  const activePayment = userId ? await store.findLatestPaidPaymentForUser(userId) : null;
  const quote = calculateSubscriptionProration({
    activePayment,
    targetPlanCode: plan.code,
    plans,
  });
  if (userId && activePayment && quote.chargeMinor === 0) {
    await applyZeroChargePlanSwitch({
      userId,
      activePayment,
      quote,
      source: "checkout_api",
      store,
      logStore,
    });
    return {
      ok: true,
      txRef: activePayment.txRef,
      paymentUrl: `${config.appUrl}/pay?tx_ref=${encodeURIComponent(activePayment.txRef)}&prorated=1`,
      amountMinor: 0,
      currency: quote.currency,
      planCode: plan.code,
      proratedSwitch: true,
      creditMinor: quote.creditMinor,
      prorationAction: quote.action,
    };
  }
  const effectivePlan = { ...plan, amountMinor: quote.chargeMinor };
  const rawKey = options?.idempotencyKey?.trim() || parsed.data.idempotencyKey || null;
  const result = await createCheckoutRecordAndLink({
    userId,
    idempotencyKey: rawKey,
    email,
    name: parsed.data.name,
    plan: effectivePlan,
    config,
    store,
    logStore,
    fetchFn: options?.fetchFn ?? fetch,
  });
  return result.ok
    ? { ...result, creditMinor: quote.creditMinor, prorationAction: quote.action }
    : result;
}

interface FlwVerifyData {
  id?: number | string;
  tx_ref?: string;
  amount?: number;
  currency?: string;
  status?: string;
  payment_type?: string;
}

async function fetchProviderVerification(
  config: FlutterwaveConfig,
  txRef: string,
  transactionId: string | undefined,
  fetchFn: FetchLike,
): Promise<FlwVerifyData | null> {
  const endpoint = transactionId
    ? `${FLW_BASE_URL}/transactions/${encodeURIComponent(transactionId)}/verify`
    : `${FLW_BASE_URL}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`;
  try {
    const res = await fetchFn(endpoint, {
      headers: { Authorization: `Bearer ${config.secretKey}` },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { status?: string; data?: FlwVerifyData };
    return body.status === "success" && body.data ? body.data : null;
  } catch {
    return null;
  }
}

async function markFailed(params: {
  store: PaymentStore;
  logStore: PaymentLogStore;
  source: PaymentLogSource;
  payment: PaymentRecord;
  event: "verify.failed" | "verify.mismatch";
  rawStatus: string;
  error: string;
}): Promise<PaymentVerifyResult> {
  const updated = await params.store.updatePayment(params.payment.txRef, {
    status: "failed",
    providerRawStatus: params.rawStatus,
  });
  await recordPaymentLog(
    {
      paymentId: params.payment.id,
      txRef: params.payment.txRef,
      flwTransactionId: params.payment.flwTransactionId,
      event: params.event,
      source: params.source,
      status: "failed",
      amountMinor: params.payment.amountMinor,
      currency: params.payment.currency,
      providerCode: params.rawStatus,
      message: params.error,
    },
    params.logStore,
  );
  return { ok: false, status: "failed", error: params.error, payment: updated ?? params.payment };
}

async function applyVerifiedPayment(params: {
  payment: PaymentRecord;
  verified: FlwVerifyData;
  store: PaymentStore;
  logStore: PaymentLogStore;
  source: PaymentLogSource;
  plans: Record<PlanCode, SabiPlusPlan>;
  sendReceiptFn?: ReceiptMailerFn;
}): Promise<PaymentVerifyResult> {
  const { payment, verified, store, logStore, source, plans, sendReceiptFn } = params;
  const paidAt = new Date();
  const plan = plans[payment.planCode === "monthly" ? "monthly" : "weekly"];
  const flwTransactionId =
    verified.id !== undefined ? String(verified.id) : payment.flwTransactionId;
  const claimed = await store.claimPendingPaymentAsSuccessful(payment.txRef, {
    flwTransactionId,
    paymentType: verified.payment_type ?? payment.paymentType,
    paidAt,
  });
  if (!claimed) {
    const latest = (await store.findByTxRef(payment.txRef)) ?? payment;
    await recordPaymentLog(
      {
        paymentId: latest.id,
        txRef: latest.txRef,
        flwTransactionId: latest.flwTransactionId,
        event: "verify.idempotent",
        source,
        status: "successful",
        amountMinor: latest.amountMinor,
        currency: latest.currency,
        message: "Concurrent verification skipped because payment was already claimed.",
      },
      logStore,
    );
    return {
      ok: true,
      status: "successful",
      alreadyVerified: true,
      payment: latest,
      plusActivated: Boolean(latest.userId || latest.expiresAt),
      plusExpiresAt: latest.expiresAt,
    };
  }
  const updated = (await store.findByTxRef(payment.txRef)) ?? payment;
  await recordPaymentLog(
    {
      paymentId: payment.id,
      txRef: payment.txRef,
      flwTransactionId,
      event: "verify.succeeded",
      source,
      status: "successful",
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      providerCode: verified.payment_type ?? "successful",
      message: "Flutterwave transaction verified.",
    },
    logStore,
  );
  const isProratedSwitch = payment.amountMinor < plan.amountMinor;
  const activation = await store.activateUserPlus({
    txRef: payment.txRef,
    userId: payment.userId,
    customerEmail: payment.customerEmail,
    durationDays: plan.durationDays,
    paidAt,
    resetCycleFromPaidAt: isProratedSwitch,
  });
  if (activation.activated && isProratedSwitch) {
    await recordPaymentLog(
      {
        paymentId: payment.id,
        txRef: payment.txRef,
        flwTransactionId,
        event: payment.planCode === "monthly" ? "subscription.upgraded" : "subscription.downgraded",
        source,
        status: "successful",
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        message: `Prorated switch to ${payment.planCode} activated for ${plan.durationDays} days.`,
      },
      logStore,
    );
  }
  if (activation.activated) {
    await recordPaymentLog(
      {
        paymentId: payment.id,
        txRef: payment.txRef,
        flwTransactionId,
        event: "plus.activated",
        source,
        status: "successful",
        message: `Sabi Plus access activated for ${plan.durationDays} days.`,
      },
      logStore,
    );
  }
  if (sendReceiptFn) {
    try {
      await sendReceiptFn({
        toEmail: payment.customerEmail,
        planName: plan.name,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        txRef: payment.txRef,
        paidAt,
      });
      await recordPaymentLog(
        {
          paymentId: payment.id,
          txRef: payment.txRef,
          flwTransactionId,
          event: "receipt.sent",
          source,
          status: "successful",
          message: "Payment receipt email dispatched.",
        },
        logStore,
      );
    } catch {
      await recordPaymentLog(
        {
          paymentId: payment.id,
          txRef: payment.txRef,
          flwTransactionId,
          event: "receipt.failed",
          source,
          status: "successful",
          providerCode: "smtp_failed",
          message: "Payment verified but receipt email failed.",
        },
        logStore,
      );
    }
  }
  return {
    ok: true,
    status: "successful",
    alreadyVerified: false,
    payment: updated ?? payment,
    plusActivated: activation.activated,
    plusExpiresAt: activation.plusExpiresAt,
  };
}

async function verifyAgainstProvider(
  payment: PaymentRecord,
  transactionId: string | undefined,
  store: PaymentStore,
  logStore: PaymentLogStore,
  source: PaymentLogSource,
  options?: PaymentServiceOptions,
): Promise<PaymentVerifyResult> {
  const config = getFlutterwaveConfig(options?.env);
  const verified = config.secretKey
    ? await fetchProviderVerification(
        config,
        payment.txRef,
        transactionId,
        options?.fetchFn ?? fetch,
      )
    : null;
  if (!verified) {
    await recordPaymentLog(
      {
        paymentId: payment.id,
        txRef: payment.txRef,
        flwTransactionId: transactionId ?? payment.flwTransactionId,
        event: "verify.activating",
        source,
        status: "activating",
        providerCode: "provider_unreachable",
        message: "Flutterwave verification did not return a confirmed status yet.",
      },
      logStore,
    );
    return {
      ok: false,
      status: "activating",
      error: "Payment received, activating shortly. Contact support if not active within 24 hours.",
      payment,
    };
  }
  if (verified.status !== "successful") {
    return markFailed({
      store,
      logStore,
      source,
      payment,
      event: "verify.failed",
      rawStatus: verified.status ?? "unknown",
      error: "Payment was not completed. Your account remains on the free plan.",
    });
  }
  const verifiedCurrency = String(verified.currency ?? "").toUpperCase();
  const verifiedMajor = Number(verified.amount);
  const verifiedMinor = Number.isFinite(verifiedMajor)
    ? toMinorUnits(verifiedMajor, verifiedCurrency || payment.currency)
    : Number.NaN;
  const validMatch =
    Number.isFinite(verifiedMinor) &&
    verifiedMinor >= payment.amountMinor &&
    verified.tx_ref === payment.txRef &&
    verifiedCurrency === payment.currency.toUpperCase();
  if (!validMatch) {
    return markFailed({
      store,
      logStore,
      source,
      payment,
      event: "verify.mismatch",
      rawStatus: "amount_or_currency_mismatch",
      error: "Payment verification mismatch. Please contact support before retrying.",
    });
  }
  return applyVerifiedPayment({
    payment,
    verified,
    store,
    logStore,
    source,
    plans: getSabiPlusPlans(options?.env),
    sendReceiptFn: options?.sendReceiptFn,
  });
}

/**
 * Verifies a Flutterwave transaction server-side, updates DB status, and activates Sabi Plus.
 */
export async function verifyFlutterwavePayment(
  params: { txRef?: string; transactionId?: string; callbackStatus?: string },
  options?: PaymentServiceOptions,
): Promise<PaymentVerifyResult> {
  const store = options?.store ?? getDefaultPaymentStore();
  const logStore = options?.logStore ?? getDefaultPaymentLogStore();
  const source: PaymentLogSource = options?.source ?? "verify_api";
  const cleanTxRef = params.txRef?.split(",")[0]?.trim() || undefined;
  const cleanTransactionId = params.transactionId?.split(",")[0]?.trim() || undefined;
  let payment = cleanTxRef ? await store.findByTxRef(cleanTxRef) : null;
  if (!payment && cleanTransactionId) {
    payment = await store.findByTransactionId(cleanTransactionId);
  }
  if (!payment) {
    await recordPaymentLog(
      {
        txRef: cleanTxRef,
        flwTransactionId: cleanTransactionId,
        event: "verify.not_found",
        source,
        status: "not_found",
        message: "No payment record matched callback reference or transaction ID.",
      },
      logStore,
    );
    return { ok: false, status: "not_found", error: "Payment reference not found." };
  }
  if (payment.status === "successful") {
    await recordPaymentLog(
      {
        paymentId: payment.id,
        txRef: payment.txRef,
        flwTransactionId: payment.flwTransactionId,
        event: "verify.idempotent",
        source,
        status: "successful",
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        message: "Repeated verification returned already-confirmed payment.",
      },
      logStore,
    );
    return {
      ok: true,
      status: "successful",
      alreadyVerified: true,
      payment,
      plusActivated: Boolean(payment.userId),
      plusExpiresAt: payment.expiresAt,
    };
  }
  if (params.callbackStatus === "cancelled" && !cleanTransactionId) {
    const updated = await store.updatePayment(payment.txRef, {
      status: "cancelled",
      providerRawStatus: "cancelled",
    });
    await recordPaymentLog(
      {
        paymentId: payment.id,
        txRef: payment.txRef,
        event: "checkout.cancelled",
        source,
        status: "cancelled",
        providerCode: "cancelled",
        message: "Student cancelled checkout on Flutterwave.",
      },
      logStore,
    );
    return {
      ok: false,
      status: "cancelled",
      error: "Payment was cancelled. Your account remains on the free plan.",
      payment: updated ?? payment,
    };
  }
  return verifyAgainstProvider(payment, cleanTransactionId, store, logStore, source, options);
}
