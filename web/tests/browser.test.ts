import assert from "node:assert/strict";
import { test } from "node:test";
import { findBrowser } from "../scripts/browser.mjs";

const only = (path: string) => (p: string) => p === path;

test("CHROME wins", () => {
  assert.equal(findBrowser({ CHROME: "/x/chrome" }, "linux", () => false), "/x/chrome");
});

test("found by name on the path, in the macOS applications and in the Windows program files", () => {
  assert.equal(findBrowser({ PATH: "/a:/b" }, "linux", only("/b/chromium")), "/b/chromium");
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  assert.equal(findBrowser({ PATH: "" }, "darwin", only(mac)), mac);
  const win = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  assert.equal(findBrowser({ ProgramFiles: "C:\\Program Files" }, "win32", only(win)), win);
  assert.equal(findBrowser({ Path: "C:\\a;C:\\b" }, "win32", only("C:\\b\\chrome.exe")), "C:\\b\\chrome.exe");
});

test("none found is said, not guessed", () => {
  assert.equal(findBrowser({ PATH: "/a" }, "linux", () => false), undefined);
});
