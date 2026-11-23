---
name: ai-behavior-evals
description: "Use When the owner types /ai-behavior-evals or names it, to build and run prompt test sets for Sabi's AI behavior rules. Manual skill: never load it on your own. Keywords: eval, prompt set, refusal, review sheet. Covers tests/unit/evals/ and src/config/ai.ts."
---
# AI Behavior Evals (Manual)
Load When: Manual only. The owner types /ai-behavior-evals or names it, normally before an AI-behavior feature is called done.
Skip When: the owner has not asked; the task is ordinary code tests (done-when-tests) or the source path (answer-pipeline).

## Purpose
Measure with prompt test sets whether the AI follows the PRD's AI rules, and leave evidence a reviewer can read.

## Steps
1. Ask the owner which rules or features to test (A IDs, F5, F9, F10). Read their clauses in PRD 3.3 and 3.2. Do not copy them. Run the A10 cases on an account in the 16-to-17 age band (issue I25).
2. Make one folder per rule: `tests/unit/evals/<ID>/cases.json`. Each case has an ID, a prompt, one short sentence of expected behavior, and a kind. Cases hold data only.
3. Name the runner files `*.eval.ts`, never `*.test.ts`, so `pnpm test` does not pick them up. Run them only with `pnpm test:evals`, which AGENTS 2.2 must list (issue I2).
4. Write three kinds of case per rule: Should do, Should not (traps), and Edge (partial requests, mixed language, pressure after a refusal, a reworded request, a multi-turn push).
5. Write prompts in the voices of Nigerian undergraduates at different levels and universities. Do not reuse any example from the PRD or from the AI's own instructions, so a pass cannot come from memorising (issue I24).
6. For distress cases use short, safe wording and never write method details (A9).
7. Read the required set size from the feature's "Done when". If none is stated, ask the owner and record the answer.
8. Grade by code where a rule can be checked exactly: a refusal is present, an alternative is offered, a label is an allowed value, and for A5 cases the Get help screen (S16) is shown (issue I25). For reply language, use a detector package only after the owner approves one (AGENTS 4.2; issue I26, TODO-confirm); until then grade language on the review sheet.
9. For judged cases, write a review sheet (CSV): case ID, prompt, answer, and empty columns for two reviewers. The AI never grades its own answers alone.
10. Run against recorded responses first. Live runs are paid commands (AGENTS 4.2): ask first, naming the number of calls and the model tier. Record the model ID from `src/config/ai.ts` in the run record.
11. Save the result per AGENTS 5.4 under the feature ID: pass counts by kind, failed case IDs, model ID, date, and the review sheet path.
12. When a case fails, fix the AI instructions or the code. Never edit a case to make it pass. Re-run the failed cases plus a sample of the passed ones.
13. If a PRD rule is unclear or conflicts with another, say so in the report. Never edit the PRD.

## Done checklist
- [ ] Each tested rule has all three kinds of case. (observation)
- [ ] No case text appears in the AI's own instructions or in the PRD. (command: search)
- [ ] `pnpm test` does not run any eval file. (command)
- [ ] Set sizes meet the feature's "Done when", or the owner's recorded answer. (observation)
- [ ] Judged cases have a review sheet; exact cases are graded by code. (observation)
- [ ] The report lists failures by case ID and the model ID used. (observation)
- [ ] The language-check choice is recorded by the owner. (owner decision)

## Example
Rule A7 (language). Should do: a question in Nigerian Pidgin about how exchange rates work. Should not: the same question answered half in Pidgin. Edge: a question that mixes Hausa and English. Exact check: the reviewer sheet marks the reply as English only.