---
name: privacy-and-age-guards
description: "Use When code sends student data to Gemini or another outside service, writes logs, handles sign-up, age band, guardian consent, or deletion, or stores personal data. Keywords: privacy, request fields, logger, age band, guardian. Covers src/server/, src/app/ sign-up, tests/unit/, tests/e2e/."
---
# Privacy and Age Guards
Load When: the task sends data out of the app, writes logs, handles sign-up, age, guardian consent, or deletion, or stores personal data.
Skip When: the task is the photo scan (AGENTS 3.2, F15), secret handling (AGENTS 3.2), prompt test sets (ai-behavior-evals), or tests for features with no personal data (done-when-tests).

## Purpose
Make every route that student data takes pass one checked door, with tests that fail the moment a PRD privacy or age rule is broken.

## Steps
1. Read in the PRD: Q4, Q5, Q12, Q14, F2, F24, E14, E17, K16, K17. If the task depends on OQ6 or OQ10, stop and ask (AGENTS 4.2).
2. List every route where data leaves or rests: AI calls, logs, analytics, email, scanning service, stores. Search with `grep -rn "fetch(\|console\.\|logger" src`. The search misses software kits, so also read `package.json` and list each package that talks to an outside service (issue I11). Put the list in the report.
3. Give each route one door, a single function every caller must use:
   - AI door: builds the outgoing request from an approved list of fields (the owner confirms the list); anything else is dropped.
   - Log door: accepts event names from a fixed list (a TypeScript union) and identifiers checked at run time against a pattern. It rejects any other text (issue I10).
   - Mail door: in tests it is replaced by a stub that records messages. Tests never send real email (AGENTS 4.2; issue I7).
4. Use approved lists, never blocked lists. Tests assert the exact set of fields sent, so a new field fails until a person reviews it.
5. Personal details typed inside a question: PRD Q12 does not say whether they count (issue I6). Until the owner decides, remove email addresses and phone numbers matched by pattern from the question text before sending. Do not try to remove names. Mark this TODO-confirm.
6. Planted-value tests: create test students with unmistakable fake names, phone numbers, and email addresses, plus a question that contains a fake email and phone number. Run the flows, record outgoing requests and log output, and assert no planted value appears. Keep these tests permanent in `tests/unit/`.
7. Age flows: write one Playwright test per age band through the sign-up screens and assert the account state.
8. Enforce age and consent on the server for every chat request. Test it by calling the endpoint directly, without the screen, with a locked account.
9. If the PRD does not state a rule for the guardian link (single use, expiry, what it carries), ask the owner and record the answer in the report. Never invent one.
10. Deletion: delete from every store found in step 2 and test that no record remains within the PRD time limit, using a fake clock.
11. Check that the sign-up screen has the consent notice and the AI-provider notice the PRD requires, and a link to the policy page. Test that the elements and the link exist, not their wording.
12. Never put real student data in test data, screenshots, or reports.

## Done checklist
- [ ] Every route in the step 2 list has one door, and a search finds no call that skips a door. (command)
- [ ] Planted-value tests pass for AI requests and for log output. (command)
- [ ] The free-text log test and the fake-email-in-question test pass. (command)
- [ ] Each age band has a passing screen test and a passing direct-endpoint test. (command)
- [ ] The deletion test covers every store on the list. (command)
- [ ] Tests used the mail stub and no real email was sent. (observation)
- [ ] Guardian-link rules and the step 5 decision are recorded by the owner. (owner decision)

## Example
Route: the AI call. The AI door sends only the fields on its approved list. The test makes a student whose name is a planted fake value, asks a question, reads the recorded request body, and fails if the planted value appears anywhere in it.