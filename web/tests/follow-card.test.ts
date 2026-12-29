// A farmer who does exactly what the card says, for 14 hot days, on soil the card cannot see.
//
// Written by the reviewer without reading the fix it judges. The soil, the crop and the weather
// below come from FAO-56 and are computed here, not by the engine. Only `follow` touches the
// card: if the card gains a field, adapt that function and nothing else.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { dose, turnsText } from "../src/turns.ts";
import type { Irrigation } from "../src/water.ts";

/** What the card tells the farmer to do today and when to come back. */
function follow(w: Irrigation): { minutes: number; timesToday: number; everyDays: number } {
  const card = w as Irrigation & { runs_per_day?: number };
  // The interval is only advice when the card prints it; a card silent about the next time is
  // opened again the next day.
  const says = turnsText("es", w).length > 0;
  return { minutes: dose(w).minutes!.mid, timesToday: card.runs_per_day ?? 1, everyDays: says ? Math.max(1, w.interval_days) : 1 };
}

// FAO-56: table 12 (mid-season Kc, height) and table 22 (rooting depth range, depletion p).
const CROPS: [string, number, number, number, number, number][] = [
  // id, Kc mid, height m, root min m, root max m, p
  ["table_grape", 0.85, 2.0, 1.0, 2.0, 0.35],
  ["wine_grape", 0.7, 1.75, 1.0, 2.0, 0.45],
  ["avocado", 0.85, 3.0, 0.5, 1.0, 0.7],
  ["citrus", 0.6, 3.0, 1.1, 1.5, 0.5],
  ["olive", 0.7, 4.0, 1.2, 1.7, 0.65],
  ["walnut", 1.1, 4.5, 1.7, 2.4, 0.5],
  ["almond", 0.9, 5.0, 1.0, 2.0, 0.4],
  ["cherry", 0.95, 4.0, 1.0, 2.0, 0.5],
  ["peach", 0.9, 3.0, 1.0, 2.0, 0.5],
  ["alfalfa", 0.95, 0.7, 1.0, 2.0, 0.55],
  ["potato", 1.15, 0.6, 0.4, 0.6, 0.35],
  ["tomato", 1.15, 0.6, 0.7, 1.5, 0.4],
  ["lettuce", 1.0, 0.3, 0.3, 0.5, 0.3],
];

// FAO-56 table 19, available water m3/m3. A farmer who does not know has any of them.
const SOILS: [string | null, number, number][] = [
  ["sand", 0.05, 0.11],
  ["loamy_sand", 0.06, 0.12],
  ["sandy_loam", 0.11, 0.15],
  ["loam", 0.13, 0.18],
  ["silt_loam", 0.13, 0.19],
  ["clay_loam", 0.13, 0.18],
  ["clay", 0.12, 0.2],
  [null, 0.05, 0.2],
];

/** Table 20: share of the ground a drip line wets. */
const WETTED = [0.3, 0.4];
/** litres per hour, spacing along the line, between lines. */
const EMITTERS = [
  { l: 2, along: 0.5, between: 2 },
  { l: 4, along: 1, between: 3 },
  { l: 4, along: 1.5, between: 5 },
  { l: 8, along: 1, between: 1.5 },
];
const WEATHER = [
  { name: "hot, dry, windy", tmin: 18, tmax: 38, dew: 3, wind10: 5 },
  { name: "hot, calm", tmin: 16, tmax: 34, dew: 12, wind10: 1.5 },
];
const EFFICIENCY = 0.9;
const LATITUDE = -30.6;
const ELEVATION = 281;

const es = (t: number) => 0.6108 * Math.exp((17.27 * t) / (t + 237.3));

function extraterrestrial(day: number): number {
  const phi = (LATITUDE * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * day) / 365);
  const dec = 0.409 * Math.sin((2 * Math.PI * day) / 365 - 1.39);
  const ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
  return ((24 * 60) / Math.PI) * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
}

/** Reference and crop evapotranspiration, equations 6 and 62. */
function demand(day: number, w: (typeof WEATHER)[number], kcTable: number, height: number) {
  const ra = extraterrestrial(day);
  const solar = 0.75 * ra;
  const u2 = (w.wind10 * 4.87) / Math.log(67.8 * 10 - 5.42);
  const mean = (w.tmin + w.tmax) / 2;
  const gamma = 0.000665 * 101.3 * ((293 - 0.0065 * ELEVATION) / 293) ** 5.26;
  const slope = (4098 * es(mean)) / (mean + 237.3) ** 2;
  const ea = es(w.dew);
  const rso = (0.75 + 2e-5 * ELEVATION) * ra;
  const rnl = 4.903e-9 * (((w.tmax + 273.16) ** 4 + (w.tmin + 273.16) ** 4) / 2) * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * Math.min(solar / rso, 1) - 0.35);
  const et0 = (0.408 * slope * (0.77 * solar - rnl) + ((gamma * 900) / (mean + 273)) * u2 * ((es(w.tmin) + es(w.tmax)) / 2 - ea)) / (slope + gamma * (1 + 0.34 * u2));
  const rhMin = Math.min(80, Math.max(20, (100 * ea) / es(w.tmax)));
  const wind = Math.min(6, Math.max(1, u2));
  const kc = kcTable + (0.04 * (wind - 2) - 0.004 * (rhMin - 45)) * (height / 3) ** 0.3;
  return { etc: kc * et0, solar };
}

test("following the card for 14 hot days neither starves the crop nor floods the soil", async () => {
  const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
  const failures = { stressed: 0, short: 0, overflow: 0 };
  const examples: Record<string, string> = {};
  const failed = (kind: keyof typeof failures, what: string) => {
    failures[kind]++;
    examples[kind] ??= what;
  };
  let runs = 0;
  for (const [crop, kcTable, height, rootMin, rootMax, p] of CROPS) {
    for (let month = 1; month <= 12; month++) {
      const day = Math.round((month - 0.5) * 30.4);
      for (const weather of WEATHER) {
        const { etc, solar } = demand(day, weather, kcTable, height);
        for (const [soil, awLow, awHigh] of SOILS) {
          for (const e of EMITTERS) {
            const cards = new Map<number, ReturnType<typeof follow>>();
            const card = (since: number) => {
              let c = cards.get(since);
              if (!c) {
                const req: WaterRequest = {
                  day: { latitude_deg: LATITUDE, elevation_m: ELEVATION, day_of_year: day, tmin_c: weather.tmin, tmax_c: weather.tmax, dew_c: weather.dew, wind_ms: weather.wind10, wind_height_m: 10, solar_mj_m2: solar },
                  irrigation: { crop, stage: "mid", system: "drip", litres_per_hour: e.l, emitter_spacing_m: e.along, line_spacing_m: e.between, soil, days_since_irrigation: since, rain_mm: 0 },
                };
                c = follow(irrigation(engine.water(waterInput(req), crop), "2026-01-01", req));
                cards.set(since, c);
              }
              return c;
            };
            const rate = e.l / (e.along * e.between); // mm per hour
            for (const aw of [awLow, awHigh]) {
              for (const root of [rootMin, rootMax]) {
                for (const wetted of WETTED) {
                  runs++;
                  // What the wet bulb can lose before the crop suffers, mm over the field.
                  const raw = 1000 * aw * root * wetted * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - etc)));
                  const what = `${crop} ${soil ?? "unknown"} (aw ${aw}, root ${root} m, wetted ${wetted}), month ${month}, ${weather.name}, ${e.l} L/h ${e.along}x${e.between} m: demand ${etc.toFixed(1)} mm/day, holds ${raw.toFixed(1)} mm`;
                  // On the morning of day 1 the soil lacks yesterday's use, but never more than it
                  // can lose without stress: no card can undo harm already done.
                  let depletion = Math.min(etc, raw);
                  let delivered = 0;
                  let last = 0;
                  let next = 1;
                  let times = 1;
                  let stressed = false;
                  let flooded = false;
                  for (let d = 1; d <= 14; d++) {
                    const irrigate = d === next;
                    let net = 0;
                    if (irrigate) {
                      const c = card(d - last);
                      times = c.timesToday;
                      net = (c.minutes / 60) * rate * EFFICIENCY;
                      last = d;
                      next = d + c.everyDays;
                    } else {
                      times = 1;
                    }
                    for (let k = 0; k < times; k++) {
                      if (depletion > raw * 1.05) stressed = true;
                      if (net > raw * 1.05) flooded = true;
                      delivered += net;
                      depletion = Math.max(0, depletion - net);
                      depletion += etc / times;
                    }
                  }
                  if (stressed) failed("stressed", what);
                  if (flooded) failed("overflow", what);
                  // Fourteen days were consumed before the last morning's water.
                  if (delivered < 0.95 * etc * last) failed("short", `${what}; gave ${delivered.toFixed(1)} of ${(etc * last).toFixed(1)} mm`);
                }
              }
            }
          }
        }
      }
    }
  }
  const report = Object.entries(failures).map(([k, n]) => `${k}: ${n} of ${runs}${examples[k] ? `\n    e.g. ${examples[k]}` : ""}`).join("\n  ");
  assert.deepEqual(failures, { stressed: 0, short: 0, overflow: 0 }, `\n  ${report}`);
});
