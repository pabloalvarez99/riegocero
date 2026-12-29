// node --test exits 0 when its pattern matches nothing. This runs it, fails when nothing passed, and
// notes the count for the gate.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { note } from "./gate.mjs";

const dir = mkdtempSync(join(tmpdir(), "tests-"));
const tap = join(dir, "tap.txt");
const run = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "--test", "--test-reporter=spec", "--test-reporter-destination=stdout", "--test-reporter=tap", `--test-reporter-destination=${tap}`, ...process.argv.slice(2)],
  { cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: "inherit" },
);
let passed = 0;
try {
  passed = Number(/^# pass (\d+)$/m.exec(readFileSync(tap, "utf8"))?.[1] ?? 0);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (run.status !== 0) process.exit(run.status ?? 1);
if (passed === 0) {
  console.error(`tests: nothing passed for ${process.argv.slice(2).join(" ")}`);
  process.exit(1);
}
note("web", passed);
