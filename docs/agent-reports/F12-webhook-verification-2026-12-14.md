# Agent Report: F12 Payment Webhook Verification Setup

- **Feature ID**: `F12` (Sabi Plus payment), `PRD Q3` (Payment security), `AGENTS.md 3.2` (Secrets & input schema checks)
- **Date**: 2026-12-14
- **Branch merged to `main`**: `feat/F12-webhook-verification`

## Files Changed

### Environment (untracked)
- `.env`: Generated and populated a non-empty `FLW_SECRET_HASH` on line 35 so webhook signature verification is active out of the box (never tracked in git).

### Tracked (`feat/F12-webhook-verification`)
1. `src/server/webhook-verify.ts`: Added `verifyFlutterwaveWebhookSignature` using timing-safe comparisons (`timingSafeEqual`) for both Flutterwave `verif-hash` headers and HMAC-SHA256 `flutterwave-signature` headers over the exact raw request body.
2. `src/app/api/payments/webhook/route.ts`: Reads raw request text before JSON parsing to verify `verif-hash` and/or `flutterwave-signature`, enforces `FLW_SECRET_HASH` presence (`503` if unset), checks Zod schema (`400`), logs `webhook.rejected` / `webhook.received` to `payment_logs`, and runs server-side transaction verification (`verifyFlutterwavePayment`).
3. `tests/unit/F12-payments-routes.test.ts`: Added unit tests verifying valid HMAC-SHA256 `flutterwave-signature` acceptance (`200`), tampered/missing header rejection (`401`), and `verif-hash` verification.
4. `docs/agent-reports/F12-webhook-verification-2026-12-14.md`: Saved this report.

## Commands Run and Results
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`0` warnings/errors)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 21 passed (21)`, `Tests 72 passed (72)`)
- `pnpm build`: **PASS** (`15/15` routes compiled, `ƒ /api/payments/webhook`)
- `git ls-files | Select-String -Pattern '(^|[/\\])\.env$'`: **PASS** (empty; `.env` remains untracked)

## "Done when" Mapping Table

| Clause | Kind | Verification | Result |
| --- | --- | --- | --- |
| Incoming webhooks authenticate via `verif-hash` and/or HMAC-SHA256 `flutterwave-signature` (`timingSafeEqual`) before parsing or processing (`PRD Q3`) | Exact | `src/server/webhook-verify.ts`, `src/app/api/payments/webhook/route.ts`, `tests/unit/F12-payments-routes.test.ts` | **Yes** |
| Server re-verifies transaction details against Flutterwave API before activating Sabi Plus or sending receipts (`F12`) | Exact | `verifyFlutterwavePayment` called in `POST /api/payments/webhook`, `tests/unit/F12-payments-routes.test.ts` | **Yes** |
| Secret hash lives only in `.env` (`AGENTS.md 3.2`) | Exact | `FLW_SECRET_HASH` configured in `.env`; `git ls-files` confirms untracked | **Yes** |

## What Is Not Done
- Pasting your `FLW_SECRET_HASH` from `.env` (line 35) and public HTTPS webhook URL (`<APP_URL>/api/payments/webhook`) into the Flutterwave Dashboard -> Settings -> Webhooks.

## Questions
- None.

## Next Piece Proposed
- Open `.env` line 35 (`FLW_SECRET_HASH`), copy the value into Flutterwave Dashboard -> Settings -> Webhooks alongside `<your-public-APP_URL>/api/payments/webhook`, restart `pnpm dev`, and verify `GET /api/payments/webhook` reports `"configured": true`.

