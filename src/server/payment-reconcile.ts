import { toMinorUnits } from "@/server/currency";
import {
  getDefaultPaymentLogStore,
  recordPaymentLog,
  type PaymentLogStore,
} from "@/server/payment-logs";
import {
  getDefaultPaymentStore,
  getFlutterwaveConfig,
  getSabiPlusPlans,
  type PaymentRecord,
  type PaymentStatus,
  type PaymentStore,
  type PlanCode,
  type SabiPlusPlan,
} from "@/server/payment-store";
import type { FetchLike } from "@/server/payments";

const FLW_BASE_URL = "https://api.flutterwave.com/v3";
const RECONCILE_WINDOW_HOURS = 48;
const MAX_FLW_PAGES = 50;
const REFUNDED_STATUSES = new Set(["refunded", "partially_refunded"]);

export interface FlwTransactionItem {
  id?: number | string;
  tx_ref?: string;
  amount?: number;
  currency?: string;
  status?: string;
  payment_type?: string;
  created_at?: string;
  customer?: { email?: string; name?: string };
  meta?: { planCode?: string; userId?: string };
}

export interface ReconcileFixItem {
  kind: "missing_created" | "status_fixed";
  txRef: string;
  flwTransactionId: string | null;
  previousStatus: string | null;
  nextStatus: PaymentStatus;
}

export type ReconcileResult =
  | {
      ok: true;
      windowStart: string;
      windowEnd: string;
      scanned: number;
      missingCreated: number;
      statusFixed: number;
      unchanged: number;
      fixes: ReconcileFixItem[];
    }
  | { ok: false; error: string };

export interface ReconcileOptions {
  now?: Date;
  env?: Record<string, string | undefined>;
  store?: PaymentStore;
  logStore?: PaymentLogStore;
  fetchFn?: FetchLike;
}

function formatFlwDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function normalizeFlwStatus(raw: string | undefined): PaymentStatus {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "successful") return "successful";
  if (value === "cancelled" || value === "abandoned") return "cancelled";
  if (value === "failed") return "failed";
  return "pending";
}

function resolvePlanCode(
  tx: FlwTransactionItem,
  amountMinor: number,
  plans: Record<PlanCode, SabiPlusPlan>,
): PlanCode {
  if (tx.meta?.planCode === "monthly") return "monthly";
  if (tx.meta?.planCode === "weekly") return "weekly";
  const txRef = (tx.tx_ref ?? "").toUpperCase();
  if (txRef.startsWith("SABI-MONTHLY-")) return "monthly";
  if (txRef.startsWith("SABI-WEEKLY-")) return "weekly";
  return amountMinor >= plans.monthly.amountMinor ? "monthly" : "weekly";
}

async function fetchTransactionsPage(params: {
  secretKey: string;
  from: string;
  to: string;
  page: number;
  fetchFn: FetchLike;
}): Promise<{ ok: true; data: FlwTransactionItem[]; totalPages: number } | { ok: false }> {
  const query = new URLSearchParams({
    from: params.from,
    to: params.to,
    page: String(params.page),
  });
  try {
    const res = await params.fetchFn(`${FLW_BASE_URL}/transactions?${query.toString()}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${params.secretKey}` },
    });
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as {
      status?: string;
      data?: FlwTransactionItem[];
      meta?: { page_info?: { total_pages?: number } };
    };
    if (body.status !== "success" || !Array.isArray(body.data)) return { ok: false };
    const totalPages = Math.min(body.meta?.page_info?.total_pages ?? 1, MAX_FLW_PAGES);
    return { ok: true, data: body.data, totalPages: Math.max(1, totalPages) };
  } catch {
    return { ok: false };
  }
}

async function fetchWindowTransactions(params: {
  secretKey: string;
  windowStart: Date;
  windowEnd: Date;
  fetchFn: FetchLike;
}): Promise<FlwTransactionItem[] | null> {
  const from = formatFlwDate(params.windowStart);
  const to = formatFlwDate(params.windowEnd);
  const collected: FlwTransactionItem[] = [];
  let page = 1;
  let totalPages = 1;
  while (page <= totalPages) {
    const result = await fetchTransactionsPage({
      secretKey: params.secretKey,
      from,
      to,
      page,
      fetchFn: params.fetchFn,
    });
    if (!result.ok) return null;
    collected.push(...result.data);
    totalPages = result.totalPages;
    page += 1;
  }
  return collected.filter((item) => {
    if (!item.created_at) return true;
    const createdMs = Date.parse(item.created_at);
    return !Number.isFinite(createdMs) || createdMs >= params.windowStart.getTime();
  });
}

async function createMissingPayment(params: {
  tx: FlwTransactionItem;
  txRef: string;
  flwId: string | null;
  mappedStatus: PaymentStatus;
  plans: Record<PlanCode, SabiPlusPlan>;
  store: PaymentStore;
  logStore: PaymentLogStore;
  now: Date;
}): Promise<ReconcileFixItem> {
  const currency = String(params.tx.currency ?? "NGN").toUpperCase();
  const amountMajor = Number(params.tx.amount ?? 0);
  const amountMinor =
    Number.isFinite(amountMajor) && amountMajor > 0 ? toMinorUnits(amountMajor, currency) : 0;
  const planCode = resolvePlanCode(params.tx, amountMinor, params.plans);
  const email = params.tx.customer?.email?.trim().toLowerCase() || "reconciled@sabi.local";
  const created = await params.store.createPayment({
    userId: params.tx.meta?.userId?.trim() || null,
    customerEmail: email,
    customerName: params.tx.customer?.name?.trim() || null,
    txRef: params.txRef,
    planCode,
    amountMinor,
    currency,
  });
  const paidAt = params.mappedStatus === "successful" ? params.now : null;
  await params.store.updatePayment(params.txRef, {
    status: params.mappedStatus,
    flwTransactionId: params.flwId,
    paymentType: params.tx.payment_type ?? null,
    providerRawStatus: params.tx.status ?? params.mappedStatus,
    paidAt,
  });
  const plan = params.plans[planCode];
  if (
    params.mappedStatus === "successful" &&
    amountMinor >= plan.amountMinor &&
    currency === plan.currency
  ) {
    await params.store.activateUserPlus({
      txRef: params.txRef,
      userId: created.userId,
      customerEmail: email,
      durationDays: plan.durationDays,
      paidAt: params.now,
    });
  }
  await recordPaymentLog(
    {
      paymentId: created.id,
      txRef: params.txRef,
      flwTransactionId: params.flwId,
      event: "reconcile.missing_created",
      source: "cron",
      status: params.mappedStatus,
      amountMinor,
      currency,
      providerCode: params.tx.status ?? params.mappedStatus,
      message: "Created missing payment record from Flutterwave 48h reconciliation.",
    },
    params.logStore,
  );
  return {
    kind: "missing_created",
    txRef: params.txRef,
    flwTransactionId: params.flwId,
    previousStatus: null,
    nextStatus: params.mappedStatus,
  };
}

async function fixExistingStatus(params: {
  existing: PaymentRecord;
  tx: FlwTransactionItem;
  flwId: string | null;
  mappedStatus: PaymentStatus;
  plans: Record<PlanCode, SabiPlusPlan>;
  store: PaymentStore;
  logStore: PaymentLogStore;
  now: Date;
}): Promise<ReconcileFixItem | null> {
  const { existing, tx, flwId, mappedStatus, plans, store, logStore, now } = params;
  if (REFUNDED_STATUSES.has(existing.status) && mappedStatus === "successful") return null;
  if (existing.status === mappedStatus) return null;

  const currency = String(tx.currency ?? existing.currency).toUpperCase();
  const txMinor = Number.isFinite(Number(tx.amount))
    ? toMinorUnits(Number(tx.amount), currency)
    : existing.amountMinor;
  const effectiveStatus: PaymentStatus =
    mappedStatus === "successful" &&
    (txMinor < existing.amountMinor || currency !== existing.currency.toUpperCase())
      ? "failed"
      : mappedStatus;

  if (effectiveStatus === "successful") {
    await store.claimPendingPaymentAsSuccessful(existing.txRef, {
      flwTransactionId: flwId ?? existing.flwTransactionId,
      paymentType: tx.payment_type ?? existing.paymentType,
      paidAt: existing.paidAt ?? now,
    });
    const plan = plans[existing.planCode === "monthly" ? "monthly" : "weekly"];
    await store.activateUserPlus({
      txRef: existing.txRef,
      userId: existing.userId,
      customerEmail: existing.customerEmail,
      durationDays: plan.durationDays,
      paidAt: existing.paidAt ?? now,
    });
  } else {
    await store.updatePayment(existing.txRef, {
      status: effectiveStatus,
      flwTransactionId: flwId ?? existing.flwTransactionId,
      providerRawStatus: tx.status ?? effectiveStatus,
      ...(existing.status === "successful" ? { autoRenew: false, expiresAt: null } : {}),
    });
  }

  await recordPaymentLog(
    {
      paymentId: existing.id,
      txRef: existing.txRef,
      flwTransactionId: flwId ?? existing.flwTransactionId,
      event: "reconcile.status_fixed",
      source: "cron",
      status: effectiveStatus,
      amountMinor: existing.amountMinor,
      currency: existing.currency,
      providerCode: tx.status ?? effectiveStatus,
      message: `Fixed payment status from ${existing.status} to ${effectiveStatus}.`,
    },
    logStore,
  );
  return {
    kind: "status_fixed",
    txRef: existing.txRef,
    flwTransactionId: flwId ?? existing.flwTransactionId,
    previousStatus: existing.status,
    nextStatus: effectiveStatus,
  };
}

/**
 * Reconciles the last 48 hours of Flutterwave transactions against the payments table.
 */
export async function reconcileFlutterwavePayments(
  options?: ReconcileOptions,
): Promise<ReconcileResult> {
  const now = options?.now ?? new Date();
  const windowStart = new Date(now.getTime() - RECONCILE_WINDOW_HOURS * 60 * 60 * 1000);
  const store = options?.store ?? getDefaultPaymentStore();
  const logStore = options?.logStore ?? getDefaultPaymentLogStore();
  const config = getFlutterwaveConfig(options?.env);

  if (!config.secretKey) {
    await recordPaymentLog(
      {
        event: "reconcile.failed",
        source: "cron",
        providerCode: "missing_secret_key",
        message: "Flutterwave secret key is not configured for reconciliation.",
      },
      logStore,
    );
    return { ok: false, error: "Flutterwave secret key is not configured." };
  }

  await recordPaymentLog(
    {
      event: "reconcile.started",
      source: "cron",
      message: `Started 48h Flutterwave reconciliation (${windowStart.toISOString()} to ${now.toISOString()}).`,
    },
    logStore,
  );

  const transactions = await fetchWindowTransactions({
    secretKey: config.secretKey,
    windowStart,
    windowEnd: now,
    fetchFn: options?.fetchFn ?? fetch,
  });
  if (!transactions) {
    await recordPaymentLog(
      {
        event: "reconcile.failed",
        source: "cron",
        providerCode: "provider_unreachable",
        message: "Failed to fetch 48h transactions from Flutterwave.",
      },
      logStore,
    );
    return { ok: false, error: "Could not fetch transactions from Flutterwave." };
  }

  const plans = getSabiPlusPlans(options?.env);
  const fixes: ReconcileFixItem[] = [];
  let unchanged = 0;

  for (const tx of transactions) {
    const txRef = tx.tx_ref?.trim();
    if (!txRef) continue;
    const flwId = tx.id !== undefined ? String(tx.id) : null;
    const mappedStatus = normalizeFlwStatus(tx.status);
    const existing =
      (await store.findByTxRef(txRef)) ?? (flwId ? await store.findByTransactionId(flwId) : null);

    if (!existing) {
      fixes.push(
        await createMissingPayment({ tx, txRef, flwId, mappedStatus, plans, store, logStore, now }),
      );
      continue;
    }

    const fix = await fixExistingStatus({
      existing,
      tx,
      flwId,
      mappedStatus,
      plans,
      store,
      logStore,
      now,
    });
    if (fix) fixes.push(fix);
    else unchanged += 1;
  }

  const missingCreated = fixes.filter((f) => f.kind === "missing_created").length;
  const statusFixed = fixes.filter((f) => f.kind === "status_fixed").length;
  await recordPaymentLog(
    {
      event: "reconcile.completed",
      source: "cron",
      status: "completed",
      message: `Reconciled ${transactions.length} tx: ${missingCreated} created, ${statusFixed} fixed, ${unchanged} unchanged.`,
    },
    logStore,
  );

  return {
    ok: true,
    windowStart: windowStart.toISOString(),
    windowEnd: now.toISOString(),
    scanned: transactions.length,
    missingCreated,
    statusFixed,
    unchanged,
    fixes,
  };
}
