# Agent Report: S3 Disable Submit Buttons Until Input Is Valid

- **Feature ID**: `S3` (sign-up and login screen `/auth`), `F1` (sign-up and login)
- **Date**: 2026-11-30
- **Branch**: `feat/S3-disable-submit-until-valid` (4 files)

## Files Changed

1. `src/app/auth/use-auth-flow.ts`: Added derived flags `canSubmitCredentials` (valid email and valid password), `canSubmitForgot` (valid email) and `canSubmitReset` (both password fields meet the password rules).
2. `src/app/auth/page.tsx`: Added a shared `SubmitButton` component. Each form's submit button now stays disabled until its flag is true (and while a request is in flight).
3. `tests/e2e/F1-auth-flow.spec.ts`: Tests check that each submit button starts disabled, stays disabled while input is invalid, and turns on once input is valid. Still 4 tests in the file.
4. `docs/agent-reports/S3-disable-submit-until-valid-2026-11-30.md`: This report.

## Commands Run and Results

- `pnpm format:check`: PASS
- `pnpm lint`: PASS (no warnings or errors)
- `pnpm typecheck`: PASS
- `pnpm test`: PASS (7 of 7)
- `pnpm test:e2e`: PASS (46 of 46, Chromium and Mobile Chrome)
- `pnpm build`: PASS

## "Done when"

| Clause | Result |
| --- | --- |
| "Create account" / "Continue with Email" stays disabled until email and password are both valid | Yes |
| "Send reset link" stays disabled until the email is valid | Yes |
| "Reset password" stays disabled until both password fields meet the rules | Yes |
| Buttons turn on as soon as the input becomes valid, and turn off again if it becomes invalid | Yes |

## Notes and Questions

- On Reset Password, the button turns on when both fields meet the rules, even if they don't match. The "Passwords do not match" message appears when the user submits. If you'd rather keep the button off until the two fields match, that's a one-line change.
- `page.tsx` is at 300 lines, the limit. The next UI change on this screen should split it, for example by moving the field components into `src/components/`.

## Next Piece Proposed

- Connect "Log out" on `/dashboard` (`S4`) so it clears the `sabi_session` cookie and redirects to `/auth`.
