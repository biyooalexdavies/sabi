# Agent Report: F12 Smallest Currency Unit Storage (`amountMinor`)

- **Feature ID**: `F12` (Sabi Plus payment), `S10` (Payment), `PRD Q3` (Payment security), `AGENTS.md 4.2` (Owner approved `"go"` on column rename migration)
- **Date**: 2026-12-14
- **Branches merged to `main`**:
  - `feat/F12-minor-currency-schema` (`c5b7fea`)
  - `feat/F12-minor-currency-service` (`334442c`)
  - `feat/F12-minor-currency-ui` (5 files including this report)

## Files Changed

### Piece 1 (`feat/F12-minor-currency-schema`)
- `src/server/currency.ts`: Added `getCurrencyMinorExponent`, `toMinorUnits`, `toMajorUnits`, `formatMinorCurrency`, and `formatMinorIso` supporting NGN kobo (`2`), USD/GBP/EUR cents (`2`), 0-decimal (`JPY`, etc.), and 3-decimal (`KWD`, etc.) currencies without floating-point drift.
- `prisma/schema.prisma`: Renamed `amountNgn` to `amountMinor` on `Payment` (`Int`) and `PaymentLog` (`Int?`).
- `prisma/migrations/20261214181000_store_amount_in_minor_units/migration.sql`: Renamed `"amountNgn"` -> `"amountMinor"` on `payments` and `payment_logs` and scaled existing major-unit rows `× 100` to minor units.
- `src/server/payment-store.ts` & `src/server/payment-logs.ts`: Updated `SabiPlusPlan`, `PaymentRecord`, `CreatePaymentInput`, and `PaymentLogRecord` to store integer `amountMinor` (`300000` kobo / `1200000` kobo).
- `tests/unit/F12-currency.test.ts`: Added 3 Vitest tests covering NGN kobo, USD cents, JPY/KWD exponents, UI/ISO formatting, and plan amounts in kobo.

### Piece 2 (`feat/F12-minor-currency-service`)
- `src/server/payments.ts`: Sends `toMajorUnits(amountMinor, currency)` (`3000` / `12000` NGN) to Flutterwave v3 `/v3/payments`, converts Flutterwave's verified major amount to minor units (`toMinorUnits`) before comparing `>= payment.amountMinor`, and records `amountMinor` in `payment_logs`.
- `src/server/mailer.ts`: Updated `sendPaymentReceiptEmail` to accept `amountMinor` + `currency` and format via `formatMinorIso`.
- `src/app/api/payments/route.ts`: Updated callback verify JSON response to return `amountMinor` + `currency`.
- `tests/unit/F12-payments-server.test.ts`, `tests/unit/F12-payments-routes.test.ts`, `tests/unit/F12-payment-logs.test.ts`: Verified minor-unit storage (`300000` / `1200000` kobo), major-unit gateway payload (`3000`), minor-unit underpay rejection, and `payment_logs.amountMinor`.

### Piece 3 (`feat/F12-minor-currency-ui`)
- `src/app/pay/payment-checkout.tsx`: Formats plan prices, checkout button, and verified receipt banner from `amountMinor` + `currency` via `formatMinorCurrency`.
- Removed temporary `amountNgn` compatibility shims from `src/server/payment-store.ts` and `src/server/payment-logs.ts`.
- `tests/e2e/F12-payment-flow.spec.ts`: Updated E2E fixtures to `amountMinor: 1200000` (`NGN`) and verified rendered `"Amount: ₦12,000"` alongside duplicated `tx_ref` callback resolution.
- `docs/agent-reports/F12-minor-currency-2026-12-14.md`: Saved this report.

## Commands Run and Results
- `pnpm exec prisma validate`: **PASS**
- `pnpm exec prisma generate`: **PASS** (`Generated Prisma Client (v7.10.1)`)
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`0` warnings/errors)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 21 passed (21)`, `Tests 71 passed (71)`)
- `pnpm build`: **PASS** (`15/15` routes compiled cleanly)
- `pnpm exec playwright test tests/e2e/F12-payment-flow.spec.ts`: **PASS** (`4 passed (49.8s)` across Chromium and Mobile Chrome)
- `git ls-files | Select-String -Pattern '(^|[/\\])\.env$'`: **PASS** (empty)
- `Select-String -Path (Get-ChildItem -Path src -Recurse -File) -Pattern "console\.log"`: **PASS** (empty)

## "Done when" Mapping Table

| Clause | Kind | Verification | Result |
| --- | --- | --- | --- |
| Currencies stored as smallest integer units (`payments.amountMinor`, `payment_logs.amountMinor`) | Exact | `prisma/schema.prisma`, `migration.sql`, `src/server/currency.ts`, `tests/unit/F12-currency.test.ts`, `tests/unit/F12-payments-server.test.ts`, `tests/unit/F12-payment-logs.test.ts` | **Yes** |
| Gateway requests and customer displays convert cleanly without rounding drift (`F12`, `S10`) | Exact | `src/server/payments.ts`, `src/server/mailer.ts`, `src/app/pay/payment-checkout.tsx`, Playwright `F12-payment-flow.spec.ts` | **Yes** |

## What Is Not Done
- Applying `prisma/migrations/20261214181000_store_amount_in_minor_units/migration.sql` to PostgreSQL (blocked per `AGENTS.md 4.3` — the owner runs `pnpm prisma migrate deploy`).

## Questions
- None.

## Next Piece Proposed
- Run `pnpm prisma migrate deploy` to rename `"amountNgn"` to `"amountMinor"` and scale existing PostgreSQL payment records into kobo (`× 100`).

