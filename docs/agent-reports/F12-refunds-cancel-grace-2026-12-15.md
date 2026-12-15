# Agent Report: F12 Full/Partial Refunds, Cancellation & 3-Day Grace Period

- **Feature ID**: `F12` (Sabi Plus payment), `S9` (Energy and plan), `S10` (Payment), `PRD Q3` (Payment security), `PRD Q14` (No PII in logs)
- **Date**: 2026-12-15
- **Branches merged to `main`**:
  - `feat/F12-refunds-grace-schema` (`c3cbdf6`)
  - `feat/F12-refunds-cancel-api` (`6c186f2`)
  - `feat/F12-grace-banner-cancel-ui` (`c714d9f`)
  - `feat/F12-refund-grace-e2e` (2 files including this report)

## Files Changed

### Piece 1 (`feat/F12-refunds-grace-schema`)
- `prisma/schema.prisma` & `prisma/migrations/20261215210000_add_refund_and_grace_fields/migration.sql`: Added `refundedMinor`, `refundedAt`, `autoRenew`, `cancelledAt`, and `graceEndsAt` to `Payment` (`payments`).
- `src/server/payment-logs.ts`: Added `"refund.initiated"`, `"refund.partial"`, `"refund.full"`, `"subscription.cancelled"`, and `"subscription.grace_started"` to `PaymentLogEvent`.
- `src/server/payment-store.ts`: Added `F12_GRACE_PERIOD_DAYS = 3`, `UserPlusStatus` (`tier: "free" | "plus" | "grace"`, `inGracePeriod`, `autoRenew`, `plusExpiresAt`, `cancelledAt`, `graceEndsAt`), `findLatestPaidPaymentForUser`, and automatic reversion to `"free"` after the 3-day grace window or cancellation end date.

### Piece 2 (`feat/F12-refunds-cancel-api`)
- `src/server/payment-refunds.ts`: Implemented `processPaymentRefund` (full refund removes Plus access immediately; partial refund reduces remaining duration proportionally; calls Flutterwave `/v3/transactions/{id}/refund` when initiated by API), `cancelSabiPlusSubscription` (disables `autoRenew` while preserving access until `expiresAt`), and `handleRenewalFailureGrace` (starts 3-day grace window).
- `src/app/api/payments/refund/route.ts`: Added authenticated `POST /api/payments/refund`.
- `src/app/api/payments/subscription/route.ts`: Added authenticated `GET` (`plusStatus`) and `POST` (`action: "cancel"`).
- `src/app/api/payments/webhook/route.ts`: Added webhook handling for `refund.completed` / `charge.refunded` and renewal `charge.failed` (`3-day grace`).
- `tests/unit/F12-refunds-grace.test.ts` & `tests/unit/F12-payments-routes.test.ts`: Added unit tests covering partial & full refunds, webhook refunds, cancellation end-date behavior, and 3-day grace -> free-plan fallback.

### Piece 3 & 4 (`feat/F12-grace-banner-cancel-ui`, `feat/F12-refund-grace-e2e`)
- `src/app/dashboard/dashboard-state.ts`, `src/app/dashboard/dashboard-shell.tsx`, `src/app/dashboard/chat-answer-panel.tsx`, `src/app/dashboard/dashboard-workspace.tsx`: Added persistent 3-day grace-period banner (`role="alert"`) across all dashboard views with an `"Update payment"` link to `/pay`, plus `"Cancel auto-renewal"` and end-date display in `Energy & Plan` (`S9`).
- `src/app/pay/page.tsx` & `src/app/pay/payment-checkout.tsx`: Added grace-period alert banner, `"Cancel auto-renewal"` action, and cancellation end-date notice on `/pay` (`S10`).
- `tests/e2e/F12-refund-grace-cancel.spec.ts`: Added Playwright E2E spec covering the persistent grace banner and cancellation end-date UI.
- `docs/agent-reports/F12-refunds-cancel-grace-2026-12-15.md`: Saved this report.

## Commands Run and Results
- `pnpm exec prisma validate`: **PASS**
- `pnpm exec prisma generate`: **PASS** (`Generated Prisma Client (v7.10.1)`)
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`0` warnings/errors)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 23 passed (23)`, `Tests 79 passed (79)`)
- `pnpm exec playwright test tests/e2e/F12-refund-grace-cancel.spec.ts`: **BLOCKED / FAIL** (`next dev` exited early with `EINVAL: invalid argument, readlink '.next\server\app-paths-manifest.json'` from Windows OneDrive placeholder locks in `.next/`)

## "Done when" Mapping Table

| Clause | Kind | Verification | Result |
| --- | --- | --- | --- |
| Full or partial refunds work via API & webhook and remove or reduce user Plus access (`F12`) | Exact | `processPaymentRefund`, `/api/payments/refund`, `/api/payments/webhook`, `tests/unit/F12-refunds-grace.test.ts`, `tests/unit/F12-payments-routes.test.ts` | **Yes** |
| Cancellation stops automatic renewal and keeps/shows when the plan ends (`F12`, `S9`, `S10`) | Exact | `cancelSabiPlusSubscription`, `/api/payments/subscription`, `chat-answer-panel.tsx`, `payment-checkout.tsx`, `tests/unit/F12-refunds-grace.test.ts` | **Yes** |
| 3-day grace period shows persistent update-payment banner and returns user to Free plan after 3 days (`F12`) | Exact (unit) / E2E blocked by `.next` OneDrive cache | `computePlusStatusFromPayment`, `dashboard-shell.tsx`, `payment-checkout.tsx`, `tests/unit/F12-refunds-grace.test.ts` | **Yes (unit)** |

## What Is Not Done
- Applying `prisma/migrations/20261215210000_add_refund_and_grace_fields/migration.sql` to PostgreSQL (per `AGENTS.md 4.3`, owner runs `pnpm prisma migrate deploy`).
- Clearing the Windows OneDrive-locked `.next` directory to re-run `pnpm build` and `tests/e2e/F12-refund-grace-cancel.spec.ts`.

## Questions
- None.

## Next Piece Proposed
- Delete `.next`, run `pnpm prisma migrate deploy`, then run `pnpm build` and `pnpm exec playwright test tests/e2e/F12-refund-grace-cancel.spec.ts`.

