// The forecast promises rain every day and it never falls. The farmer told the page once that
// they irrigated yesterday and never corrects it; the page only has what it remembered. The crop
// must still not be left short, on the soil least able to hold water.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { daysSince, readLast, type Last } from "../src/waited.ts";

// id, root depth min m, depletion p: FAO-56 table 22.
const CROPS: [string, number, number][] = [
  ["table_grape", 1.0, 0.35], ["wine_grape", 1.0, 0.45], ["avocado", 0.5, 0.7], ["citrus", 1.1, 0.5],
  ["olive", 1.2, 0.65], ["walnut", 1.7, 0.5], ["almond", 1.0, 0.4], ["cherry", 1.0, 0.5], ["peach", 1.0, 0.5],
  ["alfalfa", 1.0, 0.55], ["potato", 0.4, 0.35], ["tomato", 0.7, 0.4], ["lettuce", 0.3, 0.3],
];
// Soil, lowest available water (table 19).
const SOILS: [string | null, number][] = [["sand", 0.05], ["loam", 0.13], ["clay", 0.12], [null, 0.05]];
// System, smallest share of the ground it wets, flow.
const SYSTEMS = [
  { system: "drip", wetted: 0.3, litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 2 },
  { system: "sprinkler", wetted: 1, mm_per_hour: 6 },
] as const;

test("rain that is promised and fails does not stress the crop", async () => {
  const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
  let waits = 0;
  const stressed: string[] = [];
  for (const [crop, root, p] of CROPS) {
    for (const [soil, aw] of SOILS) {
      for (const { wetted, ...system } of SYSTEMS) {
        for (const doy of [15, 105, 196, 288]) {
          const card = (since: number) => {
            const req: WaterRequest = {
              day: { latitude_deg: -30.6, elevation_m: 281, day_of_year: doy, tmin_c: 8, tmax_c: 20, dew_c: 7, wind_ms: 2, wind_height_m: 10, rain_forecast_mm: 60, rain_chance_pct: 100 },
              irrigation: { crop, stage: "mid", soil, days_since_irrigation: since, rain_mm: 0, ...system },
            };
            return irrigation(engine.water(waterInput(req), crop), "2026-01-01", req);
          };
          const etc = card(1).etc_mm;
          const raw = 1000 * aw * root * wetted * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - etc)));
          let depletion = Math.min(etc, raw);
          let last: Last | null = null;
          for (let d = 1; d <= 14; d++) {
            const today = `2026-01-${String(d).padStart(2, "0")}`;
            const since = daysSince(1, last, today);
            const w = card(since);
            last = { date: today, since, wait: w.wait };
            if (w.wait) waits++;
            else depletion = Math.max(0, depletion - w.net_mm);
            depletion += etc;
            // What is used today comes on top; past what the soil can lose the crop suffers.
            if (depletion - (w.wait ? 0 : etc) > raw * 1.05) {
              stressed.push(`${crop} ${soil} ${system.system} doy ${doy} day ${d}: lacks ${depletion.toFixed(1)}, holds ${raw.toFixed(1)}`);
              break;
            }
          }
        }
      }
    }
  }
  assert.deepEqual(stressed.slice(0, 5), [], `${stressed.length} parcels`);
  assert.ok(waits > 100, `the rule never waited: ${waits}`);
});

test("a day waited is added until the farmer answers again", () => {
  const waited: Last = { date: "2026-12-30", since: 1, wait: true };
  assert.equal(daysSince(1, null, "2026-12-30"), 1);
  assert.equal(daysSince(1, waited, "2026-12-30"), 1);
  assert.equal(daysSince(1, waited, "2027-01-01"), 3);
  assert.equal(daysSince(1, { ...waited, wait: false }, "2026-12-31"), 1);
});

test("a day waited is replaced in full even if the next day is much hotter", async () => {
  const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
  let waits = 0;
  for (const [crop] of CROPS) {
    for (const soil of ["loam", "clay", null]) {
      for (const tmax of [14, 18, 22, 26]) {
        const card = (since: number, hot: number, rain: boolean) => {
          const req: WaterRequest = {
            day: { latitude_deg: -30.6, elevation_m: 281, day_of_year: 288, tmin_c: 6 + hot, tmax_c: tmax + hot, dew_c: 5, wind_ms: 2, wind_height_m: 10, rain_forecast_mm: rain ? 60 : 0, rain_chance_pct: rain ? 100 : 0 },
            irrigation: { crop, stage: "mid", system: "sprinkler", mm_per_hour: 6, soil, days_since_irrigation: since, rain_mm: 0 },
          };
          return irrigation(engine.water(waterInput(req), crop), "2026-10-15", req);
        };
        const first = card(1, 0, true);
        if (!first.wait) continue;
        // Hotter the next day, by as much as keeps the crop's use within half again.
        let hot = 0;
        while (card(2, hot + 1, false).etc_mm <= 1.5 * first.etc_mm && hot < 20) hot++;
        const next = card(2, hot, false);
        waits++;
        assert.equal(next.partial, false, `${crop} ${soil} ${tmax}+${hot}: ${next.net_mm} of ${next.short_mm}`);
      }
    }
  }
  assert.ok(waits > 20, `the rule never waited: ${waits}`);
});

test("what was saved about the last card is not trusted blindly", () => {
  assert.equal(readLast(null), null);
  assert.equal(readLast("{}"), null);
  assert.equal(readLast('{"date":"ayer","since":1,"wait":true}'), null);
  assert.deepEqual(readLast('{"date":"2026-12-30","since":2,"wait":true}'), { date: "2026-12-30", since: 2, wait: true });
});
