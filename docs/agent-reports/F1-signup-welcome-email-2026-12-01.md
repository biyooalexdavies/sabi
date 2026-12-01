# Agent Report: F1 Immediate Non-Blocking Sign-Up Welcome Email

- **Feature ID**: `F1` (Sign-up and login), `Q14` (Opaque identifier logging)
- **Date**: 2026-12-01
- **Branch**: `feat/F1-signup-welcome-email`

## Files Changed

1. `src/server/mailer.ts`: Added Mail Door test stub helpers (`getRecordedTestMails`, `clearRecordedTestMails`) for `SABI_MAIL_STUB === "true"` or `NODE_ENV === "test"` without explicit `env`, and wrapped custom `sendMailFn` invocations in `try/catch` inside `dispatchMail` so transport failures return `{ ok: false, error }` consistently.
2. `src/server/auth.ts`: Added `SignupOptions` and `dispatchWelcomeEmail`, triggering `sendAuthSuccessEmail(created.email, "signup", ...)` immediately after `store.createUser` completes without awaiting SMTP delivery so account creation never blocks or fails on slow/broken mail transports.
3. `src/app/api/auth/route.ts`: Wired Next.js `after()` safely via `scheduleBackgroundTask` into `signupUser(..., { waitUntil })` so background welcome email delivery completes cleanly in both Node.js and serverless runtimes without delaying HTTP responses.
4. `playwright.config.ts`: Set `SABI_MAIL_STUB: "true"` in `webServer.env` so Playwright E2E test runs never send live SMTP emails to synthetic test addresses.
5. `tests/unit/F1-auth.test.ts`: Added assertions verifying Mail Door stub recording on signup (`"Welcome to Sabi — Your account is ready"`), non-blocking behavior when SMTP is slow or throws, and no email dispatch on duplicate signups.
6. `docs/agent-reports/F1-signup-welcome-email-2026-12-01.md`: Saved agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (4 test files passed, 12 unit tests passed)
- `pnpm build`: **PASS** (Next.js production build succeeded)
- `pnpm test:e2e`: **PASS** (46 passed across Chromium and Mobile Chrome)

## "Done when" Clauses (`F1`, `Q14`, `privacy-and-age-guards`)

| Clause | Result |
| --- | --- |
| Welcome email (`Welcome to Sabi — Your account is ready`) dispatches immediately after `store.createUser` creates the user record | **Yes** |
| Slow or failing SMTP delivery does not block or fail account creation in `signupUser` or `POST /api/auth` | **Yes** |
| Duplicate or rejected signups do not send a welcome email | **Yes** |
| Unit tests (`NODE_ENV === "test"`) and E2E runs (`SABI_MAIL_STUB === "true"`) use the Mail Door stub and send zero real emails | **Yes** |
| Logs record opaque identifiers only with zero email addresses or passwords (`Q14`) | **Yes** |

## What Is Not Done

- None.

## Questions

- None.

## Next Piece Proposed

- Continue with `F1` / `F2` onboarding profile fields (university, department, level) once ready.

