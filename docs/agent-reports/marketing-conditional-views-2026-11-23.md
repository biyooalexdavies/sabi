# Agent Report: Marketing Views Conditional Rendering

- **Piece ID / Target**: Single-route (`/`) conditional rendering for marketing views (Pricing, Testimonials, About, FAQ) and removal of standalone marketing pages
- **Date**: 2026-11-23
- **Branches**: `chore/scaffold-marketing-conditional-views` & `chore/scaffold-remove-marketing-routes` (merged to `main`)

## Summary
Re-architected the marketing views so that clicking **Pricing**, **Testimonials**, **About**, or **FAQ** conditionally renders its respective section in the UI on the homepage (`/`) rather than navigating to standalone pages. The browser address bar remains strictly at the root URL (`/`) at all times. Clicking the brand wordmark (**Sabi**) returns to the hero view. Removed the 4 standalone page files (`/pricing`, `/testimonials`, `/about`, `/faq`).

## Files Changed
Split into two pieces strictly obeying the $\le 6$ files per piece rule:
### Piece 1: Conditional View Architecture & Tests (5 files):
1. `src/components/marketing-header.tsx`: Added view selection handlers for marketing navigation buttons and wordmark.
2. `src/app/page.tsx`: Added stateful conditional rendering for `hero`, `pricing`, `testimonials`, `about`, and `faq` views with React 19 title hoisting.
3. `tests/e2e/marketing-home.spec.ts`: Updated navigation control assertions.
4. `tests/e2e/marketing-pages.spec.ts`: Updated 4 Playwright E2E tests verifying conditional rendering and URL preservation at `/` upon clicking nav items.
5. `tests/e2e/seo-head.spec.ts`: Updated dynamic title tests for remaining standalone routes.

### Piece 2: Standalone Marketing Routes Removal (4 files deleted):
1. `src/app/pricing/page.tsx` (deleted)
2. `src/app/testimonials/page.tsx` (deleted)
3. `src/app/about/page.tsx` (deleted)
4. `src/app/faq/page.tsx` (deleted)

## Commands Run & Status
- `pnpm format`: PASS
- `pnpm format:check`: PASS (0 formatting violations)
- `pnpm lint`: PASS (0 ESLint warnings or errors)
- `pnpm typecheck`: PASS (0 TypeScript errors)
- `pnpm test`: PASS (1 unit test passed)
- `pnpm test:e2e`: PASS (All 36 Playwright E2E tests passed across Desktop and Mobile viewports)
- `pnpm build`: PASS (Optimized production build generated 9 static pages cleanly: `/`, `/_not-found`, `/dashboard`, `/forgot-password`, `/login`, `/reset-password`, `/signup`)

## "Done when" Checklist
- [x] No individual pages for pricing, testimonials, about, and FAQ: YES (deleted)
- [x] Conditional rendering on the homepage UI when user clicks navigation links: YES
- [x] Root URL (`/`) is preserved and displayed at all times when switching marketing views: YES
- [x] At most 6 files modified/deleted per piece: YES (Piece 1: 5 files, Piece 2: 4 files)
- [x] Under 5 tests per test file: YES (4 tests in `marketing-pages.spec.ts`, 3 in `marketing-home.spec.ts`, 4 in `seo-head.spec.ts`)
- [x] All 36 E2E tests pass on both desktop and mobile viewports: YES
- [x] Zero `any`, zero `console.log`: YES
- [x] `AGENTS.md` remains under 150 lines: YES (145 lines)

## What is Not Done
- Real feature logic (forms and auth actions remain inert per scaffold specification).

## Questions / Notes for Owner
- None at this time.

## Next Piece Proposed
- Ready for full feature development starting with F1 (Sign-up, login, and auth logic).
