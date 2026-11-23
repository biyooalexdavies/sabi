# AGENTS.md: Sabi
Read this file first on every task. Owner: Biyoo Alexandre Davies. Keep it under 150 lines (`wc -l AGENTS.md`).

## Layer 1: Project summary and context map
### 1.1 Project summary
- Sabi is an AI chat app for Nigerian undergraduate students: course questions and research with checked sources.
- The product truth is the PRD: @docs/Sabi_Product_Requirements_Document.md (copy it there before the first task). Cite its IDs; never copy from it.
- This file is the agent file listed in PRD 4.3. The PRD owns what and why; this file owns how you behave while building.

### 1.2 Context map
| Read | When |
|---|---|
| PRD 3.2 (F IDs) | Before any feature; its "Done when" lines are your acceptance tests |
| PRD 3.3 (A IDs), 3.4 (S IDs) | Before AI behavior work, and before any screen |
| PRD 4.1 (Q IDs), 4.2 | Before work on speed, privacy, cost, security, or tools |
| PRD 5.2 (E IDs), 5.3 (OQ IDs) | When writing tests; and before every task (stop if a task depends on an OQ) |
| Skills file, AI Rules file (PRD 4.3) | To be created; ask the owner before creating either |
| docs/agent-reports/ | Where you save one report per piece (5.4); created on the first report |

## Layer 2: Tech stack, commands, folder structure
### 2.1 Stack and installation (reasons: PRD 4.2)
- Node.js 26 LTS; pnpm (TODO-confirm version: run `pnpm -v` and record it here)
- Next.js 16.x with the App Router; exact version from `pnpm-lock.yaml` (TODO-confirm)
- TypeScript with `"strict": true` in `tsconfig.json`
- Prisma 7.x; exact version from the lockfile (TODO-confirm)
- PostgreSQL: the owner's local install; version TODO-confirm; connection string in `DATABASE_URL`
- Gemini API: 3.6 Flash (owner's choice); Flash-Lite model ID and SDK package TODO-confirm
- Vitest, Playwright, axe-core (inside Playwright), Lighthouse CI, ESLint, Prettier, GitHub Actions; versions TODO-confirm
- Owner approved axe-core and Lighthouse CI as dev dependencies on 21 November 2026
- Sign-in: Auth.js. Hosting: Vercel. Both confirmed by the owner on 21 November 2026.
- Payments and phone codes: no work until PRD OQ14 and OQ15 are decided and the owner names the feature in a task.
- Malware scanning: the owner's separate scanning service; endpoint and key name TODO-confirm

### 2.2 Commands (TODO-confirm until each has run once)
```bash
pnpm install                              # install
pnpm dev                                  # run locally
pnpm build                                # production build
pnpm lint                                 # ESLint
pnpm format:check                         # Prettier
pnpm typecheck                            # tsc --noEmit
pnpm test                                 # Vitest
pnpm test:coverage                        # Vitest with coverage
pnpm test:e2e                             # Playwright
pnpm test:a11y                            # axe-core in Playwright
pnpm test:budget                          # Lighthouse CI
pnpm prisma migrate dev --create-only     # create a migration file only
```
- Before any other work, run each command once and report which fail; remove a failing command from this file; create any missing script in `package.json`.
- CI (`.github/workflows/ci.yml`) runs lint, typecheck, `pnpm test`, and build with the same commands as above.

### 2.3 Folder structure
```
AGENTS.md
docs/              PRD and agent-reports/
prisma/            schema and migration files
src/app/           screens and routes (S IDs)
src/server/        feature logic behind the screens
src/config/ai.ts   the one file that names AI models
src/components/    shared interface parts
tests/unit/        Vitest tests
tests/e2e/         Playwright tests
.env.example       secret names, empty values
.github/workflows/ ci.yml
```
- Put new files only in these folders. Ask before creating a new top-level folder.

## Layer 3: Coding conventions and security
### 3.1 Coding conventions
- `pnpm typecheck`, `pnpm lint`, and `pnpm format:check` report 0 errors; `any` appears 0 times; `grep -rn "console.log" src` returns no lines.
- Maximum 300 lines per file and 40 lines per function (TODO-confirm).
- Names: files kebab-case, components PascalCase, functions camelCase, constants UPPER_SNAKE_CASE.
- Every new function in `src/server/` has a Vitest test; `pnpm test:coverage` shows 80% or more of lines covered in `src/server/`.
- Each flow that a screen serves has at least 1 Playwright test; test file names carry the feature ID, for example `F4-sources.test.ts`.
- Model names appear only in `src/config/ai.ts`: `grep -rn "gemini-" src` lists that file only.
- Each student-facing error path has a test that checks it against PRD Q13.

### 3.2 Security and secrets (PRD Q3, Q4, Q5, Q12, Q14)
- Secrets live only in `.env` files listed in `.gitignore`; `.env.example` holds names with empty values: `GEMINI_API_KEY`, `DATABASE_URL`, `AUTH_SECRET` (scanning service names TODO-confirm).
- Before saying "done", run `git grep -nE "AIza[0-9A-Za-z_-]{35}|BEGIN (RSA |EC )?PRIVATE KEY"` and `git ls-files | grep -E "(^|/)\.env$"`; both return no lines.
- A test fails when any log call receives data barred by PRD Q14.
- Follow PRD Q12 for data sent to Gemini; a test inspects every request payload sent to Gemini against it.
- Every server input passes a schema check before use (library TODO-confirm; ask before adding one).
- Photo upload code calls the scanning service before anything else reads the file; a test proves a failed or unfinished scan rejects the upload (PRD F15).

### 3.3 Checks for PRD quality rules
- `pnpm test:a11y` reports 0 violations on every screen (PRD Q7).
- `pnpm test:budget` stays within the page budgets in PRD Q2.
- A Playwright test on a throttled network measures time to first words and citation completion against PRD Q1 and Q11.
- Playwright runs each flow at the narrowest and widest screen widths in PRD Q8.

## Layer 4: Boundaries
### 4.1 Always
- Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` before saying "done"; paste each result.
- Check every applicable "Done when" of the feature in the PRD and mark each yes or no; write a test for each PRD edge case (E IDs) that applies.

### 4.2 Ask first (if a plan touches any of these, wait for my "go")
- Deleting any file.
- Dropping or renaming a table or column in a migration file; changing seed data.
- Installing or upgrading a dependency.
- Changing a rule in this file, or editing `.github/workflows/ci.yml`.
- Any open question listed in PRD 5.3, or any feature that depends on one.
- Creating a context file or a new top-level folder.
- Any command that costs money, sends email or SMS, or calls a payment provider.

### 4.3 Never
- Run `git push`, or commit `.env` files or secret keys.
- Apply, reset, or drop migrations: no `migrate deploy`, `migrate reset`, `db push`, or `db execute`. You may create migration files; I run them.
- Build anything outside the PRD: only features listed in PRD 3.2; nothing listed out of scope in PRD 3.1; no "Later" feature unless the task names it; no payment or phone-code work.
- Build the malware scanner: only call it.
- Edit the PRD: propose changes in the report.
- Skip a failing test by deleting or disabling it.
- Invent a source, citation, or helpline number in code or test data.

## Layer 5: Workflow
### 5.1 Start of every task
- Read this file, then the PRD sections named in the task, then the files in the context map.
- Write a plan in chat: feature ID, files to change, "Done when" lines to prove.
- If the plan touches an Ask first item, wait for my "go". Otherwise start building.

### 5.2 One small piece at a time
- One piece is one feature ID, or one part of it, on branch `feat/<ID>-<short-name>`; it changes at most 6 files (check with `git diff --stat`).
- Commit messages start with the feature ID. Commit; never push.
- After the report, start the next piece only if the task names it and its plan has no Ask first item.

### 5.3 Definition of done (loop)
1. Build the piece.
2. Run lint, typecheck, tests, and build.
3. Mark each applicable "Done when" yes or no.
4. If anything is no, fix it and return to step 2.
5. After 3 loops with a failure, stop and report the blocker.
- "Done" means every command passes and every applicable "Done when" is yes.

### 5.4 Report after every piece
- Save to `docs/agent-reports/<feature-id>-<YYYY-MM-DD>.md` and paste it in chat. Fields: feature ID; files changed; commands with pass or fail; each "Done when" yes or no; what is not done; questions; next piece proposed.

### 5.5 Self-update
- When a command or path here is wrong, fix that line and list the fix in the report.
- For any other change (rules, boundaries, conventions), propose one edit in the report and wait for approval.
- After every edit, run `wc -l AGENTS.md`; the result is under 150. If full, remove the least useful line first.

### 5.6 Skills
- Read `.agents/skills/<skill-name>/SKILL.md` when its task matches.
- Never load manual skills (`ai-behavior-evals`, `quality-gates`) on your own; the owner runs them.

