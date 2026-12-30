import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CROPS } from "../src/quick.ts";
import { saltNote } from "../src/salt.ts";
import { shortWater } from "../src/shortwater.ts";

test("every crop on offer says when water must not lack, or that no source was found", () => {
  for (const crop of CROPS) {
    for (const lang of ["es", "en"] as const) assert.ok(shortWater(lang, crop).every((line) => line && !line.includes("undefined")), crop);
  }
  assert.match(shortWater("es", "blueberry")[0]!, /No encontramos una fuente/);
  assert.match(shortWater("es", "kiwi")[1]!, /no señala un momento seguro/);
  assert.match(saltNote("es"), /no considera la sal/);
});

// The whole text, not its first line: advice to cut added anywhere below must fail here.
test("for avocado nothing but «no safe moment is known» is said, in either language", () => {
  assert.deepEqual(shortWater("es", "avocado"), [
    "En palto no conocemos un momento seguro para recortar: en tres ensayos en el Limarí, regar menos bajó la producción en dos y no en uno, con resultados muy variables (INIA, Boletín 240).",
    "Es información de ensayos, no una orden; en tu huerto puede ser distinto.",
  ]);
  assert.deepEqual(shortWater("en", "avocado"), [
    "For avocado we know no safe moment to cut: in three Limarí trials, less water lowered the crop in two and not in one, with very uneven results (INIA, Boletín 240).",
    "This is what trials found, not an instruction; your orchard may differ.",
  ]);
});

// INIA's prose says 45% «of the water needed»; its table 7 says the trial's levels were water left
// in the soil. No figure can be turned into minutes, and none may read as a share of the card's.
test("for apple no share of the card's water is given", () => {
  assert.equal(shortWater("es", "apple")[1], "Donde menos duele: En la etapa media, desde unas 7 semanas después de floración hasta que el brote deja de crecer, un ensayo extranjero en Granny Smith pudo regar menos. La fuente no alcanza para decir cuántos minutos menos.");
  assert.equal(shortWater("en", "apple")[1], "Where it hurts least: In the middle stage, from about 7 weeks after bloom until shoot growth ends, a trial abroad on Granny Smith could water less. The source is not enough to say how many minutes less.");
  assert.doesNotMatch(readFileSync(new URL("../../docs/short-water.md", import.meta.url), "utf8"), /45 ?%/);
});

test("the source of the cuts is named as the one the card links to", () => {
  for (const file of ["../src/shortwater.ts", "../../docs/short-water.md"]) {
    const text = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(text, /La Platina/, file);
    assert.doesNotMatch(text, /Bolet[ií]n (INIA )?60/, file);
  }
});
