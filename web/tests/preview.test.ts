import assert from "node:assert/strict";
import { test } from "node:test";
import { ideaKey, NOT_YET, previewRange, previewRequest, previewText } from "../src/preview.ts";

test("the range spans every stage, and one stage without a figure gives none", () => {
  assert.deepEqual(previewRange([{ low: 1, high: 2 }, { low: 3, high: 6 }]), [1, 6]);
  assert.equal(previewRange([{ low: 1, high: 2 }, null]), null);
  assert.equal(previewRange([]), null);
});

test("nothing is assumed about drippers or soil, and likely rain does not lower it", () => {
  const { day, irrigation } = previewRequest({ rain_chance_pct: 90 } as never, "citrus", "mid");
  assert.equal(day.rain_chance_pct, 0);
  assert.deepEqual([irrigation.litres_per_hour, irrigation.emitter_spacing_m, irrigation.soil, irrigation.mm_per_hour], [null, null, null, null]);
});

test("it says it is not yet how much to water, in both languages", () => {
  assert.match(NOT_YET.es, /no es cuánto regar.*No abras el riego/);
  assert.match(NOT_YET.en, /not yet how much to water.*Do not water/);
  assert.match(previewText("es", "citrus", "Ovalle", [2.5, 6]), /referencia.*Open-Meteo y si no llueve.*entre 2,5 y 6.*cuántas horas/);
  assert.match(previewText("en", "citrus", "Ovalle", [2.5, 6]), /reference.*Open-Meteo forecast and without rain.*between 2\.5 and 6.*how many hours/);
});

test("an idea from yesterday is not reused today", () => {
  assert.notEqual(ideaKey("es", "3", "citrus", "2026-12-29"), ideaKey("es", "3", "citrus", "2026-12-30"));
});
