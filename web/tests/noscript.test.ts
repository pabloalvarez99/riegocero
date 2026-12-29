import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { soilWords } from "../src/soilcheck.ts";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
/** What a browser with the script off shows. */
const shown = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((m) => m[1]).join("");

test("without JavaScript the page says what it is for and where the official frost forecast is", () => {
  assert.match(shown, /calcula cuánto regar hoy/);
  assert.match(shown, /works out how much to water/);
  assert.match(shown, /href="https:\/\/climatologia\.meteochile\.gob\.cl\/application\/diarioe\/vistaMonitordeHeladas"/);
});

test("without JavaScript the hand test is told in the same words as on the card", () => {
  for (const lang of ["es", "en"] as const) {
    const said = soilWords(lang, null);
    for (const line of [said.water, said.has, said.bounce!]) assert.ok(shown.includes(line), line);
  }
});

test("before any script runs, the page says it gives no frost warnings and promises none", () => {
  const body = html.slice(html.indexOf('<main id="app">'));
  assert.match(body, /^<main id="app">\s*<p lang="es-CL"><strong>riegocero NO avisa heladas\. Para esta noche mira/);
  assert.match(shown, /riegocero does NOT warn of frost\. For tonight check/);
  assert.doesNotMatch(html, /avisa si|warns of/);
});
