import assert from "node:assert/strict";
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
