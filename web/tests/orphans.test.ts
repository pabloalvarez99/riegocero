// A check that ends without closing its browser leaves none behind.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { test } from "node:test";

/** Processes whose command line names this profile. */
const alive = (profile: string) =>
  execFileSync("ps", ["-A", "-ww", "-o", "args="], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).split("\n").filter((line) => line.includes(profile)).length;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

const module = (path: string) => JSON.stringify(new URL(path, import.meta.url).href);
const script = (end: string) => `
  import { existsSync, mkdtempSync } from "node:fs";
  import { tmpdir } from "node:os";
  import { join } from "node:path";
  import { findBrowser } from ${module("../scripts/browser.mjs")};
  import { launch } from ${module("../scripts/cleanup.mjs")};
  const profile = mkdtempSync(join(tmpdir(), "orphan-"));
  launch(findBrowser(), ["--headless=new", "--disable-gpu", "--ozone-platform=headless", "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], profile, { stdio: "ignore" });
  while (!existsSync(join(profile, "DevToolsActivePort"))) await new Promise((ok) => setTimeout(ok, 100));
  console.log("profile=" + profile);
  ${end}
`;

/** Runs `end` in a process that holds a browser open, ends it that way and counts what is left. */
async function left(end: string, signal?: "SIGTERM" | "SIGINT") {
  const child = spawn(process.execPath, ["--input-type=module", "-e", script(end)], { stdio: ["pipe", "pipe", "inherit"] });
  const gone = new Promise((ok) => child.once("exit", ok));
  const profile = await new Promise<string>((ok, fail) => {
    let said = "";
    child.stdout!.on("data", (d) => {
      said += d;
      const found = /profile=(.*)\n/.exec(said);
      if (found) ok(found[1]!);
    });
    child.once("exit", () => fail(new Error("the script ended before its browser was up")));
  });
  assert.ok(alive(profile) > 0, "the browser is not seen, so finding none would prove nothing");
  if (signal) child.kill(signal);
  else child.stdin!.write("go\n");
  await gone;
  for (let i = 0; i < 100 && alive(profile); i++) await sleep(100);
  return alive(profile);
}

// Windows has no SIGTERM to catch and no `ps`.
const skip = process.platform === "win32" && "POSIX processes only";
const later = (what: string) => `process.stdin.once("data", () => { ${what} });`;
for (const [how, end, signal] of [
  ["a script that exits without close()", later("process.exit(0)"), undefined],
  ["a script that throws", later(`throw new Error("on purpose")`), undefined],
  ["a script stopped with SIGTERM", "setInterval(() => {}, 1000);", "SIGTERM"],
  ["a script stopped with SIGINT", "setInterval(() => {}, 1000);", "SIGINT"],
] as const) {
  test(`no browser is left by ${how}`, { timeout: 60_000, skip }, async () => {
    assert.equal(await left(end, signal), 0);
  });
}
