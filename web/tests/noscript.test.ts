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
  for (const [number, times] of [["131", 2], ["132", 4]] as const) assert.equal(shown.match(new RegExp(`href="tel:${number}"`, "g"))?.length, times, number);
  // SENAPRED, on fires in buildings: get out, then call from outside; whoever cannot get out calls to be rescued.
  assert.match(t("es", "emergency"), /Si hay fuego, sal primero y llama al 132 desde afuera; si no puedes salir, llama y pide que te rescaten/);
  assert.match(t("en", "emergency"), /If there is a fire, get out first and call 132 from outside; if you cannot get out, call and ask to be rescued/);
  // Leaving a fire is read before any number to call for someone else.
  assert.match(t("es", "emergency"), /^Si hay fuego, sal primero.*Si alguien no responde o está grave, llama al 131.*si hay fuego, apenas estés afuera, sin esperar/);
  assert.match(t("en", "emergency"), /^If there is a fire, get out first.*If someone does not respond.*call 131.*in a fire, as soon as you are outside, without waiting/);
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

test("if the script never arrives, the ambulance and the fire brigade are still on the page", () => {
  const always = shown.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
  for (const number of ["131", "132"]) assert.ok(always.includes(`href="tel:${number}"`), number);
  for (const lang of ["es", "en"] as const) assert.ok(always.replace(/<[^>]+>/g, "").includes(t(lang, "emergency")), lang);
});
