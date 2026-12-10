import { randomBytes } from "node:crypto";
import { z } from "zod";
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
  amountNgn: number;
  txRef: string;
  paidAt: Date;
}) => Promise<void>;

export type CheckoutInitResult =
  | {
      ok: true;
      txRef: string;
      paymentUrl: string;
      amountNgn: number;
      currency: "NGN";
      planCode: PlanCode;
    }
  | { ok: false; error: string };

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
  env?: Record<string, string | undefined>;
  store?: PaymentStore;
  fetchFn?: FetchLike;
  sendReceiptFn?: ReceiptMailerFn;
}

const FLW_BASE_URL = "https://api.flutterwave.com/v3";
const checkoutBodySchema = z.object({
  planCode: z.enum(["weekly", "monthly"]),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)
    .optional(),
  name: z.string().trim().min(1).max(80).optional(),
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

async function createCheckoutRecordAndLink(params: {
  userId: string | null;
  email: string;
  name?: string;
  plan: SabiPlusPlan;
  config: FlutterwaveConfig;
  store: PaymentStore;
  fetchFn: FetchLike;
}): Promise<CheckoutInitResult> {
  const txRef = `SABI-${params.plan.code.toUpperCase()}-${randomBytes(8).toString("hex")}`;
  await params.store.createPayment({
    userId: params.userId,
    customerEmail: params.email,
    customerName: params.name ?? null,
    txRef,
    planCode: params.plan.code,
    amountNgn: params.plan.amountNgn,
    currency: "NGN",
  });
  const link = await requestHostedLink(
    params.config,
    {
      tx_ref: txRef,
      amount: params.plan.amountNgn,
      currency: "NGN",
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
    return {
      ok: false,
      error: "Could not start payment checkout right now. You have not been charged.",
    };
  }
  return {
    ok: true,
    txRef,
    paymentUrl: link,
    amountNgn: params.plan.amountNgn,
    currency: "NGN",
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
  const plan = getSabiPlusPlans(options?.env)[parsed.data.planCode];
  return createCheckoutRecordAndLink({
    userId,
    email,
    name: parsed.data.name,
    plan,
    config,
    store,
    fetchFn: options?.fetchFn ?? fetch,
  });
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

async function markFailed(
  store: PaymentStore,
  payment: PaymentRecord,
  rawStatus: string,
  error: string,
): Promise<PaymentVerifyResult> {
  const updated = await store.updatePayment(payment.txRef, {
    status: "failed",
    providerRawStatus: rawStatus,
  });
  return { ok: false, status: "failed", error, payment: updated ?? payment };
}

async function applyVerifiedPayment(
  payment: PaymentRecord,
  verified: FlwVerifyData,
  store: PaymentStore,
  plans: Record<PlanCode, SabiPlusPlan>,
  sendReceiptFn?: ReceiptMailerFn,
): Promise<PaymentVerifyResult> {
  const paidAt = new Date();
  const plan = plans[payment.planCode === "monthly" ? "monthly" : "weekly"];
  const updated = await store.updatePayment(payment.txRef, {
    status: "successful",
    flwTransactionId: verified.id !== undefined ? String(verified.id) : payment.flwTransactionId,
    paymentType: verified.payment_type ?? payment.paymentType,
    providerRawStatus: "successful",
    paidAt,
  });
  const activation = await store.activateUserPlus({
    txRef: payment.txRef,
    userId: payment.userId,
    customerEmail: payment.customerEmail,
    durationDays: plan.durationDays,
    paidAt,
  });
  if (sendReceiptFn) {
    void sendReceiptFn({
      toEmail: payment.customerEmail,
      planName: plan.name,
      amountNgn: payment.amountNgn,
      txRef: payment.txRef,
      paidAt,
    }).catch(() => undefined);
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
    return {
      ok: false,
      status: "activating",
      error: "Payment received, activating shortly. Contact support if not active within 24 hours.",
      payment,
    };
  }
  if (verified.status !== "successful") {
    return markFailed(
      store,
      payment,
      verified.status ?? "unknown",
      "Payment was not completed. Your account remains on the free plan.",
    );
  }
  const validMatch =
    Number(verified.amount) >= payment.amountNgn &&
    verified.tx_ref === payment.txRef &&
    String(verified.currency ?? "").toUpperCase() === "NGN";
  if (!validMatch) {
    return markFailed(
      store,
      payment,
      "amount_or_currency_mismatch",
      "Payment verification mismatch. Please contact support before retrying.",
    );
  }
  return applyVerifiedPayment(
    payment,
    verified,
    store,
    getSabiPlusPlans(options?.env),
    options?.sendReceiptFn,
  );
}

/**
 * Verifies a Flutterwave transaction server-side, updates DB status, and activates Sabi Plus.
 */
export async function verifyFlutterwavePayment(
  params: { txRef?: string; transactionId?: string; callbackStatus?: string },
  options?: PaymentServiceOptions,
): Promise<PaymentVerifyResult> {
  const store = options?.store ?? getDefaultPaymentStore();
  const cleanTxRef = params.txRef?.split(",")[0]?.trim() || undefined;
  const cleanTransactionId = params.transactionId?.split(",")[0]?.trim() || undefined;
  let payment = cleanTxRef ? await store.findByTxRef(cleanTxRef) : null;
  if (!payment && cleanTransactionId) {
    payment = await store.findByTransactionId(cleanTransactionId);
  }
  if (!payment) return { ok: false, status: "not_found", error: "Payment reference not found." };
  if (payment.status === "successful") {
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
    return {
      ok: false,
      status: "cancelled",
      error: "Payment was cancelled. Your account remains on the free plan.",
      payment: updated ?? payment,
    };
  }
  return verifyAgainstProvider(payment, cleanTransactionId, store, options);
}
