#!/usr/bin/env bash
# The property tests with many more cases than the gate runs, and a new seed: for the nightly run.
# PROPERTIES_TIMES sets how many times more (default 50).
set -euo pipefail
cd "$(dirname "$0")/.."
export PROPERTIES_TIMES="${PROPERTIES_TIMES:-50}"
for crate in water frost; do
  cargo test --release --locked -p "riegocero-$crate" --test properties
done
(cd web && npm ci --no-audit --no-fund && node --experimental-strip-types --test tests/properties.test.ts)
