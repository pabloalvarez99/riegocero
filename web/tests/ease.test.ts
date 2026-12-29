import assert from "node:assert/strict";
import { test } from "node:test";
import { easeUp } from "../src/ease.ts";
import { CROPS } from "../src/quick.ts";

test("only the three crops with a lower published treatment are told not to jump up", () => {
  assert.deepEqual(CROPS.filter((c) => easeUp("es", c)), ["table_grape", "avocado", "citrus"]);
  assert.match(easeUp("es", "avocado")!.text, /a unos 20 cm/);
  assert.match(easeUp("es", "citrus")!.text, /a 30 cm/);
  assert.match(easeUp("es", "avocado")!.quote!, /falta de agua o de oxígeno/);
  assert.equal(easeUp("en", "citrus")!.quote, undefined);
});
