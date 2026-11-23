---
name: done-when-tests
description: "Use When writing, changing, or reviewing tests for a Sabi feature ID (F1 to F25), so each 'Done when' line becomes a yes-or-no test. Keywords: acceptance test, Vitest, Playwright, fake clock. Covers tests/unit/, tests/e2e/, src/server/."
---
# Done-When Tests
Load When: the task writes, changes, or reviews tests for a feature ID in tests/unit/ or tests/e2e/.
Skip When: the check needs reviewers or prompt sets (ai-behavior-evals), measures speed, size, accessibility, or width (quality-gates), or covers outgoing data, logs, or age (privacy-and-age-guards).

## Purpose
Turn each "Done when" clause of one feature into one test with a yes or no result, so "done" is proven by a result and not by opinion.

## Steps
1. Open the feature in PRD 3.2. List its "Done when" clauses in a scratch note, one per line. Do not paste them into code comments or reports; cite the feature ID.
2. Sort each clause into one kind:
   - Exact: a value or a state (a balance, a label, a message). Write a Vitest test in `tests/unit/`.
   - Flow: something a student does across screens. Write a Playwright test in `tests/e2e/`.
   - Judged: needs reviewers or a prompt set. Do not build it. Write "needs the owner to run /ai-behavior-evals" in the report.
   - Owner study: needs real people (for example, ten students trying sign-up). Do not fake it. List it in the report for the owner (issue I9).
   - Environment: speed, size, accessibility, or width: write "needs the owner to run /quality-gates" in the report (issue I8). Outgoing data, logs, or age: load `privacy-and-age-guards`.
3. Name each test "<ID> <the clause in your own words>" so the report can map clause to test.
4. See each test fail first: run it before the code exists, or break the code on purpose, and confirm it fails for the expected reason.
5. For every number in a clause, test one value just inside the limit and one just outside. Read the number from the PRD while writing; never store it in a skill or a comment.
6. For time-based rules (resets, expiry, daily limits), set a fake clock. Never wait in real time.
7. List in the mapping table the edge cases (E IDs) each clause touches, and put the E ID in the name of each edge-case test.
8. Run the commands that AGENTS 4.1 requires and paste the results.
9. Add a mapping table to the report: clause, kind, test file, result, and who owns each clause that is not an Exact or Flow test.

## Done checklist
- [ ] Every clause of the feature appears in the mapping table. (observation)
- [ ] Every Exact and Flow clause has a test that was seen failing first. (observation)
- [ ] Every number-based clause has an inside test and an outside test. (command)
- [ ] No test waits in real time for a clock to pass. (command: search for sleep or timeout calls)
- [ ] Each Judged, Owner study, and Environment clause is named in the report with its owner. (observation)

## Example
Clause: the daily Energy balance resets at a day boundary (F6). Kind: Exact. The test `F6 resets Energy at the day boundary` sets a fake clock one second before the boundary, then at it, and compares the balance before and after. The boundary time comes from the PRD when the test is written.