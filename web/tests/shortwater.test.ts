import assert from "node:assert/strict";
import { test } from "node:test";
import { CROPS } from "../src/quick.ts";
import { saltNote } from "../src/salt.ts";
import { shortWater } from "../src/shortwater.ts";

test("every crop on offer says when water must not lack, or that no source was found", () => {
  for (const crop of CROPS) {
    for (const lang of ["es", "en"] as const) assert.ok(shortWater(lang, crop).every((line) => line && !line.includes("undefined")), crop);
  }
  assert.match(shortWater("es", "avocado")[0]!, /no conocemos un momento seguro/);
  assert.match(shortWater("es", "blueberry")[0]!, /No encontramos una fuente/);
  assert.match(shortWater("es", "citrus")[1]!, /No encontramos dónde recortar/);
  assert.match(saltNote("es"), /no considera la sal/);
});
