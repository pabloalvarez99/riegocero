import assert from "node:assert/strict";
import { test } from "node:test";
import { furrowNote } from "../src/furrow.ts";

test("a furrow card says the figure is typical and how to check it in the ground", () => {
  assert.match(furrowNote("es", "furrow")!.card, /45 llegan.*valor típico.*prueba de la mano.*faltó.*sobró/);
  assert.match(furrowNote("en", "furrow")!.card, /45 of every 100.*typical value.*hand test.*too little.*too much/);
  for (const lang of ["es", "en"] as const) assert.doesNotMatch(furrowNote(lang, "furrow")!.shared, /[^\x20-\x7e]/);
});

test("a furrow card says to go up little by little, and speaks of no earlier figure", () => {
  assert.match(furrowNote("es", "furrow")!.card, /no subas de golpe.*hasta dónde moja/);
  assert.doesNotMatch(furrowNote("es", "furrow")!.card, /subió|suponíamos/);
  assert.match(furrowNote("en", "furrow")!.card, /do not jump.*how deep it wets/);
  assert.doesNotMatch(furrowNote("en", "furrow")!.card, /went up|we assumed/);
});

test("no other system is told about furrows", () => {
  for (const system of ["drip", "micro", "sprinkler", null]) assert.equal(furrowNote("es", system), null);
});
