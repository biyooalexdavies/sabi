# Agent Report: S4 Dashboard Shell

- **Feature ID**: `S4` (Dashboard shell), `F3` (2,000-char question limit), `F6` (Daily Energy display), `F8` (Low-data mode toggle), `F13` (Research mode switch), `Q3` (Authenticated route guard), `Q8` (320 px–1440 px responsiveness)
- **Date**: 2026-12-05
- **Branches merged to `main`**:
  - Piece 1: `feat/S4-dashboard-auth-guard-shell` (4 files)
  - Piece 2: `feat/S4-dashboard-workspace-tests` (6 files + 1 CSS selector fix commit)

## Files Changed

### Piece 1 (`feat/S4-dashboard-auth-guard-shell`)
1. `src/app/dashboard/dashboard-state.ts`: Added `DASHBOARD_NAV_ITEMS`, `SAMPLE_STUDY_PROMPTS`, `MAX_QUESTION_CHARS` (`2000`), `FREE_DAILY_ENERGY` (`10`), `validateQuestionLength`, `getModeEnergyCost`, and `DashboardShellProvider` / `useDashboardShell`.
2. `src/app/dashboard/dashboard-shell.tsx`: Built the responsive black-and-white `S4` shell with mobile menu header, drawer backdrop and Escape-key close, sidebar navigation (`Ask Sabi`, `Research`, `History`, `Saved`, `Energy & Plan`, `Settings`), `+ New chat` reset, `Low-data` toggle, `Log out` revocation link, and Energy/Streak status bar.
3. `src/app/dashboard/layout.tsx`: Converted to a dynamic Server Component guarding `/dashboard` with `cookies()` and `verifyActiveSession(token, { trackActivity: true })`, redirecting unauthenticated requests to `/auth`.
4. `src/app/dashboard/dashboard.module.css`: Styled mobile-first `320px–1440px` layout using `tokens.css` (`#000000`/`#ffffff`), `44px` minimum tap targets (`Q7`), and `.shell[data-low-data="true"] *` transition disabling (`F8`).

### Piece 2 (`feat/S4-dashboard-workspace-tests`)
1. `src/app/dashboard/dashboard-workspace.tsx`: Replaced bracketed placeholder copy with study welcome heading, starter prompts, `Ask (1 Energy)` / `Research (3 Energy)` / `Photo (1 Energy)` controls, live `2,000`-character validation banner, honest shell status notices (zero invented answers/citations), and `History`/`Saved`/`Energy & Plan`/`Settings` section views.
2. `src/app/dashboard/page.tsx`: Wired `DashboardWorkspace` under `title: "Dashboard"`.
3. `tests/unit/S4-dashboard-shell.test.ts`: Added boundary tests (`2,000` vs `2,001` chars per `F3`, `10` daily Energy per `F6`, mode costs, nav sections).
4. `tests/e2e/S4-dashboard-shell.spec.ts`: Updated to 4 E2E tests verifying unauthenticated `/dashboard` -> `/auth` redirect, authenticated S4 shell rendering, interactive composer/toggles/`2,000`-char alert, and `320px` drawer + zero horizontal overflow, plus `test.afterAll` DB cleanup.
5. `tests/e2e/seo-head.spec.ts`: Signed up before asserting `"Dashboard | Sabi"` behind the new auth guard, with `test.afterAll` DB cleanup.
6. `docs/agent-reports/S4-dashboard-shell-2026-12-05.md`: Saved agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (7 test files passed, 20 unit tests passed)
- `pnpm test:e2e`: **PASS** (48 passed across Chromium and Mobile Chrome)
- `pnpm build`: **PASS** (Next.js production build succeeded)

## "Done when" Mapping Table

| Clause | Kind | Test File / Owner | Result |
| --- | --- | --- | --- |
| Unauthenticated requests to `/dashboard` redirect to `/auth` (`Q3` / `S4`) | Flow | `tests/e2e/S4-dashboard-shell.spec.ts` | **Yes** |
| Dashboard renders sidebar nav, `Sabi Home`, `+ New chat`, Energy/streak chips, and `Log out` (`S4`) | Flow | `tests/e2e/S4-dashboard-shell.spec.ts` | **Yes** |
| Typed question enforces `2,000`-character boundary (`2,000` ok, `2,001` error) (`F3`) | Exact & Flow | `tests/unit/S4-dashboard-shell.test.ts`, `tests/e2e/S4-dashboard-shell.spec.ts` | **Yes** |
| Daily free Energy defaults to `10`, Question = `1`, Research = `3`, Resets `00:00 WAT` (`F6`) | Exact | `tests/unit/S4-dashboard-shell.test.ts` | **Yes** |
| Low-data toggle switches text-only / no-transition mode (`F8`) | Flow | `tests/e2e/S4-dashboard-shell.spec.ts` | **Yes** |
| Mobile drawer collapses cleanly at `320px` width with zero overflow (`Q8`) | Flow | `tests/e2e/S4-dashboard-shell.spec.ts` | **Yes** |
| Accessibility, page budgets, and throttled speed release gates (`Q1`, `Q2`, `Q7`) | Environment | Needs the owner to run `/quality-gates` | **Pending owner** |

## What Is Not Done

- Live Gemini answer pipeline (`F3`), Research mode pipeline (`F13`), Chat history persistence (`F7`), and Photo malware scan upload (`F15`) are future feature pieces (`F3`–`F15`).

## Questions

- None.

## Next Piece Proposed

- `F2` Onboarding profile (`university`, `department`, `level` 100L–600L) or `F3` Course Q&A answer pipeline.

