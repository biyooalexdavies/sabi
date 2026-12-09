# Agent Report: F3 Gemini 3.1 Flash-Lite Classifier Routing

- **Feature ID**: `F3` (Course Q&A), `PRD 4.2` (Flash-Lite tier routing / second AI provider), `Q1` (`5s` first-word latency target), `Q12` / `Q14` (Privacy & opaque logging)
- **Date**: 2026-12-09
- **Branches merged to `main`**:
  - Piece 1: `feat/F3-gemini-classifier` (`8910285`, 6 files)
  - Piece 2: `feat/F3-gemini-classifier-ui` (5 files including this report)

## Files Changed

### Environment (untracked)
- `.env`: Added `GEMINI_MODEL_CLASSIFIER="gemini-3.1-flash-lite"` under Gemini API configuration.

### Piece 1 (`feat/F3-gemini-classifier`)
1. `.env.example`: Added `GEMINI_MODEL_CLASSIFIER=` empty template key.
2. `src/config/ai.ts`: Added `DEFAULT_CLASSIFIER_MODEL` (`"gemini-3.1-flash-lite"`), `GEMINI_MODEL_CLASSIFIER` schema parsing, and `getClassifierModelId` enforcing `PRD 4.2` model guards.
3. `src/server/limits.ts`: Added `Q1_CLASSIFIER_TIMEOUT_MS = 2000` to protect `Q1`'s 5-second first-word target.
4. `src/server/ai-classifier.ts`: Built `buildApprovedClassifierPayload` and `resolveRouteWithAiClassifier` calling `@google/genai` (`gemini-3.1-flash-lite`) with JSON schema output (`easy` -> Gemini `flash`, `complex` -> DeepSeek `long`), `Q12` PII scrubbing, bypass for `Research` / manual modes, and automatic fallback to rule-based routing on timeout/outage/invalid JSON.
5. `src/server/chat-router.ts`: Wired `resolveRouteWithAiClassifier` into `runRoutedChat` and `streamRoutedChat`, exposing `classifiedBy` (`"ai" | "rule" | "manual"`) and `classifierModel` on JSON results and `"routed"` / `"done"` NDJSON frames.
6. `tests/unit/F3-classifier.test.ts`: Added 5 unit tests covering `GEMINI_MODEL_CLASSIFIER` validation, `Q12` PII redaction, semantic easy/complex routing, `Research` bypass, outage/malformed-JSON fallback, and router metadata emission.

### Piece 2 (`feat/F3-gemini-classifier-ui`)
1. `src/app/dashboard/dashboard-state.ts`: Added `formatClassifierMeta` formatting `"Classified by <model>: <reason>"` vs `"Fallback rule: <reason>"`.
2. `src/app/dashboard/chat-answer-panel.tsx`: Added `classifiedBy` and `classifierModel` handling to `ChatExchangeState` / `ParsedChatFrame`, displaying `"Classifying difficulty with gemini-3.1-flash-lite..."` until the server `"routed"` frame arrives, followed by the routed chip and classification origin.
3. `src/app/dashboard/dashboard-workspace.tsx`: Updated `Auto (Smart)` Ask mode to defer final route attribution to the server classifier (`Classifier: gemini-3.1-flash-lite`) while retaining instant route status in `Research` and manual modes.
4. `tests/unit/S4-dashboard-shell.test.ts`: Added assertions for `formatClassifierMeta`.
5. `docs/agent-reports/F3-gemini-classifier-routing-2026-12-09.md`: Saved this report.

## Commands Run and Results
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`✔ No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 15 passed (15)`, `Tests 51 passed (51)`)
- `pnpm build`: **PASS** (`✓ Generating static pages (12/12)`, built `ƒ /api/chat/auto`, `ƒ /api/chat`, `ƒ /api/chat/deepseek`)

## "Done when" Mapping Table

| Clause | Kind | Test File / Owner | Result |
| --- | --- | --- | --- |
| `GEMINI_MODEL_CLASSIFIER` defaults to `gemini-3.1-flash-lite` and blocks forbidden `PRD 4.2` IDs | Exact | `tests/unit/F3-classifier.test.ts` | **Yes** |
| Classifier strips inline PII (`email`, `phone`) before calling Gemini (`Q12`) | Exact | `tests/unit/F3-classifier.test.ts` | **Yes** |
| Semantic `gemini-3.1-flash-lite` verdict routes `"easy"` -> Gemini `flash` and `"complex"` -> DeepSeek `long` (`F3`) | Exact | `tests/unit/F3-classifier.test.ts` | **Yes** |
| `Research` mode / manual modes skip classifier; timeout/outage falls back safely (`F3`, `Q1`) | Exact | `tests/unit/F3-classifier.test.ts` | **Yes** |
| UI displays classifier status while classifying and `"Classified by ..."` origin badge (`F3`) | Exact | `tests/unit/S4-dashboard-shell.test.ts` | **Yes** |

## What Is Not Done
- Playwright E2E verification (`pnpm test:e2e`) and live manual test with `Auto (Smart)` in `/dashboard` against live Gemini + DeepSeek APIs.

## Questions
- None blocking.

## Next Piece Proposed
- Open `/dashboard` locally with `pnpm dev`, ask both a simple and a complex study question under `Auto (Smart)`, and confirm live `gemini-3.1-flash-lite` classification badges and streaming answers.
