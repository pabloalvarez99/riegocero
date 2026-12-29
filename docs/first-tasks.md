# First tasks for new contributors

Each task below is self-contained, touches one clear area of the codebase, and can be verified locally with `./ci.sh`. Before starting, read [CONTRIBUTING.md](../CONTRIBUTING.md).

## 1. Remove or wire `web/src/waited.ts`

- **Who it helps:** This helps future maintainers read `web/src/` without guessing whether unused rain-wait helper code is active on the grower's card.
- **Where to look:** `web/src/waited.ts`, `web/src/account.ts`, and `web/tests/`.
- **What to do:** Check whether `waited.ts` has been superseded by `account.ts` / `ledger.ts`. Either delete the dead module if nothing imports it or document and test its intended boundary, keeping all existing tests green.
- **How to verify:** `grep -rn "waited" web/` and `./ci.sh`.

## 2. Split `web/src/main.ts` into smaller view modules

- **Who it helps:** This helps contributors and reviewers audit the safety-critical card rendering separately from the replay valley and local storage wiring.
- **Where to look:** `web/src/main.ts` (~42 kB).
- **What to do:** Extract one cohesive piece — for example, the reliability/sources footer or the card DOM builder — into its own typed module under `web/src/` without changing any DOM text, CSS classes, or safety behaviour.
- **How to verify:** `./ci.sh` (including `npm run test:safety` and `node scripts/safety.mjs --card-attacks`).

## 3. Add a unit test guarding every `i18n.ts` placeholder across Spanish and English

- **Who it helps:** This helps Spanish- and English-speaking growers never see a raw `{t}` or `{p}` placeholder on screen after a translation edit.
- **Where to look:** `web/src/i18n.ts` and `web/tests/`.
- **What to do:** Write a test in `web/tests/` that iterates over every key in `es` and `en` and asserts that both languages expect the exact same `{variable}` placeholders and neither string is empty.
- **How to verify:** Break one placeholder in `web/src/i18n.ts` temporarily to confirm `npm test` fails, restore it, and run `./ci.sh`.

## 4. Document or find published Chilean irrigation trials for missing crops

- **Who it helps:** This helps growers of walnuts, olives, cherries, or wine grapes see how the card compares against real Chilean field measurements rather than foreign tables alone.
- **Where to look:** `docs/trials-comparison.md`, `scripts/compare_trials.ts`, and `DATA.md`.
- **What to do:** Locate an open-access INIA bulletin or peer-reviewed Chilean irrigation trial (e.g., *Agricultura Técnica* / *Chilean Journal of Agricultural Research*) that reports seasonal or monthly applied drip water (`m³/ha` or `mm`), add the case to `scripts/compare_trials.ts`, and report both matches and misses in `docs/trials-comparison.md`.
- **How to verify:** Run `node --experimental-strip-types scripts/compare_trials.ts` and `./ci.sh`.

## 5. Measure and record irrigation-card and Worker time on a low-end Android phone

- **Who it helps:** This helps growers with older phones and weak rural signal get a fast card whose real load and compute times are measured rather than inferred from a desktop CPU.
- **Where to look:** `docs/scale.md` and `scripts/bench_card.ts`.
- **What to do:** Run the built static page (`cd web && npm run build`) on a real budget Android device (both cold load and offline reload with a 14-day local record), record the exact device model, browser version, and timings in `docs/scale.md`, and note what bottlenecks first.
- **How to verify:** `./ci.sh` passes and every new number in `docs/scale.md` states the exact device and steps to reproduce it.
