# Agent Report: F3 Shared System Prompt Across Gemini and DeepSeek

- **Feature ID**: `F3` (Course Q&A), `Q6` (600-word explanation ceiling), `Q12` (PII stripping parity)
- **Date**: 2026-12-09
- **Branch merged to `main`**: `chore/F3-shared-system-prompt` (4 files including this report)

## Files Changed
1. `src/server/ai-door.ts`: Exported `buildSystemInstruction` so all AI answer providers share one system prompt function.
2. `src/server/deepseek-door.ts`: Removed the duplicate `buildDeepSeekSystemPrompt` and imported `buildSystemInstruction` from `@/server/ai-door` inside `buildApprovedDeepSeekPayload`.
3. `tests/unit/F3-deepseek.test.ts`: Added parity assertion proving `buildApprovedGeminiPayload` and `buildApprovedDeepSeekPayload` produce identical system prompts and user content.
4. `docs/agent-reports/F3-shared-system-prompt-2026-12-09.md`: Saved this report.

## Commands Run and Results
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`✔ No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 15 passed (15)`, `Tests 52 passed (52)`)
- `pnpm build`: **PASS** (`✓ Generating static pages (12/12)`)

## "Done when" Mapping Table

| Clause | Kind | Test File | Result |
| --- | --- | --- | --- |
| Gemini and DeepSeek receive the exact same system prompt and sanitized user content | Exact | `tests/unit/F3-deepseek.test.ts` | **Yes** |
| Existing Gemini, DeepSeek, routing, and classifier tests stay green | Exact | `tests/unit/*.test.ts` | **Yes** |

## What Is Not Done
- None.

## Questions
- None.

## Next Piece Proposed
- Ready for your next task or live testing in `/dashboard`.
