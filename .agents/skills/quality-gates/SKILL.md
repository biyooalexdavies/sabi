---
name: quality-gates
description: "Use When the owner types /quality-gates or names it, to run release checks for speed, page size, accessibility, and screen widths, including low-data mode. Manual skill: never load it on your own. Keywords: Playwright, Lighthouse CI, axe. Covers src/app/, src/components/, tests/e2e/."
---
# Quality Gates (Manual)
Load When: Manual only. The owner types /quality-gates or names it, normally before a release or after a screen changes.
Skip When: the owner has not asked; the task is feature tests (done-when-tests), data and age checks (privacy-and-age-guards), or AI behavior (ai-behavior-evals).

## Purpose
Make the PRD quality rules produce pass or fail results by setting the checks up once and running them against the built app.

## Steps
1. Read in the PRD: Q1, Q2, Q7, Q8, Q11, F8. Ask the owner for the number of runs for timing checks (suggest 20) and the CPU slowdown rate (suggest 4). Mark both TODO-confirm.
2. Import Q1 and Q11 from `src/server/limits.ts`. Keep the test-only limits (Q2, Q7, Q8) in `tests/e2e/limits.ts`, each citing its PRD ID (issue I16).
3. Run `pnpm build` first. All checks run on the built app, never on the dev server.
4. Speed helper in `tests/e2e/`: for Playwright checks, apply the slow connection from Q1 and the CPU slowdown through a Chromium DevTools session (`Network.emulateNetworkConditions` and `Emulation.setCPUThrottlingRate`). Chromium only (issue I13).
5. Speed: measure time to first words and time until all citations finish. By default use a stub AI provider: it costs nothing and measures only the app's own delay. A live run calls Gemini and spends money; get the owner's approval with the call count before it (AGENTS 4.2; issue I1). Label each result "stub" or "live". Report the share of runs inside the limit, not the average.
6. Page size, first visit: set Lighthouse CI assertions of the form `resource-summary:<type>:size` from the constants file. Lighthouse CI uses its own browser, not the helper (issue I12). Confirm whether its size unit is bytes or kilobytes by one deliberate failure. Keep its config file at the repository root (AGENTS 2.3).
7. Page size, returning visit: in Playwright load the page twice in one browser context and add up the response sizes of the second load. Wire steps 6 and 7 into `pnpm test:budget`.
8. Accessibility: add `@axe-core/playwright` (the owner approved axe in AGENTS 2.1; confirm the package with the package manager). Visit every screen that exists in the build in each state: empty, loading, error, out of Energy. Skip a screen whose feature waits on an open question, and run it again once built (issue I14). Use the WCAG tags that match Q7 (confirm tag names for the installed version). Run it as `pnpm test:a11y`.
9. State in the report that the automated scan finds only part of the problems in Q7, and ask the owner for a keyboard and screen-reader pass by hand (issue I20).
10. Keyboard: tab through the main flow with no mouse; assert every control gets focus in visual order and nothing traps focus.
11. Widths: run each main flow (J IDs in PRD 3.4) at the narrowest and widest widths from Q8. Assert no sideways scroll (`scrollWidth` not larger than `clientWidth`) and tap targets that meet Q7, using bounding boxes.
12. Low-data mode: repeat steps 6 to 11 with the mode on. Prove images and web fonts are absent from the list of requests by type. Prove no animations in the page: after each main-flow step, `document.getAnimations()` is empty and no element has a non-zero computed `animation-duration` or `transition-duration` (issue I3; needs a real run to confirm).
13. Report per AGENTS 5.4 with a table: rule ID, scenario, measured, limit, result, run count, stub or live, screenshot path. Say the results are emulated and ask the owner to run the main flow once on a real low-end phone.
14. When a check fails, never raise its limit. Report the cause (largest files, slowest call, failing element). Limit changes belong to the owner through the PRD.

## Done checklist
- [ ] `src/server/limits.ts` supplies Q1 and Q11, and `tests/e2e/limits.ts` cites PRD IDs only. (command: search)
- [ ] Checks ran on the production build. (observation)
- [ ] Results exist for standard mode and low-data mode, each marked stub or live. (observation)
- [ ] `pnpm test:a11y` and `pnpm test:budget` exit 0 on a pass and non-zero after one deliberate failure. (command)
- [ ] Every row of the report table is filled in. (observation)
- [ ] The owner has been asked for the hand pass and the real-phone pass. (owner decision)

## Example
Check Q2, first visit, low-data mode on: Lighthouse CI loads the built home screen, reads transferred bytes, compares them with the constant, and writes one row to the report: measured, limit, pass or fail. After one deliberate failure the command exits non-zero.