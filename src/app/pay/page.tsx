import type { Metadata } from "next";
import { cookies } from "next/headers";
import MarketingFooter from "@/components/marketing-footer";
import MarketingHeader from "@/components/marketing-header";
import { verifyActiveSession } from "@/server/auth";
import { getProrationQuotesForUser } from "@/server/payment-proration";
import { getDefaultPaymentStore, getSabiPlusPlans } from "@/server/payment-store";
import PaymentCheckoutClient from "./payment-checkout";

export const metadata: Metadata = {
  title: "Sabi Plus Payment",
};

export const dynamic = "force-dynamic";

function firstParam(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export default async function PayPage(props: {
  searchParams: Promise<{
    tx_ref?: string | string[];
    transaction_id?: string | string[];
    status?: string | string[];
  }>;
}) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("sabi_session")?.value;
  const userId = sessionToken
    ? await verifyActiveSession(sessionToken, { trackActivity: false })
    : null;

  const store = getDefaultPaymentStore();
  const accountEmail = userId ? await store.findUserEmailById(userId) : null;
  const plusStatus = userId
    ? await store.getUserPlusStatus(userId)
    : {
        active: false,
        tier: "free" as const,
        inGracePeriod: false,
        autoRenew: false,
        plusExpiresAt: null,
        cancelledAt: null,
        graceEndsAt: null,
      };
  const plans = Object.values(getSabiPlusPlans());
  const prorationQuotes = userId ? await getProrationQuotesForUser(userId, { store }) : null;
  const params = await props.searchParams;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <MarketingHeader />
      <main
        style={{
          flex: 1,
          maxWidth: "720px",
          width: "100%",
          margin: "0 auto",
          padding: "var(--space-8) var(--space-4)",
        }}
      >
        <PaymentCheckoutClient
          plans={plans}
          authenticated={Boolean(userId)}
          accountEmail={accountEmail}
          plusActive={plusStatus.active}
          inGracePeriod={plusStatus.inGracePeriod}
          autoRenew={plusStatus.autoRenew}
          plusExpiresAt={plusStatus.plusExpiresAt ? plusStatus.plusExpiresAt.toISOString() : null}
          graceEndsAt={plusStatus.graceEndsAt ? plusStatus.graceEndsAt.toISOString() : null}
          prorationQuotes={prorationQuotes}
          initialTxRef={firstParam(params.tx_ref)}
          initialTransactionId={firstParam(params.transaction_id)}
          initialCallbackStatus={firstParam(params.status)}
        />
      </main>
      <MarketingFooter />
    </div>
  );
}
