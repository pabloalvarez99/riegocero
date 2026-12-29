#!/usr/bin/env bash
# Every check this repository has. GitHub Actions runs this same file.
set -euo pipefail
cd "$(dirname "$0")"
# Each part notes how many tests passed; the last step holds that against gate-minimums.json.
GATE_REPORT=$(mktemp)
export GATE_REPORT
trap 'rm -f "$GATE_REPORT"' EXIT
cargo fmt --all --check
scripts/third_party.py --check
cargo clippy --locked --workspace --all-targets -- -D warnings
python3 -B -m unittest discover -s scripts -p 'test_*.py'
# Every crate, crates/terreno included (outside the workspace, with its own lock).
scripts/gate.py rust
cargo build --locked --workspace --lib --target wasm32-unknown-unknown
# Never skip: a missing web is a failure, not a shorter run.
[ -f web/package.json ] || { echo "ci: web/package.json is missing" >&2; exit 1; }
cd web
npm ci --no-audit --no-fund
npm run lint
npm test
npm run build
# The warnings that protect people, in a real browser.
npm run test:safety
node scripts/safety.mjs --card-attacks
cd ..
scripts/gate.py check
