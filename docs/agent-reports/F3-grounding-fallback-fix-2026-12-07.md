# Agent Report: F3 Gemini Grounding Quota Fallback & Timeout Fix

- **Feature ID**: `F3` (Course Q&A), `F13` (Research fallback), `Q1`/`K12`/`E6`/`E19` (Fast timeout, model fallback, ungrounded `Not sure`)
- **Date**: 2026-12-07
- **Branch merged to `main`**: `fix/F3-gemini-grounding-fallback-timeout` (4 files)

## Root Cause Found

1. Google AI Studio's free-tier `GEMINI_API_KEY` returned `429 RESOURCE_EXHAUSTED` when `tools: [{ googleSearch: {} }]` was attached, while `gemini-3.8-flash` (`long`) returned `503` high-demand overload.
2. `@google/genai`'s default `retryOptions.attempts` (`5` retries with exponential backoff up to `60s`) stalled failed requests before any fallback ran, and Next.js dev without `serverExternalPackages: ["@google/genai"]` spent `22.5s` cold-bundling `687` modules.

## Files Changed

1. `next.config.ts`: Added `serverExternalPackages: ["@google/genai"]` so dev/runtime loads `@google/genai` directly without webpack bundling delays.
2. `src/server/ai-door.ts`: Configured `httpOptions: { timeout: Q1_COMPLETE_ANSWER_TIMEOUT_MS, retryOptions: { attempts: 1 } }`, and added ordered fallback (`long` Search -> `flash` Search -> `flash` ungrounded) so `chat.ts` delivers streamed answers immediately and labels ungrounded replies `"Not sure"` (`E6`) instead of failing.
3. `tests/unit/F3-ai-door.test.ts`: Added test verifying `long` overload / Search `429` falls back to plain `flash` with `sources: []` (`E6`, `K12`).
4. `docs/agent-reports/F3-grounding-fallback-fix-2026-12-07.md`: Saved agent report.

## Commands Run and Results

- Live `/api/chat` probe against `next dev` (`Stream` and `JSON`): **PASS** (`200 OK`, real streamed study answer + `confidenceLabel: "Not sure"`, `sources: []`)
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`0` errors)
- `pnpm test`: **PASS** (11 test files passed, 34 unit tests passed)
- `pnpm test:e2e`: **PASS** (48 passed across Chromium and Mobile Chrome)
- `pnpm build`: **PASS**

## Note for Search Grounding (`F4`)

- Whenever billing / Search grounding quota is enabled on your Google AI Studio project, Sabi automatically uses `tools: [{ googleSearch: {} }]` first with zero code changes needed.

