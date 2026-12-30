// Whose count was deleted: the hours are held back for that orchard, not for one far away.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mayBeSame } from "../src/lost.ts";

const ovalle = { comuna: "Ovalle:Coquimbo", lat: -30.6, lon: -71.2 };
const drawn = { comuna: null, lat: -30.72, lon: -70.95 };

test("deleting a drawn plot leaves an orchard in another part of the country its hours", () => {
  assert.equal(mayBeSame(drawn, { comuna: "Temuco:La Araucanía", lat: -38.74, lon: -72.59 }), false);
  // The same ground, told by its comuna this time: its count is still lost.
  assert.equal(mayBeSame(drawn, ovalle), true);
  assert.equal(mayBeSame(ovalle, drawn), true);
});

test("between two comunas the name decides, and what is not known counts as the same", () => {
  assert.equal(mayBeSame(ovalle, ovalle), true);
  assert.equal(mayBeSame(ovalle, { comuna: "Monte Patria:Coquimbo", lat: -30.69, lon: -70.96 }), false);
  assert.equal(mayBeSame(null, ovalle), true);
});
