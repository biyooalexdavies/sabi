# Agent Report: F7 Chat Persistence & S6 Chat History

- **Feature ID**: `F7` (Chat history and saved answers), `S4` (Home and chat), `S6` (History), `PRD Q4` (Privacy & deletion), `PRD Q14` (No PII in logs)
- **Date**: 2026-12-12
- **Branches merged to `main`**:
  - `feat/F7-chat-persistence-db-api` (`c0d7a49`)
  - `feat/F7-chat-persistence-wire-routes` (`f244b2f`)
  - `feat/F7-chat-history-ui` (`657baf0`)

## Files Changed

### Piece 1 (`feat/F7-chat-persistence-db-api`)
- `prisma/schema.prisma`: Added normalized `ChatThread` (`chat_threads`, cascade delete on `User`) and `ChatMessage` (`chat_messages`, cascade delete on `ChatThread`) models with `deletedAt` soft-delete and `sources Json?` metadata.
- `prisma/migrations/20261212021500_add_chat_persistence/migration.sql`: Created migration SQL for `chat_threads`, `chat_messages`, indexes, and foreign keys.
- `src/server/chat-store.ts`: Added Zod-validated `ChatStore` (`F7_CHAT_RETENTION_DAYS = 90`, transactional `saveExchange`, ownership-filtered `listThreads` / `getThread`, `softDeleteThread`, and `tryPrisma` in-memory fallback).
- `src/app/api/chats/route.ts`: Added authenticated `GET /api/chats` endpoint returning the logged-in user's 90-day active threads.
- `src/app/api/chats/[threadId]/route.ts`: Added authenticated `GET` (load thread + ordered messages) and `DELETE` (immediate removal from history lists, `404` on non-owner or missing thread).
- `tests/unit/F7-chat-store.test.ts`: Added 3 Vitest tests covering multi-turn saving, 90-day retention window, cross-user ownership isolation, and `GET`/`DELETE /api/chats*`.

### Piece 2 (`feat/F7-chat-persistence-wire-routes`)
- `src/server/chat-persistence-helper.ts`: Added shared `persistCompletedChatExchange` and `createPersistedNdjsonResponse` so all streaming and JSON chat endpoints persist completed answers atomically and return `threadId`.
- `src/app/api/chat/auto/route.ts`, `src/app/api/chat/route.ts`, `src/app/api/chat/deepseek/route.ts`: Wired optional `threadId` continuation and automatic server-side persistence across Gemini, DeepSeek, and Smart Auto-Routed endpoints.
- `tests/unit/F7-chat-persistence-routes.test.ts`: Added 2 Vitest tests verifying completed routed streams save with provider/classifier metadata, failed streams are skipped, and follow-up requests append onto the same `threadId`.

### Piece 3 (`feat/F7-chat-history-ui`)
- `src/app/dashboard/dashboard-state.ts`: Added `RecentChatSummary` and history state/actions to `DashboardShellContextValue`.
- `src/app/dashboard/chat-history-panel.tsx`: Built `HistoryPanelView` (`S6`) showing 90-day threads with provider badges, exchange counts, **Open chat**, and **Delete** controls.
- `src/app/dashboard/dashboard-shell.tsx`: Connected Sidebar `Recent chats (90 days)` (`S4`) to `/api/chats` with instant optimistic delete and thread selection (keeping `[No past chats yet]` when empty).
- `src/app/dashboard/chat-answer-panel.tsx` & `src/app/dashboard/dashboard-workspace.tsx`: Passed `threadId` in streamed requests, supported multi-turn `exchanges` lists, loaded saved messages via `/api/chats/[threadId]`, and refreshed history after answers complete.
- `tests/e2e/F7-chat-history.spec.ts`: Added Playwright E2E flow covering asking a question, switching views via `+ New chat`, browsing `S6` History, reopening the thread, and deleting it cleanly.

## Commands Run and Results
- `pnpm exec prisma validate`: **PASS**
- `pnpm exec prisma generate`: **PASS** (`Generated Prisma Client (v7.10.1)`)
- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`0` warnings/errors)
- `pnpm typecheck`: **PASS** (`tsc --noEmit` exit `0`)
- `pnpm test`: **PASS** (`Test Files 20 passed (20)`, `Tests 67 passed (67)`)
- `pnpm build`: **PASS** (`15/15` routes compiled including `ƒ /api/chats` and `ƒ /api/chats/[threadId]`)
- `pnpm exec playwright test tests/e2e/F7-chat-history.spec.ts tests/e2e/S4-dashboard-shell.spec.ts`: **PASS** (`10 passed (51.2s)` across Chromium and Mobile Chrome)
- `git ls-files | Select-String -Pattern '(^|[/\\])\.env$'`: **PASS** (empty)
- `Select-String -Path (Get-ChildItem -Path src -Recurse -File) -Pattern "console\.log"`: **PASS** (empty)
- `Select-String -Path (Get-ChildItem -Path src -Recurse -File) -Pattern "gemini-"`: **PASS** (`src\config\ai.ts` only)

## "Done when" Mapping Table

| Clause | Kind | Verification | Result |
| --- | --- | --- | --- |
| The last 90 days of chats appear in S6 (`F7`, `S6`) | Exact | `F7_CHAT_RETENTION_DAYS = 90` in `src/server/chat-store.ts`, `HistoryPanelView`, `tests/unit/F7-chat-store.test.ts`, Playwright `F7-chat-history.spec.ts` | **Yes** |
| Deleting a chat removes it from all lists immediately (`F7`, `S6`) | Exact | `softDeleteThread` + optimistic removal in `DashboardShell`, `DELETE /api/chats/[threadId]`, `tests/unit/F7-chat-store.test.ts`, Playwright `F7-chat-history.spec.ts` | **Yes** |
| Deleting a chat disables its share links within 1 minute (`F7`, `F17`) | Deferred (`F17` not built yet) | Soft delete flag ready on `chat_threads.deletedAt` for future `F17` share tokens | **No (F17 deferred)** |
| Removes deleted chats from storage within 30 days (`F7`, `PRD Q4`) | Partial (`User` cascade implemented; scheduled background purge job not added) | `onDelete: Cascade` on `User` -> `ChatThread` -> `ChatMessage`; background cron purge of `deletedAt` rows older than 30 days pending | **No (partial)** |
| A saved answer appears in S7 within 2 seconds (`F7`, `S7`) | Deferred (`S7` Saved answers bookmarking not requested in this task) | `S7` Saved list remains separate from `F7` conversation history persistence | **No (out of scope)** |

## What Is Not Done
- Applying `prisma/migrations/20261212021500_add_chat_persistence/migration.sql` to PostgreSQL (blocked per `AGENTS.md 4.3` — the owner runs `pnpm prisma migrate deploy`).
- Scheduled purge worker permanently deleting soft-deleted (`deletedAt` > 30 days) and expired (> 90 days) rows, plus `F17` / `S7` single-answer bookmarking and share links.
- Note on file-length convention (`AGENTS.md 3.1`): `src/server/chat-store.ts` (~385 lines), `src/app/dashboard/chat-answer-panel.tsx` (~374 lines), and `src/app/dashboard/dashboard-workspace.tsx` (~440 lines) exceed 300 lines and can be split into sub-modules if requested.

## Questions
- None blocking. Please run `pnpm prisma migrate deploy` so PostgreSQL creates `chat_threads` and `chat_messages` before testing live persistence.

## Next Piece Proposed
- Run `pnpm prisma migrate deploy`, send a live chat on `/dashboard`, confirm it persists in `S6` History across browser reloads, and let me know when you want to wire `S7` single-answer saving (`Saved`) or a 30-day hard-purge job.

