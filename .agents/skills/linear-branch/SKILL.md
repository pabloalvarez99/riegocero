---
name: linear-branch
description: Prepare a change as a straight line of commits on top of main. Use before opening a pull request, or when main has moved under your branch.
---

# A linear branch

Goal: the commit that passed the checks is the commit that lands on `main`.

## Steps

1. `git fetch origin && git rebase origin/main`. Rebase, do not merge `main`
   into your branch.
2. One subject per branch. Split unrelated work.
3. `git log --oneline origin/main..HEAD`: only your commits.
   `git log --merges origin/main..HEAD`: nothing.
4. `git diff --stat origin/main`: no build output or generated files
   (`.gitignore`).
5. Changed a dependency? `python3 scripts/third_party.py --write`. New data
   gets its row in `DATA.md`; station readings are never committed.

Then open the pull request and wait for the `gate` check on the last commit. If
you rebase again the commit changes: wait for `gate` again.

## Keep on their own, and say so in the pull request

Changes to `.github/`, `ci.sh`, `scripts/gate.py`, `gate-*.json`, `gate-parts.txt`, `web/safety.json`, `web/scripts/safety.mjs` or
`web/scripts/card-attacks.mjs`: they change what counts as safe or as tested.

## Watch for

- `scripts/gate.py`, `scripts/test_gate.py` and `web/scripts/gate.mjs` are copies.
  The `gate` job compares them byte for byte with the abrigo repository at the
  commit in `scripts/gate-source`: do not edit them here.

## Backed by

- `.github/workflows/gate.yml`: runs on pull requests; its last job is `gate`.
- `scripts/gate-source`, `.gitignore`, `DATA.md`, `scripts/third_party.py`.

Rebasing instead of merging is a convention; no file enforces it, and older
history does contain merges.
