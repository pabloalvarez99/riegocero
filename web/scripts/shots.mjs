// Screenshots at phone and desktop size with headless Chromium, software drawing only.
// Usage: node scripts/shots.mjs http://127.0.0.1:PORT/?demo OUTDIR [es-CL|en-GB]
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findBrowser } from "./browser.mjs";

const [url, out, language = "es-CL"] = process.argv.slice(2);
const profile = mkdtempSync(join(tmpdir(), "shots-"));
const chrome = spawn(
  findBrowser() ?? "chromium",
  ["--headless=new", "--disable-gpu", "--ozone-platform=headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
  { stdio: "ignore" },
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await wait(100);
    try {
      port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
    } catch {}
  }
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) pending.get(m.id)?.(m.result);
    else if (m.method === "Runtime.exceptionThrown") console.log("EXCEPTION", m.params.exceptionDetails.exception?.description);
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      pending.set(++id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Runtime.enable");
  await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (shots)", acceptLanguage: language });
  for (const [name, width, height, scheme] of [
    ["phone", 360, 740, "light"],
    ["phone-dark", 360, 740, "dark"],
    ["desktop", 1280, 900, "light"],
  ]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    // A hidden tab draws no frames, and then a screenshot never answers.
    await send("Page.bringToFront");
    await send("Page.navigate", { url });
    await wait(1500);
    const { result } = await send("Runtime.evaluate", {
      expression: "[document.documentElement.scrollWidth, document.documentElement.scrollHeight]",
      returnByValue: true,
    });
    const [sw, sh] = result.value;
    if (sw > width) console.log(`${name}: horizontal overflow ${sw}px`);
    const shot = await send("Page.captureScreenshot", {
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: sh, scale: 1 },
    });
    writeFileSync(join(out, `${name}.png`), Buffer.from(shot.data, "base64"));
  }
  ws.close();
} finally {
  chrome.kill();
  await wait(300);
  rmSync(profile, { recursive: true, force: true });
}
