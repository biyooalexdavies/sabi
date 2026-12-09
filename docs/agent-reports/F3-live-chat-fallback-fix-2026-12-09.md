# Agent Report: F3 Live Chat Timeout, Flash-Lite Fallback & Auto Cross-Provider Recovery

- **Feature ID**: `F3` (Course Q&A), `Q1` (`5s` first-word / `20s` answer target), `K12` / `E16` / `E19` (Fallback across models and providers without charging Energy)
- **Date**: 2026-12-09
- **Branch merged to `main`**: `fix/F3-live-chat-fallback` (6 files including this report)

## Root Causes Found
1. Google Search grounding on `gemini-3.6-flash` returned `429 RESOURCE_EXHAUSTED` in ~`1s`, while ungrounded `gemini-3.6-flash` stalled `> 25s` before first token on `"What is osmosis?"`, causing `Q1_COMPLETE_ANSWER_TIMEOUT_MS` (`20s`) to abort with zero fallback to `gemini-3.1-flash-lite`.
2. Setting `httpOptions.timeout < 10000` (`2000ms` / `7000ms`) caused Google's `@google/genai` SDK to send an `X-Server-Timeout` header rejected with `400 INVALID_ARGUMENT ("Minimum allowed deadline is 10s")`.
3. `DEEPSEEK_API_KEY` currently returns `402 Insufficient Balance`, causing complex `Auto` questions routed to DeepSeek to fail instead of failing over to Gemini.

## Files Changed
1. `src/server/limits.ts`: Added `Q1_ATTEMPT_TIMEOUT_MS = 7000` for client-side non-final attempt cancellation.
2. `src/server/ai-classifier.ts`: Enabled `ThinkingLevel.MINIMAL` (~`1.06s` live classification), kept `httpOptions.timeout` at `Q1_COMPLETE_ANSWER_TIMEOUT_MS` (`20s`), and enforced client-side `AbortSignal.timeout(Q1_CLASSIFIER_TIMEOUT_MS)`.
3. `src/server/ai-door.ts`: Kept `httpOptions.timeout` at `20s`, attached client-side `AbortSignal.timeout(Q1_ATTEMPT_TIMEOUT_MS)` to intermediate attempts, and added `gemini-3.1-flash-lite` (`ThinkingLevel.MINIMAL`) as fast final fallback in `buildAttemptPlan` (keeping total file length under `300` lines).
4. `src/server/chat-router.ts`: Added `auto`-mode cross-provider fallback (`DeepSeek <-> Gemini`) before any tokens stream when the primary routed provider fails (`402`/outage), updating `"routed"` metadata cleanly.
5. `tests/unit/F3-routing.test.ts`: Added test verifying `auto`-mode fallback (`DeepSeek -> Gemini`) and confirming manual `routingMode: "deepseek"` never falls back silently.
6. `docs/agent-reports/F3-live-chat-fallback-fix-2026-12-09.md`: Saved this report.

## Commands Run and Results
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`✔ No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 15 passed (15)`, `Tests 52 passed (52)`)
- `pnpm build`: **PASS** (`✓ Generating static pages (12/12)`)
- Live `POST /api/chat/auto` verification against local `next start` (`-p 3199`):
  - `"What is osmosis?"` -> **PASS** (`DONE: true`, `ERR: null`, streamed `# Understanding Osmosis ...`)
  - `"Compare mitosis and meiosis."` -> **PASS** (`classifiedBy: "ai"`, `gemini-3.1-flash-lite` -> `deepseek-v4-pro` -> `Gemini fallback`, `DONE: true`, `ERR: null`, streamed `# Comparison of Mitosis and Meiosis ...`)

## "Done when" Mapping Table

| Clause | Kind | Test File / Verification | Result |
| --- | --- | --- | --- |
| Google SDK calls comply with `>=10s` server deadline while preserving fast client abort (`Q1`) | Exact | Live `/api/chat/auto` probe, `tests/unit/F3-classifier.test.ts` | **Yes** |
| Failed `gemini-3.6-flash` Search/slow plain attempt falls back to `gemini-3.1-flash-lite` (`E16`, `K12`) | Exact | Live `"What is osmosis?"` probe, `tests/unit/F3-ai-door.test.ts` | **Yes** |
| `Auto` mode falls back across providers if DeepSeek (`402`) or primary fails pre-stream (`F3`, `PRD 4.2`) | Exact | `tests/unit/F3-routing.test.ts`, Live `"Compare mitosis and meiosis."` probe | **Yes** |

## What Is Not Done
- Top up DeepSeek API credits (`https://platform.deepseek.com`) so complex prompts stay on DeepSeek without failing over (`402 Insufficient Balance`).
- Restart your already-running local `pnpm dev` process on port `3000` if needed so it picks up the new compiled server modules cleanly.

## Questions
- None blocking.

## Next Piece Proposed
- Top up DeepSeek API balance if you want live DeepSeek answers directly without falling back to Gemini, then test `"What is osmosis?"` and a complex prompt in `/dashboard`.

