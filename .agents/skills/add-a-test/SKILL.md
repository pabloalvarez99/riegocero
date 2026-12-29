---
name: add-a-test
description: Add a test or a check so that it cannot silently stop running. Use for any new test, test file, browser check, crate or CI part.
---

# Add a test without leaving a hole

`scripts/gate.py` turns red for a test file or part that did not run or has no
minimum, and for a skipped test without a reason. Its header says what to edit.

## Steps

1. Write the test and **see it fail** on the code without your fix. A test that
   never failed may be looking at nothing.
2. Raise the minimum in `gate-minimums.json` to the new count. The gate only
   holds what is written: extra tests above the minimum can be deleted
   unnoticed.
3. Count only what was really checked, after the assertions, and fail on zero.
4. Say what the run would prove nothing without (the text was enlarged, the
   storage was blocked) and fail if it does not hold.

## In this repository

- Web tests are `web/tests/*.test.*`; `ci.sh` finds them by name.
- A new script in `web/scripts/` must run in `ci.sh` or be listed with its reason
  under `files` in `gate-exceptions.json` (`gate-files.json` says which count).
- A warning checked in the browser is counted under `safety`.

## Do not

Lower a minimum or skip a test to get green. If it is right, it is one visible
line with its reason, explained in the pull request.
