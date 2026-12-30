import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { t } from "../src/i18n.ts";
import { soilWords } from "../src/soilcheck.ts";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const MONITOR = "https://climatologia.meteochile.gob.cl/application/diarioe/vistaMonitordeHeladas";
/** The notice as it was cross-checked: frost, fire or rescue, medical emergency. */
const SAID = {
  es: [
    "riegocero no avisa de heladas. Para esta noche y la madrugada, revisa hoy y mañana en el Monitor de Heladas de la Dirección Meteorológica de Chile.",
    "Incendio o rescate. Llama a Bomberos al 132. Si hay un incendio, sal si puedes hacerlo con seguridad y llama desde afuera. Si no puedes salir, llama al 132 de inmediato y di dónde estás.",
    "Urgencia médica. Si alguien no responde, le cuesta respirar o está gravemente enfermo o herido, llama de inmediato al 131 (SAMU). Si hacen falta ambos servicios, dilo en la primera llamada y, si hay alguien más, pídele que llame al otro número.",
  ],
  en: [
    "riegocero does not issue frost warnings. For tonight and early tomorrow morning, check both dates on the Chilean Meteorological Directorate’s Frost Monitor (in Spanish).",
    "Fire or rescue. Call the fire brigade at 132. If there’s a fire, get out if you can do so safely and call from outside. If you can’t get out, call 132 immediately and say where you are.",
    "Medical emergency. If someone is unresponsive, has trouble breathing, or is seriously ill or injured, call 131 (ambulance) immediately. If you need both services, say so on the first call and, if someone else is there, ask them to call the other number.",
  ],
} as const;
/** As read, without tags or Markdown marks. */
const plain = (text: string) => text.replace(/<[^>]+>/g, "").replace(/^> ?/gm, "").replace(/\*\*/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
/** The same words as the app puts them together. */
const app = (lang: "es" | "en") => [
  `${t(lang, "frostNone")} ${t(lang, "frostLook")} ${t(lang, "frostOfficial")}.`,
  `${t(lang, "fireTitle")} ${t(lang, "fire")}`,
  `${t(lang, "medicalTitle")} ${t(lang, "medical")}`,
];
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

test("the frost notice, the fire brigade and the ambulance are told word for word everywhere", () => {
  for (const lang of ["es", "en"] as const) {
    assert.deepEqual(app(lang), [...SAID[lang]], lang);
    const readme = plain(readFileSync(new URL(`../../${lang === "es" ? "README.md" : "README.en.md"}`, import.meta.url), "utf8"));
    for (const line of SAID[lang]) {
      assert.ok(plain(shown).includes(line), line);
      assert.ok(readme.includes(line), line);
    }
  }
  // Both numbers call with a tap, and the monitor's own page is one tap away.
  for (const number of ["131", "132"]) assert.equal(shown.match(new RegExp(`href="tel:${number}"`, "g"))?.length, 2, number);
  for (const readme of ["README.md", "README.en.md"]) {
    const page = readFileSync(new URL(`../../${readme}`, import.meta.url), "utf8");
    for (const link of ["(tel:131)", "(tel:132)", `(${MONITOR})`]) assert.ok(page.includes(link), `${readme} ${link}`);
  }
  for (const lang of ["es", "en"] as const) assert.doesNotMatch(t(lang, "official"), /emergenc/i);
});

test("with the count lost the card and its hand test give the same order", () => {
  assert.match(t("es", "owedLost"), /si toca regar, riega .*; si tiene agua, no riegues/);
  assert.match(t("en", "owedLost"), /if it is time to water, water .*; if it has water, do not/);
  for (const lang of ["es", "en"] as const) assert.doesNotMatch(t(lang, "owedLost"), /húmeda|moist/);
});

test("before any script runs, the page says it gives no frost warnings and promises none", () => {
  const body = html.slice(html.indexOf('<main id="app">'));
  assert.match(body, /^<main id="app">\s*<p lang="es-CL"><strong>riegocero no avisa de heladas\.<\/strong>/);
  assert.doesNotMatch(html, /avisa si|warns of/);
});

test("if the script never arrives, the ambulance, the fire brigade and the frost notice are still on the page in both languages", () => {
  const always = shown.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
  for (const number of ["131", "132"]) assert.ok(always.includes(`href="tel:${number}"`), number);
  for (const lang of ["es", "en"] as const) for (const line of SAID[lang]) assert.ok(plain(always).includes(line), line);
  assert.equal(always.match(/href="[^"]*vistaMonitordeHeladas"/g)?.length, 2);
});
