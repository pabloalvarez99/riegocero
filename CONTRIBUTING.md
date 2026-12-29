# Contributing to riegocero

Thank you for helping improve riegocero. Every change is judged against one question: does it help a grower make a safer, clearer decision without adding tracking, hidden assumptions, or unverified precision?

## Prerequisites

- **Rust** stable toolchain (`edition = "2024"`) with `rustfmt`, `clippy`, and the `wasm32-unknown-unknown` target:
  ```sh
  rustup toolchain install stable --profile minimal --component rustfmt,clippy --target wasm32-unknown-unknown
  ```
- **Node.js 22** and `npm`
- **Python 3** (used by `scripts/third_party.py --check` and data scripts)
- **Chromium** (`chromium` on `PATH`, or `CHROME=/path/to/chromium`) for the headless browser safety tests (`--disable-gpu`, software rendering)

## Build and test with one command

Run every check with one script:

```sh
./ci.sh
```

`./ci.sh` verifies, in order:

1. `cargo fmt --all --check` — Rust formatting across all crates.
2. `scripts/third_party.py --check` — ensures `THIRD_PARTY.md` matches `Cargo.lock` and `web/package-lock.json` and only permissive licences are shipped.
3. `cargo clippy --locked --workspace --all-targets -- -D warnings` — zero warnings (`unsafe_code = "deny"` except inside the isolated FFI boundary).
4. `cargo test --locked --workspace` and `(cd crates/terreno && cargo test --locked)` — unit, analytical, and golden tests.
5. `cargo build --locked --workspace --lib --target wasm32-unknown-unknown` — ensures every crate compiles cleanly to WebAssembly.
6. `cd web && npm ci && npm run lint && npm test && npm run build` — strict TypeScript check, Node unit tests (including native-vs-WASM bit parity and WCAG AA contrast), and production bundle build.
7. `npm run test:safety` and `node scripts/safety.mjs --card-attacks` — real headless Chromium checks of the safety warnings (`web/safety.json`) and adversarial card regressions.

To work on the web interface locally:

```sh
cd web
npm ci
npm run dev
```

The dev server binds to `127.0.0.1:5173`. Appending `?demo` loads the synthetic test fixture (available only in `npm run dev`, never in production builds).

## Rules for changes that touch calculations, data, or grower advice

1. **Every calculation or agronomic parameter needs a cited source and a test that can fail.**
   - Cite the exact published equation, table, or bulletin (e.g., FAO-56, INIA bulletin, CNR table, USDA NRCS guide) in code comments and in `DATA.md`.
   - Test engines against known analytical solutions, published worked examples, or independent implementations — never only against their own output.
   - Never invent silent defaults when an input (soil texture, emitter flow, past rain, or yesterday's watering) is missing: widen the stated uncertainty, name the assumption on the card, or refuse to print a number.
2. **Show bad results next to good ones.**
   - Do not enable frost alerts or new advisory claims unless out-of-sample evaluation beats simple baselines and meets safety thresholds. Document where a change loses as visibly as where it wins.
3. **Protect data licences and grower privacy.**
   - Never commit raw station observations or datasets whose licence does not clearly permit open redistribution (for example, CEAZA-Met readings must never appear in commits, fixtures, or documentation).
   - Never add user accounts, cookies, analytics, or network requests that leak exact farm coordinates, personal data, or local machine paths.
   - Keep runtime dependencies minimal and under permissive licences (`MIT`, `Apache-2.0`, `BSD`, `ISC`, `Zlib`, `Unicode`). If dependencies change, regenerate `THIRD_PARTY.md` with `python3 scripts/third_party.py --write`.

## Proposing a change

1. Pick an issue — or start from one of the starter tasks in [docs/first-tasks.md](docs/first-tasks.md).
2. Keep pull requests small and focused on one problem, written in clear, sober English (with user-facing UI strings updated in both Chilean Spanish `es` and English `en` in `web/src/i18n.ts`).
3. Do not weaken or delete safety warnings in `web/safety.json` or `web/scripts/card-attacks.mjs`.
4. Confirm `./ci.sh` passes locally before opening your pull request, and state in the PR description who benefits from the change (*"This helps ___ to ___"*) and how you verified it.

By submitting a contribution, you agree that your work is licensed under the repository's [MIT License](LICENSE).

## How-tos

Short guides, for people and for coding assistants:

- [A linear branch](.agents/skills/linear-branch/SKILL.md)
- [Test on GitHub](.agents/skills/test-on-github/SKILL.md)
- [Add a test without leaving a hole](.agents/skills/add-a-test/SKILL.md)
- [A wait that runs out is a failure](.agents/skills/timeouts-fail/SKILL.md)
- [What protects people](.agents/skills/protective-warning/SKILL.md)
- [Advice must not jump](.agents/skills/advice-does-not-jump/SKILL.md)
- [No answer is not a yes](.agents/skills/not-found-is-a-claim/SKILL.md)
- [Blind review](.agents/skills/blind-review/SKILL.md)
