# Agent Report: F3 Smart Complexity Routing (Complex -> DeepSeek, Easy -> Gemini)

- **Feature ID**: `F3` (Course Q&A), `PRD 4.2` (Multi-provider model routing), `Q12` / `Q14` (Privacy & logging), `Q13` / `E16` (Safe error recovery)
- **Date**: 2026-12-08
- **Branches merged to `main`**:
  - Piece 1: `feat/F3-model-routing-backend` (`aa95616`, 5 files)
  - Piece 2: `feat/F3-model-routing-ui` (5 files including this report)

## Files Changed

### Piece 1 (`feat/F3-model-routing-backend`)
1. `src/config/ai.ts`: Added `AiProviderId`, `RoutingMode` (`"auto" | "gemini" | "deepseek"`), `QuestionComplexity` (`"easy" | "complex"`), `EASY_QUESTION_MAX_WORDS` (`30`), `classifyQuestionComplexity`, and `resolveAiRoute` routing complex questions to DeepSeek (`deepseek-v4-pro`) and easy questions to Gemini (`gemini-3.6-flash`), plus manual overrides.
2. `src/server/deepseek-door.ts`: Added optional `tierOverride` support in `buildApprovedDeepSeekPayload`, `runDeepSeekChat`, and `streamDeepSeekChat` so complex Ask questions run on DeepSeek's stronger `long` tier with automatic `flash` fallback.
3. `src/server/chat-router.ts`: Built unified `runRoutedChat` and `streamRoutedChat` (`"routed"` -> `"delta"` -> `"done"` frames) delegating complex questions to DeepSeek and easy questions to Gemini.
4. `src/app/api/chat/auto/route.ts`: Created `POST /api/chat/auto` with `sabi_session` auth (`401`), `"chat"` rate limit (`429`), Zod `2,000`-character + `routingMode` validation (`400`), activity recording, JSON response, and NDJSON streaming.
5. `tests/unit/F3-routing.test.ts`: Added 4 unit tests verifying `30` vs `31`-word complexity boundaries, `research` mode, multi-part/analytical cues, manual overrides, `runRoutedChat`, `streamRoutedChat`, and `POST /api/chat/auto`.

### Piece 2 (`feat/F3-model-routing-ui`)
1. `src/app/dashboard/dashboard-state.ts`: Updated `AiProvider` to `RoutingMode` (`"auto" | "gemini" | "deepseek"`), updated `getChatApiEndpoint` (`"/api/chat/auto"`, `"/api/chat"`, `"/api/chat/deepseek"`), and added `previewRouteDecision` and `formatRouteLabel`.
2. `src/app/dashboard/chat-answer-panel.tsx`: Added live routing metadata (`routeProvider`, `routeComplexity`, `routeModel`, `routeReason`), `"routed"` frame handling, `/api/chat/auto` default endpoint, and an answer-card route chip + reason caption.
3. `src/app/dashboard/dashboard-workspace.tsx`: Defaulted dashboard routing to `Auto (Smart)` (`"auto"`) alongside manual `Gemini` and `DeepSeek` buttons, and added a live `Route: ...` preview in the composer bar.
4. `tests/unit/S4-dashboard-shell.test.ts`: Added assertions for `/api/chat/auto`, `Easy -> Gemini`, and `Complex -> DeepSeek` UI route labels.
5. `docs/agent-reports/F3-model-routing-2026-12-08.md`: Saved this report.

## Commands Run and Results
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`✔ No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 14 passed (14)`, `Tests 46 passed (46)`)
- `pnpm build`: **PASS** (`✓ Generating static pages (12/12)`, built `ƒ /api/chat/auto`, `ƒ /api/chat`, `ƒ /api/chat/deepseek`)

## "Done when" Mapping Table

| Clause | Kind | Test File / Owner | Result |
| --- | --- | --- | --- |
| Easy questions (`<=30` words, single Ask topic) route to Gemini `flash` (`F3`, `PRD 4.2`) | Exact | `tests/unit/F3-routing.test.ts`, `tests/unit/S4-dashboard-shell.test.ts` | **Yes** |
| Complex questions (`>30` words, multi-part, analytical cues, or `Research`) route to DeepSeek `long` (`F3`) | Exact | `tests/unit/F3-routing.test.ts`, `tests/unit/S4-dashboard-shell.test.ts` | **Yes** |
| Manual `Gemini` / `DeepSeek` overrides work alongside `Auto (Smart)` (`F3`) | Exact | `tests/unit/F3-routing.test.ts`, `tests/unit/S4-dashboard-shell.test.ts` | **Yes** |
| `POST /api/chat/auto` enforces auth (`401`), `2,000`-char guard (`400`), JSON (`200`), and `"routed"` NDJSON streaming (`F3`) | Exact | `tests/unit/F3-routing.test.ts` | **Yes** |
| Live composer preview and answer-card badge reflect routed provider/model in UI (`F3`) | Exact / Flow | `tests/unit/S4-dashboard-shell.test.ts` (unit), E2E owner (`pnpm test:e2e`) | Unit: **Yes**; E2E not run |

## What Is Not Done
- Playwright E2E run (`pnpm test:e2e`) to visually verify `320px` wrapping and live `Auto (Smart)` UI interactions in headless Chromium/Mobile Chrome.
- PRD 5.3 `OQ4` / issue `I19` owner sign-off on whether the 30-word + analytical-cue complexity heuristic should be tuned further after testing 200 curriculum questions.

## Questions
- None blocking.

## Next Piece Proposed
- Run `pnpm test:e2e` against the local dev/PostgreSQL server to verify the updated dashboard composer (`Auto (Smart)` + `Route:` preview) across desktop and `320px` mobile viewports.
