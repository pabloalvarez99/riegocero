import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { cardText } from "../src/sms.ts";
import { dose, turnsText } from "../src/turns.ts";

// The test parcel on 2026-12-28, through the real engine.
const request: WaterRequest = {
  day: { latitude_deg: -30.6052, elevation_m: 281, day_of_year: 363, tmin_c: 14.4, tmax_c: 29.1, dew_c: 14.6, wind_ms: 2.06, wind_height_m: 10, solar_mj_m2: 32.62 },
  irrigation: { crop: "table_grape", stage: "mid", system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, soil: null, days_since_irrigation: 3, rain_mm: 0 },
};

async function card(req: WaterRequest) {
  const bytes = readFileSync(new URL("../src/generated/engine.wasm", import.meta.url));
  return irrigation((await load(bytes)).water(waterInput(req), req.irrigation.crop), "2026-12-28", req);
}

test("a dose that does not fit shows only today's part and says what comes next", async () => {
  const w = await card(request);
  assert.deepEqual(w.turns, { low: 1, high: 4 });
  assert.equal(dose(w).partial, true);
  assert.equal(dose(w).minutes!.high, w.minutes!.high / 4);
  const es = turnsText("es", w).join(" ");
  assert.match(es, /Hoy pon solo eso/);
  assert.match(es, /desde mañana riega todos los días/);
  assert.match(turnsText("en", w).join(" "), /Today apply only that/);
  const sms = cardText("es", w.day, undefined, w, "today");
  assert.match(sms, /hoy\. Desde mañana, todos los dias/);
  assert.ok(sms.length <= 160, `${sms.length}: ${sms}`);
});

test("a month without water does not turn into dozens of irrigations", async () => {
  const w = await card({ ...request, irrigation: { ...request.irrigation, days_since_irrigation: 30 } });
  assert.ok(w.turns.high > 20, `${w.turns.high}`);
  const words = [turnsText("es", w).join(" "), cardText("es", w.day, undefined, w, "today")].join(" ");
  assert.ok(!words.includes(String(w.turns.high)), words);
  // One part is a few hours of drip, not the hundred the whole shortfall would take.
  assert.ok(dose(w).minutes!.high < 8 * 60, `${dose(w).minutes!.high}`);
});

test("a dose that fits says nothing", async () => {
  const w = await card({ ...request, irrigation: { ...request.irrigation, system: "sprinkler", mm_per_hour: 5, soil: "loam" } });
  assert.deepEqual(turnsText("es", w), []);
  assert.doesNotMatch(cardText("es", w.day, undefined, w, "today"), /Desde/);
});
