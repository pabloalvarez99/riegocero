import assert from "node:assert/strict";
import { test } from "node:test";
import { cropSource } from "../src/cropsource.ts";
import { CROPS } from "../src/quick.ts";

test("the line under the figure is in orchard words and still names its source", () => {
  for (const lang of ["es", "en"] as const)
    for (const crop of CROPS) {
      const line = cropSource(lang, crop);
      assert.doesNotMatch(line, /[Cc]oeficiente|[Cc]oefficient|FAO-56|CNR/, `${lang} ${crop}`);
      assert.match(line, /FAO|INIA/, `${lang} ${crop}`);
    }
});
