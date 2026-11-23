---
name: answer-pipeline
description: "Use When building or changing how Sabi produces an answer: Gemini calls, model routing, search grounding, source lookup and checks, confidence labels, APA references, Research mode. Keywords: Gemini, groundingMetadata, Crossref, DOI, APA. Covers src/server/ and src/config/ai.ts."
---
# Answer Pipeline
Load When: the task touches Gemini calls, answer text, sources, labels, citations, Research mode, or the reference list.
Skip When: the task is prompt test sets (ai-behavior-evals); data sent out, logs, or age (privacy-and-age-guards); tests for a "Done when" (done-when-tests); or only the look of an answer screen.

## Purpose
Build the path from a student's question to a shown answer: text arrives first, and every source shown is real, checked, tied to the claim it supports, labelled, and written by code in APA format.

## Steps
1. Read in the PRD: F3, F4, F10, F13, F14, A2, A3, Q1, Q6, Q11, E6, E7, E16, E18, E19, K12, and the 4.2 rows for the AI model, source search, and search display.
2. Keep every PRD limit the app uses in one file, `src/server/limits.ts`, as named constants that cite their PRD ID. `quality-gates` imports Q1 and Q11 from it (issue I16).
3. Send every Gemini call through one function. It reads model IDs only from `src/config/ai.ts`. Route short questions to the Flash-Lite tier by word count alone until the owner decides how to detect "one fact" (issue I19, TODO-confirm). Test both branches.
4. Stream the answer text first. Show a loading state until each source passes its check (Q11).
5. The model may answer without using search, and then the response has no grounding data. Treat that as no sources and follow E6 (issue I17).
6. When grounding data arrives, read two parts: each web source (a link and a title only, with no author, year, or DOI) and each support item (a span of answer text tied to the sources it uses). Keep both (issue I4). Resolve redirect links to the final address. Whether the data arrives during or at the end of a stream needs a real run to confirm; build so either order works.
7. Pass the search-suggestion display content to the screen unchanged, as the provider's terms require (PRD 4.2). Its look in low-data mode is OQ11: ask the owner, do not decide.
8. Look up each source. Accept a Verified candidate only on an exact DOI match, or on a title match in Crossref or OpenAlex that the page's own year or first author also confirms (issue I5). Use DOAJ for open-access status. Send the contact detail these services ask for from an environment variable (name TODO-confirm). Everything else is a Web page candidate.
9. Check each candidate: a DOI passes when doi.org redirects it, with no need for the publisher page to open; a web page passes when it loads with a success status after redirects. A failed source is dropped, never repaired by guessing (A3).
10. Attach each shown source to the answer spans that point to it. Drop a source that no span uses (TODO-confirm, issue I4).
11. Build every reference in code from the looked-up fields. The model never writes a reference.
12. Format APA 7th edition in one function with a table of sample inputs and expected outputs:
    - Journal article: Author, A. A., & Author, B. B. (Year). Title. *Journal, volume*(issue), pages. https://doi.org/...
    - Web page: Author. (Year, Month Day). *Title*. Site name. URL (no author: title first; no date: n.d.)
    - 21 or more authors: first 19, an ellipsis, then the last author. Sort the list A to Z (F14).
13. Assign the label in one function that applies F10. Until the owner defines "independent" in the PRD, treat two sources as independent when they have different domains and different publishers (issue I18, TODO-confirm).
14. Handle failures: no source passes (E6), provider down or model withdrawn (E16, E19), checks running long (E18). Never charge Energy on a failure.
15. Return the count of search queries from the answer function. Do not store it until OQ16 is decided (issue I15).
16. Research mode (F13) calls this same pipeline for each section. Never add a second source path.

## Done checklist
- [ ] No Gemini call exists outside the one function, and the model-name search in AGENTS 3.1 passes. (command: search)
- [ ] Text streams before sources finish, and an unchecked source never reaches the screen. (command: test)
- [ ] Every shown reference was built by the formatter from looked-up fields. (command: test)
- [ ] Every shown source is tied to at least one answer span. (command: test)
- [ ] Tests cover: DOI match, title match with and without a confirming field, unmatched live page, dead link, no grounding data, provider failure. (command)
- [ ] The label function and the formatter each have a table of cases. (command)
- [ ] The order in which grounding data arrives was seen on a real run. (observation)
- [ ] Issues I18, I19, and the span rule are decided by the owner. (owner decision)

## Example
A grounded answer has three sources. One has a DOI that redirects and a matching Crossref record: Verified, formatted as an article reference. One has no record but loads: Web page, formatted without an author. One link is dead: dropped, and its claim shows no citation.