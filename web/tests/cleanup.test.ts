// A cleanup that fails changes no verdict: what was red stays red for the same reason, what was
// green stays green.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ended, removed } from "../scripts/cleanup.mjs";

const helpers = new URL("../scripts/cleanup.mjs", import.meta.url).href;

/** A check in miniature, whose folder cannot be removed: it reports its failures after cleaning up. */
function check(failures: string[]) {
  const code = `
    import { removed } from ${JSON.stringify(helpers)};
    const failures = ${JSON.stringify(failures)};
    try {} finally {
      removed("profile", () => { throw new Error("ENOTEMPTY: still being written"); });
    }
    if (failures.length) { console.error(failures.join()); process.exit(1); }
    console.log("passed");
  `;
  return spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
}

test("a folder that cannot be removed leaves a green check green, and says so", () => {
  const run = check([]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /passed/);
  assert.match(run.stderr, /could not remove profile: ENOTEMPTY/);
});

test("a folder that cannot be removed does not hide what was red", () => {
  const run = check(["the warning is missing"]);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /the warning is missing/);
});

test("a process that ignores the request is killed, and its folder then goes", { timeout: 20000 }, async () => {
  const folder = mkdtempSync(join(tmpdir(), "cleanup-"));
  // Ignores SIGTERM and keeps writing, as a browser's helpers may for a moment.
  const writer = `
    process.on("SIGTERM", () => {});
    const { writeFileSync } = require("node:fs");
    let n = 0;
    setInterval(() => writeFileSync(require("node:path").join(${JSON.stringify(folder)}, "f" + n++), "x"), 5);
    console.log("writing");
  `;
  const child = spawn(process.execPath, ["-e", writer], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok) => child.stdout!.once("data", ok));
  writeFileSync(join(folder, "first"), "x");
  assert.equal(await ended(child, 300), true);
  assert.ok(child.exitCode !== null || child.signalCode !== null, "still running");
  assert.equal(removed(folder), true);
  assert.equal(existsSync(folder), false);
});
