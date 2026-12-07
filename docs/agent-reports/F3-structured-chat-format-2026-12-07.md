# Agent Report: F3 Structured Chat Formatting (No Asterisks, No Em Dashes, No Fluff)

- **Feature ID**: `F3` (Answer formatting), `S4` (Dashboard response layout), `A1` (Concise tone)
- **Date**: 2026-12-07
- **Branch merged to `main`**: `feat/F3-structured-chat-format` (6 files)

## Files Changed

1. `src/server/ai-door.ts`: Added `sanitizeChatText` across streamed deltas and non-stream responses (removing asterisks and replacing em/en dashes cleanly while keeping numeric ranges) and updated `buildSystemInstruction` to forbid fluff, asterisks, and em dashes while enforcing `# Title`, `## Headings`, standard paragraphs, `__emphasis__`, and numbered lists.
2. `src/app/dashboard/format-chat-blocks.ts`: Added safe block parser (`parseAnswerBlocks`, `parseInlineEmphasis`) converting `# Title`, `## Headings`, body paragraphs, numbered lists (`1. `, `2. `), and `__emphasis__` into semantic structures without `dangerouslySetInnerHTML`.
3. `src/app/dashboard/chat-answer-panel.tsx`: Rendered `<FormattedAnswerBody>` inside `ChatResponseCard` with semantic `<h2>`, `<h3>`, `<p>`, `<ol><li>`, and `<strong>`.
4. `src/app/dashboard/dashboard.module.css`: Styled structured answer hierarchy (`answerBody`, `answerTitle`, `answerHeading`, `answerParagraph`, `answerList`, `answerEmphasis`) strictly in black and white (`tokens.css`) and prevented vertical clipping on long answers (`margin: auto 0` on `.panelCard`).
5. `tests/unit/F3-chat-format.test.ts`: Added 3 unit tests covering sanitizer rules, block/emphasis parsing, and system instruction formatting rules.
6. `docs/agent-reports/F3-structured-chat-format-2026-12-07.md`: Saved agent report.

## Commands Run and Results

- `pnpm format:check`: **PASS**
- `pnpm lint`: **PASS** (`No ESLint warnings or errors`)
- `pnpm typecheck`: **PASS** (`0` errors)
- `pnpm test`: **PASS** (`12` test files passed, `37` unit tests passed)
- `pnpm build`: **PASS** (`✓ Generating static pages (10/10)`)
- Live `/api/chat` non-stream verification (`next dev` with `gemini-3.6-flash`): **PASS** (`0` asterisks, `0` em dashes, `# Title`, `## Headings`, standard paragraphs, `__emphasis__`, numbered lists)
- `pnpm test:e2e`: Timed out after `60000ms` waiting for `next dev` webServer startup on `C:` with `281.9 MB` free disk space (needs disk cleanup before re-running E2E).

