// Our dose beside the usual simple method (ET0 x tabulated Kc, no soil) and beside the depth
// table of FAO Irrigation Water Management Training Manual 4 (table 4):
// https://www.fao.org/4/t7202e/t7202e06.htm
//
// Run after `npm run wasm` in web/: node --experimental-strip-types scripts/compare_dose.ts
import { readFileSync } from "node:fs";
import { irrigation, load, waterInput, type WaterRequest } from "../web/src/engine.ts";

const engine = await load(readFileSync(new URL("../web/src/generated/engine.wasm", import.meta.url)));
const EFFICIENCY = 0.9;

// id, FAO-56 table 12 Kc mid, table 22 lowest rooting depth and p, TM4 rooting class (0 shallow, 2 deep).
const CROPS: [string, number, number, number, number][] = [
  ["table_grape", 0.85, 1.0, 0.35, 2], ["wine_grape", 0.7, 1.0, 0.45, 2], ["avocado", 0.85, 0.5, 0.7, 2],
  ["citrus", 0.6, 1.1, 0.5, 2], ["olive", 0.7, 1.2, 0.65, 2], ["walnut", 1.1, 1.7, 0.5, 2],
  ["almond", 0.9, 1.0, 0.4, 2], ["cherry", 0.95, 1.0, 0.5, 2], ["peach", 0.9, 1.0, 0.5, 2],
  ["alfalfa", 0.95, 1.0, 0.55, 2], ["potato", 1.15, 0.4, 0.35, 0], ["tomato", 1.15, 0.7, 0.4, 1],
  ["lettuce", 1.0, 0.3, 0.3, 0],
];
/** Engine soil, TM4 row (0 sandy, 1 loamy, 2 clayey), lowest available water of FAO-56 table 19. */
const SOILS: [string, number, number][] = [["sand", 0, 0.05], ["loam", 1, 0.13], ["clay", 2, 0.12]];
const TM4 = [[15, 30, 40], [20, 40, 60], [30, 50, 70]];
const EMITTERS = [[2, 0.5, 2], [4, 1, 3], [4, 1.5, 5], [8, 1, 1.5]] as const;
// Forecast-like days: day of year, tmin, tmax, dew, wind at 10 m, solar.
const DAYS = [
  [15, 14, 30, 12, 3, 28], [15, 18, 38, 3, 5, 29], [105, 10, 24, 9, 2, 17],
  [196, 4, 18, 3, 2, 10], [288, 9, 23, 7, 3, 22],
] as const;

const daily: number[] = [];
const rows = { cases: 0, pulses: 0, once: 0, drained: 0, cannot: 0, weekly: [] as number[], tm4: 0, tm4Over: 0, tm4Interval: [] as number[] };
for (const [crop, kc, root, p, rooting] of CROPS) {
  for (const [soil, row, available] of SOILS) {
    for (const [day_of_year, tmin, tmax, dew, wind, solar] of DAYS) {
      for (const [l, along, between] of EMITTERS) {
        const ask = (since: number) => {
          const req: WaterRequest = {
            day: { latitude_deg: -30.6, elevation_m: 281, day_of_year, tmin_c: tmin, tmax_c: tmax, dew_c: dew, wind_ms: wind, wind_height_m: 10, solar_mj_m2: solar },
            irrigation: { crop, stage: "mid", system: "drip", litres_per_hour: l, emitter_spacing_m: along, line_spacing_m: between, soil, days_since_irrigation: since, rain_mm: 0 },
          };
          return irrigation(engine.water(waterInput(req), crop), "d", req);
        };
        const w = ask(1);
        const simple = w.et0_mm * kc; // net mm a day
        rows.cases++;
        daily.push((w.gross_mm!.mid * EFFICIENCY) / simple);
        // The wet bulb of a drip line, FAO-56 tables 19, 20 (30 %) and 22.
        const holds = 1000 * available * root * 0.3 * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - w.etc_mm)));
        if (!w.fits) rows.cannot++;
        if (w.pulses > 1) rows.pulses++;
        if (simple > holds) {
          rows.once++;
          rows.drained += (simple - holds) / simple;
        }
        const week = ask(7);
        rows.weekly.push((week.gross_mm!.mid * EFFICIENCY) / (7 * simple));
        const depth = TM4[row]![rooting]!;
        rows.tm4++;
        if (depth > holds) rows.tm4Over++;
        rows.tm4Interval.push(depth / simple);
      }
    }
  }
}
const at = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.floor(q * (v.length - 1))]!.toFixed(2);
const spread = (v: number[]) => `median ${at(v, 0.5)}, 5th-95th ${at(v, 0.05)}-${at(v, 0.95)}, extremes ${at(v, 0)}-${at(v, 1)}`;
const pct = (n: number, of = rows.cases) => `${((100 * n) / of).toFixed(0)} %`;
console.log(`cases: ${rows.cases}
daily net, ours / (ET0 x tabulated Kc): ${spread(daily)}
irrigated a week ago, ours / (7 x ET0 x Kc): ${spread(rows.weekly)}
one day of the simple dose exceeds what the wet bulb holds: ${pct(rows.once)} (of that dose, ${pct(rows.drained, rows.once)} would drain)
our card splits into pulses: ${pct(rows.pulses)}
our card says the system cannot keep up: ${pct(rows.cannot)}
TM4 table 4 depth exceeds what the wet bulb holds: ${pct(rows.tm4Over, rows.tm4)}
TM4 interval (depth / ET0 x Kc), days: ${spread(rows.tm4Interval)}`);
