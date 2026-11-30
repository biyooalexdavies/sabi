# Agent Report: F1 Replace EmailCode Table with PasswordResetToken Table

- **Feature ID**: `F1` (Sign-up and login), `S3` (Sign-up and login screen `/auth`), `Q3` (Passwords & lockout), `Q4` (Schema validation)
- **Date**: 2026-11-30
- **Branch merged to `main`**: `feat/F1-password-reset-token-table` (6 files)

## Files Changed

1. `prisma/schema.prisma`: Replaced the `EmailCode` (`email_codes`) model with `PasswordResetToken` (`@@map("password_reset_tokens")`: `id`, `userId`, `email`, `tokenHash` `@unique`, `expiresAt`, `usedAt`, `createdAt`, `user` relation with `onDelete: Cascade`), and updated `User` relation to `passwordResetTokens PasswordResetToken[]`.
2. `prisma/migrations/20261130233600_replace_email_codes_with_password_reset_tokens/migration.sql`: Created the PostgreSQL DDL migration dropping `email_codes` and creating `password_reset_tokens` with `password_reset_tokens_tokenHash_key` unique index, `password_reset_tokens_email_idx` index, and `password_reset_tokens_userId_fkey` foreign key.
3. `src/server/auth-store.ts`: Replaced `EmailCodeRecord` and `createEmailCode` / `findLatestEmailCode` / `markEmailCodeUsed` with `PasswordResetTokenRecord` and `createPasswordResetToken` / `findLatestPasswordResetToken` / `markPasswordResetTokenUsed` backed by `prisma.passwordResetToken` and in-memory fallback.
4. `src/server/auth.ts`: Replaced `issueEmailCode` and `verifyEmailCode` with `issuePasswordResetToken` (generating a 32-byte cryptographically random hex reset token stored as an HMAC-SHA256 `tokenHash` with 15-minute expiry) and `verifyPasswordResetToken` (enforcing one-time `usedAt` and expiry checks).
5. `src/app/api/auth/route.ts`: Updated `handleForgotPassword` (`action === "forgot-password"`) to call `issuePasswordResetToken(rawEmail)`.
6. `tests/unit/F1-auth.test.ts`: Updated Test 4 to verify `issuePasswordResetToken` (64-character hex token format) and `verifyPasswordResetToken` (first verification passes, replay verification fails).

## Commands Run and Results

- `pnpm prisma generate`: **PASS** (Generated Prisma Client v7.10.1 with `User`, `Session`, and `PasswordResetToken`)
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (3 test files passed, 7 unit tests passed)
- `pnpm test:e2e`: **PASS** (46 passed across Chromium and Mobile Chrome)
- `pnpm build`: **PASS** (Next.js production build succeeded)

## "Done when" Clauses (`F1`, `S3`, `Q4`)

| Clause | Result |
| --- | --- |
| `EmailCode` (`email_codes`) is replaced by `PasswordResetToken` (`password_reset_tokens`) in `prisma/schema.prisma` and migration SQL | **Yes** |
| Forgot Password (`POST /api/auth` with `action: "forgot-password"`) issues and stores a hashed `PasswordResetToken` record | **Yes** |
| `verifyPasswordResetToken` validates token hash and 15-minute expiry and prevents token reuse (`usedAt`) | **Yes** |

## Applying the Migration Locally (Owner Action)

Per `AGENTS.md 4.3`, migration files are created in `prisma/migrations/` and never executed by the agent. Run the following command in your terminal to apply the migration that drops `email_codes` and creates `password_reset_tokens`:

```bash
pnpm prisma migrate deploy
```

## Next Piece Proposed

- Connect the `"Log out"` button on `/dashboard` (`S4`) to clear the `sabi_session` cookie and redirect to `/auth`.
