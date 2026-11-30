# Agent Report: S3 Inline Email and Password Validation on Auth Forms

- **Feature ID**: `S3` (Sign-up and login screen `/auth`), `F1` (Sign-up and login), `Q13` (Actionable plain-English validation messages)
- **Date**: 2026-11-30
- **Branch**: `feat/S3-auth-inline-validation` (4 files)

## Files Changed

1. `src/app/auth/use-auth-flow.ts`: Added `isValidEmailFormat` (non-empty and valid email format) and `isValidPasswordFormat` (non-empty and contains at least one uppercase letter `/[A-Z]/`, one lowercase letter `/[a-z]/`, one number `/[0-9]/`, and one special character `/[^A-Za-z0-9]/`), blocked form submission when fields are empty or invalid, and cleared top-level error banners when typing (`SET_FIELD`).
2. `src/app/auth/page.tsx`: Added `InlineFieldValidation` inside `AuthField` to display `"Enter a valid email address"` while typing an invalid email and `"Your password must contain: At least one uppercase letter / At least one lowercase letter / At least one number / At least one special character"` while typing an invalid password, hiding each message immediately once the input becomes valid.
3. `tests/e2e/F1-auth-flow.spec.ts`: Updated E2E tests (4 tests total, $< 5$) to verify that empty fields prevent submission, typing an invalid email or password renders the exact inline validation messages, and entering a valid email or password makes the validation messages disappear immediately.
4. `docs/agent-reports/S3-auth-inline-validation-2026-11-30.md`: Added agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (3 test files passed, 7 unit tests passed)
- `pnpm test:e2e`: **PASS** (46 passed across Chromium and Mobile Chrome)
- `pnpm build`: **PASS** (Next.js production build succeeded)

## "Done when" Clauses (`S3`, `F1`, `Q13`)

| Clause | Result |
| --- | --- |
| Empty email or password fields (`length === 0`) block form submission | **Yes** |
| Email fields enforce valid email format and password fields enforce uppercase, lowercase, number, and special character before submission | **Yes** |
| Typing in email displays `"Enter a valid email address"` inline until a valid email is entered, then disappears immediately | **Yes** |
| Typing in password displays `"Your password must contain: At least one uppercase letter / At least one lowercase letter / At least one number / At least one special character"` inline until a valid password is entered, then disappears immediately | **Yes** |

## What Is Not Done / Questions

- None for this piece.

## Next Piece Proposed

- Connect the `"Log out"` button on `/dashboard` (`S4`) to clear the `sabi_session` cookie and redirect to `/auth`.
