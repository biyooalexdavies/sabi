# Agent Report: F12 Two-Layer Payment Idempotency

- **Feature ID**: `F12` (Sabi Plus payment), `PRD Q3` (Payment security), `AGENTS.md 3.2` (Input validation)
- **Date**: 2026-12-15
- **Branches merged to `main`**:
  - `feat/F12-idempotency-schema-store` (`dd8fb2c`)
  - `feat/F12-idempotency-service-ui` (6 files including this report)

## Files Changed

### Piece 1 (`feat/F12-idempotency-schema-store`)
- `prisma/schema.prisma` & `prisma/migrations/20261215203000_add_payment_idempotency_columns/migration.sql`: Added `idempotencyKey String? @unique` and `checkoutUrl String?` onto `Payment` (`payments`).
- `src/server/payment-logs.ts`: Added `"checkout.idempotent"` to `PaymentLogEvent`.
- `src/server/payment-store.ts`: Added `findByIdempotencyKey`, `findRecentPendingCheckout`, unique-constraint (`P2002`) propagation on duplicate `idempotencyKey`, and atomic `claimPendingPaymentAsSuccessful` (`updateMany` where `status <> "successful"`).

### Piece 2 (`feat/F12-idempotency-service-ui`)
- `src/server/payments.ts`:
  - **Layer 1 (Checkout Initiation):** `startFlutterwaveCheckout` reuses active `pending` checkouts matching `idempotencyKey` (rejecting mismatched plan/email with `conflict: true`) or matching `(customerEmail, planCode, amountMinor, currency)` within a 10-minute window, recovers from concurrent `P2002` races, and persists `checkoutUrl`.
  - **Layer 2 (Confirmation & Activation):** `applyVerifiedPayment` claims `claimPendingPaymentAsSuccessful` atomically so concurrent browser callback + webhook verifications never double-credit Sabi Plus days or dispatch duplicate receipt emails.
- `src/app/api/payments/route.ts`: Extracts `Idempotency-Key` header on `POST /api/payments` and returns `409` on key conflicts.
- `src/app/pay/payment-checkout.tsx`: Generates a per-attempt `Idempotency-Key` ref (reset when plan/email/name changes) and sends it in `POST /api/payments`.
- `tests/unit/F12-idempotency.test.ts`: Added 3 Vitest tests covering Layer 1 key replay, key-mismatch conflict, 10-minute pending-window reuse, and Layer 2 concurrent callback + webhook verification (`Promise.all`).
- `tests/unit/F12-payments-routes.test.ts`: Added assertions for `Idempotency-Key` forwarding and `409` conflict status.
- `docs/agent-reports/F12-idempotency-2026-12-15.md`: Saved this report.

## Commands Run and Results
- `pnpm exec prisma validate`: **PASS**
- `pnpm exec prisma generate`: **PASS** (`Generated Prisma Client (v7.10.1)`)
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`0` warnings/errors)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 22 passed (22)`, `Tests 75 passed (75)`)
- `pnpm build`: **FAIL** (`EINVAL: invalid argument, readlink '.next\diagnostics\build-diagnostics.json'` caused by Windows OneDrive reparse points in `.next/`)

## "Done when" Mapping Table

| Clause | Kind | Verification | Result |
| --- | --- | --- | --- |
| Layer 1 prevents duplicate checkout sessions on retries or double-clicks (`F12`) | Exact | `tryReuseCheckout`, `idempotencyKey` `@unique`, `payment-checkout.tsx`, `tests/unit/F12-idempotency.test.ts` | **Yes** |
| Layer 2 prevents double-crediting Plus duration and duplicate receipts on concurrent confirmation (`F12`) | Exact | `claimPendingPaymentAsSuccessful`, `applyVerifiedPayment`, `tests/unit/F12-idempotency.test.ts` | **Yes** |

## What Is Not Done
- Applying `prisma/migrations/20261215203000_add_payment_idempotency_columns/migration.sql` to PostgreSQL (per `AGENTS.md 4.3`, owner runs `pnpm prisma migrate deploy`).

## Questions
- None.

## Next Piece Proposed
- Run `pnpm prisma migrate deploy` locally to add `idempotencyKey` and `checkoutUrl` to `payments`.

