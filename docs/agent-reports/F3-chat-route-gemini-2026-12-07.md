# Agent Report: F3 /api/chat Route & Gemini GenAI SDK Integration

- **Feature ID**: `F3` (Course Q&A), `F4` (Checked sources & APA web format), `F10` (Confidence label), `F13` (Research tier routing), `Q11` (`Sources loading`), `Q12`/`Q14` (Privacy & opaque logging), `E6`/`E7`/`E16` (Edge cases)
- **Date**: 2026-12-07
- **Branches merged to `main`**:
  - Piece 1: `feat/F3-chat-pipeline-service` (4 files)
  - Piece 2: `feat/F3-chat-api-route` (5 files)

## Files Changed

### Piece 1 (`feat/F3-chat-pipeline-service`)
1. `src/server/ai-door.ts`: Added `streamGroundedAnswer` (`@google/genai` `ai.models.generateContentStream`) alongside `generateGroundedAnswer`, preserving Search grounding (`tools: [{ googleSearch: {} }]`), `searchEntryPointHtml`, and `Q12` PII stripping.
2. `src/server/rate-limit.ts`: Added `"chat"` (`30 / 15 min` per hashed IP) to `AUTH_RATE_LIMIT_POLICY`.
3. `src/server/chat.ts`: Built verified chat pipeline (`verifyAndFormatSources`, `formatApaSourceReference`, `classifyConfidenceLabel`, `runSabiChat`, `streamSabiChat`) enforcing `E6` (`Not sure`), `E7` (dropping dead URLs), `F4` redirect resolution, and `F10` confidence labels.
4. `tests/unit/F3-chat-service.test.ts`: Added 3 unit tests covering `E6`, `E7`, `F4`, `F10`, and `streamSabiChat`.

### Piece 2 (`feat/F3-chat-api-route`)
1. `src/app/api/chat/route.ts`: Created `POST /api/chat` with `sabi_session` authentication (`401`), `"chat"` IP rate limiting (`429` + `Retry-After`), Zod `2,000`-char validation (`400`), `"chat_question"` opaque activity logging (`Q14`), JSON response (`200` / `503`), and NDJSON streaming (`stream: true`).
2. `src/app/dashboard/chat-answer-panel.tsx`: Added `ChatResponseCard` and `requestChatStream` displaying streaming text, `"Sources loading"` (`Q11`), `F10` confidence chip, verified source links, and `"Retry"` recovery (`F3`).
3. `src/app/dashboard/dashboard-workspace.tsx`: Connected the `Ask` and `Research` composer directly to `POST /api/chat` and cleared conversation state on `+ New chat`.
4. `tests/unit/F3-chat-route.test.ts`: Added 4 route-level unit tests verifying `401`, `429`, `400`, `200` JSON + `"chat_question"` activity tracking, `200` NDJSON streaming, and `503` `E16` outage handling.
5. `docs/agent-reports/F3-chat-route-gemini-2026-12-07.md`: Saved agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (11 test files passed, 33 unit tests passed)
- `pnpm build`: **PASS** (`ƒ /api/chat` dynamic route built cleanly)
- `pnpm test:e2e`: **PASS** (48 passed across Chromium and Mobile Chrome)
- `git grep -n "gemini-" src`: Lists `src/config/ai.ts` only

## "Done when" Mapping Table

| Clause | Kind | Test File / Owner | Result |
| --- | --- | --- | --- |
| Unauthenticated `POST /api/chat` rejected with `401` (`Q3`, `Q13`) | Exact | `tests/unit/F3-chat-route.test.ts` | **Yes** |
| Question > `2,000` chars rejected with limit message (`F3`) | Exact | `tests/unit/F3-chat-route.test.ts` | **Yes** |
| `"chat"` IP rate limit enforces `429` + `Retry-After` | Exact | `tests/unit/F3-chat-route.test.ts` | **Yes** |
| Missing grounding returns `"Not sure"` and `0` sources (`E6`, `F10`) | Exact | `tests/unit/F3-chat-service.test.ts` | **Yes** |
| Dead URLs dropped; live redirects resolved and formatted in APA style (`E7`, `F4`) | Exact | `tests/unit/F3-chat-service.test.ts` | **Yes** |
| Streaming sends text deltas before final checked sources (`Q11`) | Exact | `tests/unit/F3-chat-service.test.ts`, `tests/unit/F3-chat-route.test.ts` | **Yes** |
| Provider outage returns `503` without charging Energy (`E16`, `Q13`) | Exact | `tests/unit/F3-chat-route.test.ts` | **Yes** |

## What Is Not Done

- Crossref / OpenAlex / DOAJ scholarly metadata enrichment (`F4`) and PostgreSQL chat history persistence (`F7`) / Energy deduction (`F6`).

