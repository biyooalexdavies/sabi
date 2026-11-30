# Agent Report: F1 Nodemailer Installation and SMTP Environment Setup

- **Feature ID**: `F1` (Sign-up and login), `Q4` (Schema validation), `Q5` (Secrets in `.env` only, template in `.env.example`)
- **Date**: 2026-11-30
- **Branch**: `feat/F1-nodemailer-setup` (6 tracked files + local `.env`)

## Files Changed

1. `package.json`: Installed `nodemailer` (`^10.6.2`) and `@types/nodemailer` (`^8.0.2`) (verified `resend` is not present).
2. `pnpm-lock.yaml`: Recorded `nodemailer` and `@types/nodemailer` in lockfile.
3. `.env.example`: Added empty template keys `SMTP_HOST=`, `SMTP_PORT=`, `SMTP_SECURE=`, `SMTP_USER=`, `SMTP_PASS=`, `SMTP_FROM=`, and `APP_URL=`.
4. `.env` (gitignored, untracked): Added local Nodemailer configuration variables (`SMTP_HOST="smtp.gmail.com"`, `SMTP_PORT="587"`, `SMTP_SECURE="false"`, `SMTP_USER=""`, `SMTP_PASS=""`, `SMTP_FROM="Sabi <no-reply@sabi.edu.ng>"`, `APP_URL="http://localhost:3000"`).
5. `src/server/mailer.ts`: Implemented `getMailerConfig`, `buildPasswordResetUrl`, `createNodemailerTransport`, and `sendPasswordResetEmail` using `nodemailer` and Zod environment schema validation.
6. `tests/unit/mailer.test.ts`: Added 2 Vitest unit tests verifying `getMailerConfig`, `buildPasswordResetUrl`, and `sendPasswordResetEmail`.
7. `docs/agent-reports/F1-nodemailer-setup-2026-11-30.md`: Added agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (4 test files passed, 9 unit tests passed)
- `pnpm test:e2e`: **PASS** (46 passed across Chromium and Mobile Chrome)
- `pnpm build`: **PASS** (Next.js production build succeeded)

## "Done when" Clauses (`F1`, `Q5`)

| Clause | Result |
| --- | --- |
| `resend` is removed/absent and `nodemailer` + `@types/nodemailer` are installed | **Yes** |
| `.env` and `.env.example` include `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `APP_URL` | **Yes** |
| `src/server/mailer.ts` parses SMTP and `APP_URL` variables and dispatches password reset emails via Nodemailer | **Yes** |

## What Is Not Done / Questions

- Fill in `SMTP_USER` and `SMTP_PASS` (for example, your Gmail address and 16-character Google App Password) in `.env` when you want live outbound SMTP delivery.

## Next Piece Proposed

- Connect the `"Log out"` button on `/dashboard` (`S4`) to clear the `sabi_session` cookie and redirect to `/auth`.
