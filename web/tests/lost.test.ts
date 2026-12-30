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

test("two plots drawn on the map are the same orchard only if their ground may touch", () => {
  // About 1 ha each. 0.0045 degrees of latitude are 500 m.
  const one = { ...drawn, radius_km: 0.08 };
  assert.equal(mayBeSame(one, { ...one, lat: one.lat + 0.0045 }), false);
  // Drawn again over the same ground, a little off.
  assert.equal(mayBeSame(one, { ...one, lat: one.lat + 0.001 }), true);
  // Kept by an older version, without its size.
  assert.equal(mayBeSame(drawn, one), true);
});
