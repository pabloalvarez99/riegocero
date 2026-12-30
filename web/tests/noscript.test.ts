import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { t } from "../src/i18n.ts";
import { soilWords } from "../src/soilcheck.ts";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
/** What a browser with the script off shows: all of the page's body. */
const shown = /<main id="app">([\s\S]*?)<\/main>/.exec(html)![1]!;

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

test("without JavaScript a person in danger is sent to the ambulance, and tonight's frost to the right map", () => {
  // SENAPRED sends a rescue to the fire brigade; 131 is the ambulance.
  for (const number of ["131", "132"]) assert.equal(shown.match(new RegExp(`href="tel:${number}"`, "g"))?.length, 2, number);
  // Whoever can leave a fire leaves and then calls; whoever cannot calls at once. No call waits for anything else.
  assert.equal(t("es", "emergency"), "Si hay fuego y puedes salir, sal primero y llama desde afuera; si no puedes salir, llama ya desde donde estés. Por fuego o para un rescate, llama al 132 (Bomberos); si alguien no responde o está grave, al 131 (ambulancia).");
  assert.equal(t("en", "emergency"), "If there is a fire and you can get out, get out first and call from outside; if you cannot get out, call now from where you are. For a fire or a rescue, call 132 (fire brigade); if someone does not respond or is badly ill or hurt, call 131 (ambulance).");
  for (const readme of ["README.md", "README.en.md"]) {
    const page = readFileSync(new URL(`../../${readme}`, import.meta.url), "utf8");
    assert.ok(page.includes(t(readme === "README.md" ? "es" : "en", "emergency")), readme);
  }
  // Each date of the map starts at 20:00 the evening before: before that hour one date is not the whole night.
  assert.match(t("es", "frostDate"), /dos fechas, la de hoy y la de mañana/);
  assert.match(t("en", "frostDate"), /two dates, today's and tomorrow's/);
  // At half past midnight «the coming night» may be the one that starts at sunset: one date alone would miss its frost.
  assert.doesNotMatch(t("es", "frostDate"), /medianoche/);
  assert.doesNotMatch(t("en", "frostDate"), /midnight/);
  for (const lang of ["es", "en"] as const) {
    assert.ok(html.includes(t(lang, "frostDate")), lang);
    assert.ok(shown.replace(/<[^>]+>/g, "").includes(t(lang, "emergency")), lang);
    assert.doesNotMatch(t(lang, "official"), /emergenc/i);
  }
});

test("with the count lost the card and its hand test give the same order", () => {
  assert.match(t("es", "owedLost"), /si toca regar, riega .*; si tiene agua, no riegues/);
  assert.match(t("en", "owedLost"), /if it is time to water, water .*; if it has water, do not/);
  for (const lang of ["es", "en"] as const) assert.doesNotMatch(t(lang, "owedLost"), /húmeda|moist/);
});

test("before any script runs, the page says it gives no frost warnings and promises none", () => {
  const body = html.slice(html.indexOf('<main id="app">'));
  assert.match(body, /^<main id="app">\s*<p lang="es-CL"><strong>riegocero NO avisa heladas\. Para esta noche mira/);
  assert.match(shown, /riegocero does NOT warn of frost\. For tonight check/);
  assert.doesNotMatch(html, /avisa si|warns of/);
});

test("if the script never arrives, the ambulance, the fire brigade and the frost notice are still on the page in both languages", () => {
  const always = shown.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
  for (const number of ["131", "132"]) assert.ok(always.includes(`href="tel:${number}"`), number);
  const text = always.replace(/<[^>]+>/g, "");
  for (const lang of ["es", "en"] as const) {
    assert.ok(text.includes(t(lang, "emergency")), lang);
    assert.ok(text.includes(t(lang, "frostDate")), lang);
  }
  assert.match(text, /riegocero NO avisa heladas\./);
  assert.match(text, /riegocero does NOT warn of frost\./);
  assert.equal(always.match(/href="[^"]*vistaMonitordeHeladas"/g)?.length, 2);
});
