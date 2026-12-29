#!/usr/bin/env bash
# Every check this repository has. GitHub Actions runs this same file.
set -euo pipefail
cd "$(dirname "$0")"
cargo fmt --all --check
scripts/third_party.py --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace
# Outside the workspace (a subtree with its own lock), so it is not covered above.
(cd crates/terreno && cargo test --locked)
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
