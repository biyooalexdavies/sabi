# Agent Report: F3 DeepSeek SDK, /api/chat/deepseek Route & Chat Selector

- **Feature ID**: `F3` (Course Q&A), `PRD 4.2` (Second AI provider interface), `Q1` (`20s` answer timeout), `Q12` / `Q14` (Privacy & opaque logging), `Q13` / `E16` (Student-friendly errors, 0 Energy charged)
- **Date**: 2026-12-08
- **Branches merged to `main`**:
  - Piece 1: `feat/F3-deepseek-sdk` (`039fc10`, 6 files)
  - Piece 2: `feat/F3-deepseek-chat-ui` (5 files including this report)

## Files Changed

### Piece 1 (`feat/F3-deepseek-sdk`)
1. `package.json` & `pnpm-lock.yaml`: Added `openai` (`7.71.0`) for DeepSeek's OpenAI-compatible API (`baseURL: https://api.deepseek.com`).
2. `src/config/ai.ts`: Added `getDeepSeekConfig`, `requireDeepSeekApiKey`, and `getDeepSeekModelForTier` reading `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL_FLASH`, and `DEEPSEEK_MODEL_LONG` while leaving Gemini config helpers and forbidden-model guards unchanged.
3. `src/server/deepseek-door.ts`: Built single checked DeepSeek AI door (`buildApprovedDeepSeekPayload`, `runDeepSeekChat`, `streamDeepSeekChat`) with `Q1_COMPLETE_ANSWER_TIMEOUT_MS`, `Q12` PII stripping, `Q14` identifier-only logging, `long` -> `flash` fallback, and Sabi structured paragraph/heading formatting cleanup.
4. `src/app/api/chat/deepseek/route.ts`: Created `POST /api/chat/deepseek` enforcing `sabi_session` auth (`401`), `"chat"` rate limiting (`429`), Zod `2,000`-character validation (`400`), `"chat_question"` activity logging, JSON responses (`200` / `503`), and NDJSON streaming (`stream: true`).
5. `tests/unit/F3-deepseek.test.ts`: Added 4 unit tests covering DeepSeek config resolution, `Q12`/`Q14` PII & log protection, `research` -> `flash` fallback, streaming, `E16` outage handling, and `POST /api/chat/deepseek`.

### Piece 2 (`feat/F3-deepseek-chat-ui`)
1. `src/app/dashboard/dashboard-state.ts`: Added `AiProvider` (`"gemini" | "deepseek"`) and `getChatApiEndpoint`.
2. `src/app/dashboard/chat-answer-panel.tsx`: Updated `requestChatStream` to target `/api/chat` when `"gemini"` (default) or `/api/chat/deepseek` when `"deepseek"`.
3. `src/app/dashboard/dashboard-workspace.tsx`: Added `ProviderSelectorGroup` (`Gemini` / `DeepSeek` buttons, defaulting to `Gemini`) in `ChatComposerBar`.
4. `tests/unit/S4-dashboard-shell.test.ts`: Added test asserting `getChatApiEndpoint("gemini")` and `getChatApiEndpoint("deepseek")`.
5. `docs/agent-reports/F3-deepseek-integration-2026-12-08.md`: Saved this report.

## Outgoing Data Packages (`package.json`, `privacy-and-age-guards`)
- `openai`: Connects to `DEEPSEEK_BASE_URL` (`https://api.deepseek.com`) exclusively through `src/server/deepseek-door.ts`.
- Existing Gemini (`@google/genai`), Postgres (`pg`), and Nodemailer (`nodemailer`) integrations remain unchanged.

## Commands Run and Results
- `pnpm format:check`: **PASS** (`All matched files use Prettier code style!`)
- `pnpm lint`: **PASS** (`✔ No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 13 passed (13)`, `Tests 42 passed (42)`)
- `pnpm build`: **PASS** (`✓ Generating static pages (11/11)`, built `ƒ /api/chat/deepseek` alongside `ƒ /api/chat`)
- `git diff 23a4d72 -- src/server/ai-door.ts src/server/chat.ts src/app/api/chat/route.ts src/app/dashboard/format-chat-blocks.ts`: **PASS** (empty diff — Gemini pipeline unchanged)

## "Done when" Mapping Table

| Clause | Kind | Test File / Owner | Result |
| --- | --- | --- | --- |
| Question up to 2,000 chars gets JSON/streamed DeepSeek reply (`F3`) | Exact | `tests/unit/F3-deepseek.test.ts` | **Yes** |
| Question > 2,000 chars returns `400` stating limit (`F3`) | Exact | `tests/unit/F3-deepseek.test.ts` | **Yes** |
| Unauthenticated request returns `401` (`Q3`, `Q13`) | Exact | `tests/unit/F3-deepseek.test.ts` | **Yes** |
| Missing key / outage returns safe `E16` error with 0 Energy charge (`E16`, `Q13`) | Exact | `tests/unit/F3-deepseek.test.ts` | **Yes** |
| Planted PII stripped from outgoing DeepSeek payload and logs (`Q12`, `Q14`) | Exact | `tests/unit/F3-deepseek.test.ts` | **Yes** |
| Dashboard provider switch routes Gemini to `/api/chat` and DeepSeek to `/api/chat/deepseek` (`F3`) | Exact | `tests/unit/S4-dashboard-shell.test.ts` | **Yes** |
| Real-network latency / low-data / E2E Playwright UI check (`F3`, `Q1`, `Q8`) | Environment / Flow | Owner (`/quality-gates`, `pnpm test:e2e`) | Not run in this task |

## What Is Not Done
- Playwright E2E and throttled-network (`1 Mbps`) verification (`pnpm test:e2e`, `/quality-gates`).
- Grounded scholarly search / APA verification (`F4`) on DeepSeek responses (currently returns `"Not sure"` and `0` sources per `E6` since DeepSeek does not use Google Search grounding).

## Questions
- None blocking; confirm via live chat on `/dashboard` with `DeepSeek` selected whether your DeepSeek account uses `deepseek-flash` / `deepseek-v4-pro` (as configured in `.env`) or requires `deepseek-chat` / `deepseek-reasoner`.

## Next Piece Proposed
- Run `pnpm test:e2e` and manually verify a live DeepSeek prompt on `/dashboard` (after signing in) to confirm live API streaming and formatting end-to-end.
