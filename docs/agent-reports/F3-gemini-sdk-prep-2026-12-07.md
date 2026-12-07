# Agent Report: F3 Gemini SDK Installation & AI Door Preparation

- **Feature ID**: `F3` (Course Q&A preparation), `F13` (Research tier routing), `Q12` (AI data privacy), `Q13` (Student-friendly errors), `Q14` (Opaque logging)
- **Date**: 2026-12-07
- **Branches merged to `main`**:
  - Piece 1: `feat/F3-gemini-sdk-and-config` (5 files)
  - Piece 2: `feat/F3-gemini-ai-door` (4 files)

## External Service Packages Inventory (`privacy-and-age-guards` Step 2)

| Package (`package.json`) | External Service | Door |
| --- | --- | --- |
| `@google/genai` (`^3.7.0`) | Google Gemini API | `src/server/ai-door.ts` (`generateGroundedAnswer`) |
| `nodemailer` (`^10.6.2`) | Configured SMTP host | `src/server/mailer.ts` (`dispatchMail`) |
| `@prisma/client` / `@prisma/adapter-pg` / `pg` | PostgreSQL (`DATABASE_URL`) | `src/server/db.ts`, `src/server/auth-store.ts`, `src/server/rate-limit.ts` |

## Files Changed

### Piece 1 (`feat/F3-gemini-sdk-and-config`)
1. `package.json`: Added `@google/genai` (`^3.7.0`).
2. `pnpm-lock.yaml`: Locked `@google/genai@3.7.0`.
3. `src/config/ai.ts`: Centralized Gemini API configuration and model IDs (`GEMINI_MODEL_FLASH="gemini-3.6-flash"`, `GEMINI_MODEL_LONG="gemini-3.8-flash"`), rejecting forbidden `gemini-2.5-*` or Pro preview models (`PRD 4.2`).
4. `src/server/limits.ts`: Defined named PRD numeric limits (`Q1`, `Q6`, `Q11`, `F3`, `F6`, `F9`, `F13`, `PRD 4.2`) for `answer-pipeline` and `quality-gates`.
5. `tests/unit/F3-ai-config.test.ts`: Added 3 unit tests covering env parsing, tier routing, missing API key errors (`Q13`), forbidden model guards (`PRD 4.2`), and PRD constants.

### Piece 2 (`feat/F3-gemini-ai-door`)
1. `src/server/logger.ts`: Added `"ai.requested"` and `"ai.failed"` opaque log events (`Q14`).
2. `src/server/ai-door.ts`: Built the single checked AI Door (`validateAiDoorInput` with Zod, `stripContactDetails` `TODO-confirm (issue I6)`, `buildApprovedGeminiPayload` allow-list dropping all student PII, and `generateGroundedAnswer` using `@google/genai` `GoogleGenAI` with Google Search grounding + `Q13`/`E16` error handling).
3. `tests/unit/F3-ai-door.test.ts`: Added 3 planted-value, routing, grounding extraction, and `Q13`/`E16` error tests.
4. `docs/agent-reports/F3-gemini-sdk-prep-2026-12-07.md`: Saved agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (0 TypeScript errors)
- `pnpm test`: **PASS** (9 test files passed, 26 unit tests passed)
- `pnpm build`: **PASS** (Next.js production build succeeded)
- `git grep -n "gemini-" src`: Lists `src/config/ai.ts` only

## "Done when" Mapping Table

| Clause | Kind | Test File / Owner | Result |
| --- | --- | --- | --- |
| Model names isolated to `src/config/ai.ts` only (`AGENTS 3.1`) | Command | `git grep -n "gemini-" src` | **Yes** |
| All PRD numeric limits named in `src/server/limits.ts` | Exact | `tests/unit/F3-ai-config.test.ts` | **Yes** |
| Outgoing AI request drops student PII (`Q12`) and strips inline email/phone (`TODO-confirm`) | Exact | `tests/unit/F3-ai-door.test.ts` | **Yes** |
| `Q14` logs record opaque `userId` only (`0` planted values leaked) | Exact | `tests/unit/F3-ai-door.test.ts` | **Yes** |
| Provider outage returns `Q13` message (`E16`) without stack trace | Exact | `tests/unit/F3-ai-door.test.ts` | **Yes** |
| `TODO-confirm`: Permanent decision on in-question email/phone stripping (`issue I6`) | Owner decision | Owner (Biyoo) | **Pending owner** |

## Proposed `AGENTS.md` Update (`AGENTS.md 5.5` — awaiting your go)

- Update line 19 in `AGENTS.md 2.1` to record `@google/genai@^3.7.0` (`GEMINI_MODEL_FLASH=gemini-3.6-flash`, `GEMINI_MODEL_LONG=gemini-3.8-flash`) instead of `SDK package TODO-confirm`.

## What Is Not Done

- End-to-end streaming answer pipeline (`F3`), Crossref/OpenAlex/DOAJ citation verification (`F4`), and APA 7th edition formatter (`F14`) wiring onto `/api/chat` and `/dashboard`.
