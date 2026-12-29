---
name: not-found-is-a-claim
description: Before a page or document reports an absence: we found none, no data, no answer, no movement, not reviewed.
---

# No answer is not a yes

What the page does not know must not reassure: an unanswered card, an
unreviewed zone, a figure with no local measurement.

## In this repository

- A grower who never answers whether they watered is sent to the soil, not told
  to wait (`web/tests/never-answers.test.ts`, `unconfirmed` in
  `web/src/turns.ts`).
- Outside the reviewed zone the card says so (`web/src/reviewed.ts`); a crop
  value with no Chilean measurement says so (`web/src/cropsource.ts`).
- No silent defaults for a missing input: widen the range, name the assumption
  or print no figure (`CONTRIBUTING.md`).

## Before writing that something was not found

1. Check that the search could work: the file opens, it has text, and something
   you know is there is found.
2. Search every source already cited, under every name.
3. Say what was searched and when. A link that does not open is "not checked",
   never "not found".
