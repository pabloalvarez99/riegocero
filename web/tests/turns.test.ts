import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { cardText } from "../src/sms.ts";
import { turnsText } from "../src/turns.ts";

// The test parcel on 2026-12-28, through the real engine.
const request: WaterRequest = {
  day: { latitude_deg: -30.6052, elevation_m: 281, day_of_year: 363, tmin_c: 14.4, tmax_c: 29.1, dew_c: 14.6, wind_ms: 2.06, wind_height_m: 10, solar_mj_m2: 32.62 },
  irrigation: { crop: "table_grape", stage: "mid", system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, soil: null, days_since_irrigation: 3, rain_mm: 0 },
};

async function card(req: WaterRequest) {
  const bytes = readFileSync(new URL("../src/generated/engine.wasm", import.meta.url));
  return irrigation((await load(bytes)).water(waterInput(req), req.irrigation.crop), "2026-12-28", req);
}

test("a dose that does not fit is divided, and the card and the message say so", async () => {
  const w = await card(request);
  assert.deepEqual(w.turns, { low: 1, high: 4 });
  const es = turnsText("es", w).join(" ");
  assert.match(es, /1 a 4 riegos/);
  assert.match(es, /haz 4 de \d+.*cada uno/);
  assert.match(es, /todos los días/);
  assert.match(turnsText("en", w).join(" "), /Do not apply it at once/);
  const sms = cardText("es", w.day, undefined, w, "today");
  assert.match(sms, /en 4 riegos/);
  assert.ok(sms.length <= 160, `${sms.length}: ${sms}`);
});

test("a dose that fits says nothing", async () => {
  const w = await card({ ...request, irrigation: { ...request.irrigation, system: "sprinkler", mm_per_hour: 5, soil: "loam" } });
  assert.deepEqual(turnsText("es", w), []);
  assert.doesNotMatch(cardText("es", w.day, undefined, w, "today"), /riegos/);
});
