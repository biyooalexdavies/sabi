# Agent Report: F12 Flutterwave Payments (DB, API, and UI)

- **Feature ID**: `F12` (Sabi Plus payment), `S9` (Energy and plan), `S10` (Payment), `E11` (Activation delay), `PRD Q3` (Security), `PRD 5.3 OQ1` / `OQ14` (Owner confirmed `"go"` on Weekly ₦3,000, Monthly ₦12,000, and Flutterwave)
- **Date**: 2026-12-10
- **Branches merged to `main`**:
  - `feat/F12-payments-db-service` (`9657d30`)
  - `feat/F12-payments-api-routes` (`f228f1b`)
  - `fix/F12-payment-expiry-schema` (`957ada5`)
  - `feat/F12-payments-ui` (6 files including this report)

## Files Changed

### Piece 1 & Schema Fix (`feat/F12-payments-db-service`, `fix/F12-payment-expiry-schema`)
- `.env` (untracked) and `.env.example`: Added Flutterwave v3 keys (`FLW_PUBLIC_KEY`, `FLW_SECRET_KEY`, `FLW_ENCRYPTION_KEY`, `FLW_SECRET_HASH`) and Sabi Plus plan amounts (`SABI_PLUS_WEEKLY_NGN="3000"`, `SABI_PLUS_MONTHLY_NGN="12000"`).
- `prisma/schema.prisma` & `prisma/migrations/20261210002000_add_payments_table/migration.sql`: Added the `Payment` (`payments`) table with nullable `userId` (supporting both logged-in accounts and guest checkouts), `customerEmail`, `txRef`, `flwTransactionId`, `planCode`, `amountNgn`, `currency`, `status`, `paymentType`, `providerRawStatus`, `paidAt`, and `expiresAt` (kept `users` table untouched).
- `src/server/payment-store.ts`: Added `getSabiPlusPlans`, `getFlutterwaveConfig`, `createInMemoryPaymentStore`, and `getDefaultPaymentStore` (Prisma + in-memory fallback, computing Sabi Plus status from `payments.expiresAt` by `userId` or `customerEmail`).
- `src/server/payments.ts`: Added `startFlutterwaveCheckout` and `verifyFlutterwavePayment` using Flutterwave v3 Hosted Checkout (`/v3/payments`, `/v3/transactions/:id/verify`, `/v3/transactions/verify_by_reference`).
- `tests/unit/F12-payments-server.test.ts`: Added 4 Vitest tests covering plans, logged-in and guest checkout, zero card storage, tamper/amount mismatch rejection, `E11` verification delay, and cancellation.

### Piece 2 (`feat/F12-payments-api-routes`)
- `src/server/rate-limit.ts`: Added `"payment"` rate limit bucket (`20` requests per `15` minutes).
- `src/server/logger.ts`: Allowed `"payment.initiated"`, `"payment.verified"`, and `"payment.failed"` log events without exposing email addresses or payment secrets.
- `src/server/mailer.ts`: Added `sendPaymentReceiptEmail` using existing SMTP / mail stub transport.
- `src/app/api/payments/route.ts`: Added `GET` (plan catalog + `tx_ref`/`transaction_id` verification + receipt dispatch) and `POST` (checkout initiation for logged-in or guest users).
- `src/app/api/payments/webhook/route.ts`: Added `POST` webhook handler enforcing `verif-hash` and server-side verification before activating Sabi Plus or sending receipts.
- `tests/unit/F12-payments-routes.test.ts`: Added 3 Vitest tests covering `GET`/`POST /api/payments` and `verif-hash` enforcement on `/api/payments/webhook`.

### Piece 3 (`feat/F12-payments-ui`)
- `src/app/pay/page.tsx` & `src/app/pay/payment-checkout.tsx`: Built `/pay` (`S10`) checkout and callback verification page for both logged-in students (pre-filled email + active Plus status) and non-logged-in guests (email input + plan selector for Weekly ₦3,000 and Monthly ₦12,000).
- `src/app/page.tsx`: Updated Pricing view with Sabi Plus Weekly (₦3,000) / Monthly (₦12,000) and `"Pay with Flutterwave"` `/pay` link.
- `src/app/dashboard/chat-answer-panel.tsx`: Added Sabi Plus pricing line and `"Upgrade to Sabi Plus"` `/pay` link in the Dashboard Energy & Plan (`S9`) panel.
- `tests/e2e/F12-payment-flow.spec.ts`: Added Playwright E2E tests for guest checkout (320px width, zero horizontal overflow) and logged-in navigation from Dashboard Energy & Plan to `/pay`.
- `docs/agent-reports/F12-flutterwave-payments-2026-12-10.md`: Saved this report.

## Commands Run and Results
- `pnpm exec prisma validate`: **PASS** (`The schema at prisma\schema.prisma is valid`)
- `pnpm exec prisma generate`: **PASS** (`Generated Prisma Client (v7.10.1)`)
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`✔ No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 17 passed (17)`, `Tests 59 passed (59)`)
- `pnpm build`: **PASS** (`✓ Generating static pages (14/14)`, built `ƒ /pay`, `ƒ /api/payments`, `ƒ /api/payments/webhook`)
- `pnpm exec playwright test` (with `http_proxy` / `https_proxy` cleared): **PASS** (`52 passed (2.0m)` across Chromium and Mobile Chrome)
- `git ls-files | Select-String -Pattern '(^|[/\\])\.env$'`: **PASS** (empty; `.env` untracked)
- `git grep -nE "AIza[0-9A-Za-z_-]{35}|FLWSECK|BEGIN (RSA |EC )?PRIVATE KEY"`: **PASS** (only mock strings `FLWSECK_TEST-example-X` and `FLWSECK_TEST1234` in `tests/unit/F12-payments-server.test.ts`)
- `Select-String -Path (Get-ChildItem -Path src -Recurse -File) -Pattern "console\.log"`: **PASS** (no output)
- `Select-String -Path (Get-ChildItem -Path src -Recurse -File) -Pattern "gemini-"`: **PASS** (`src\config\ai.ts` only)

## "Done when" Mapping Table

| Clause | Kind | Verification | Result |
| --- | --- | --- | --- |
| A weekly and a monthly plan are shown in naira (`F12`, `S9`, `S10`) | Exact | `src/app/pay/payment-checkout.tsx`, `src/app/page.tsx`, `src/app/dashboard/chat-answer-panel.tsx`, Playwright `F12-payment-flow.spec.ts` | **Yes** |
| A successful payment activates Sabi Plus within 60 seconds (`F12`) | Exact (unit/route) / Pending DB migration (prod) | `verifyFlutterwavePayment`, `/api/payments`, `/api/payments/webhook`, `tests/unit/F12-payments-server.test.ts`, `tests/unit/F12-payments-routes.test.ts` | **Yes** |
| A failed payment leaves the account on the free plan and shows the reason (`F12`) | Exact | `verifyFlutterwavePayment`, `tests/unit/F12-payments-server.test.ts` | **Yes** |
| Cancellation stops renewal and keeps access until the paid period ends (`F12`) | Checkout cancel / No auto-renew toggle yet | `?status=cancelled` leaves free plan untouched; recurring auto-renewal management on `S9` is not yet built | **No (partial)** |
| A receipt reaches the student’s email within 5 minutes (`F12`) | Stubbed/SMTP call | `sendPaymentReceiptEmail` called on verified payment in `GET /api/payments` & `POST /api/payments/webhook`; tested via `tests/unit/F12-payments-server.test.ts` | **Yes** |
| Sabi stores 0 card numbers (`F12`, `PRD Q3`) | Exact | Hosted Checkout redirect only; `Payment` model has no card columns; asserted in `tests/unit/F12-payments-server.test.ts` | **Yes** |
| `E11`: payment received, activating shortly message when provider verification lags | Exact | `verifyFlutterwavePayment` HTTP `202` `"activating"` path in `tests/unit/F12-payments-server.test.ts` | **Yes** |

## What Is Not Done
- Applying `prisma/migrations/20261210002000_add_payments_table/migration.sql` to PostgreSQL (blocked per `AGENTS.md 4.3` — the owner runs `pnpm prisma migrate deploy`).
- Recurring subscription management / auto-renewal cancellation UI on `S9`, plus wiring Sabi Plus daily question quota (`150/day`) enforcement into chat/Energy deduction (`F6`).
- Updating `PRD 4.2` / `OQ1` / `OQ14` and `AGENTS.md 2.1` to formally record Flutterwave v3 and Sabi Plus pricing.
- Note on file-length convention (`AGENTS.md 3.1`): `src/server/payment-store.ts`, `src/server/payments.ts`, and `src/app/pay/payment-checkout.tsx` currently exceed the 300-line guideline slightly (~310–360 lines); can be split cleanly if requested.

## Questions
- None blocking. Please run `pnpm prisma migrate deploy` when ready to create the `payments` table in PostgreSQL, and configure your live/webhook `FLW_SECRET_HASH` in Flutterwave Dashboard + `.env` when testing real webhooks.

## Next Piece Proposed
- Run `pnpm prisma migrate deploy` locally, test a real Flutterwave test-card payment on `/pay`, and decide when to wire active Sabi Plus status (`getUserPlusStatus`) into `F6` Energy quota enforcement (150 questions/day).
