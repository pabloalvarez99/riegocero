---
name: protective-warning
description: Add or change a text that protects people (a warning, a limit of what the page knows, where to go for help), or a default the page assumes.
---

# What protects people

`web/safety.json` lists each warning with its Spanish and English, the screens
(`scenes`) where it must show and what it must sit above (`before`).
`web/scripts/safety.mjs` checks them in a real browser, phone and desktop.

## Steps

1. Add or change the row, with its `why`, and the text on the page, in both
   languages.
2. A warning is checked only in the `scenes` listed. A new screen that shows a
   figure needs a scene, and the warnings that belong to it.
3. `./ci.sh safety` and `./ci.sh card-attacks`. See the check fail once with
   the text removed.

Do not weaken or delete warnings in `web/safety.json` or
`web/scripts/card-attacks.mjs` (`CONTRIBUTING.md`).

## Without the script

`web/index.html` carries, inside `noscript` and in both languages, what the page
is for, the hand test of the soil and where the official frost forecast is.

- `web/tests/noscript.test.ts` holds those words to the ones on the card
  (`web/src/soilcheck.ts`): change both.
- `web/scripts/safety.mjs` also opens the built page with scripts switched off.
- A new text that protects people and must be readable before the script
  arrives goes there too, with its check. Nothing adds it for you.

## Also

- Say what to do in words a person can follow today.
- Whatever the page assumes while something is unanswered must protect at least
  as much as "I don't know".
- Hide no warning to fix a layout. Fix the layout.
