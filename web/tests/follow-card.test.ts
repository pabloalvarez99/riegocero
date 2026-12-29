// A farmer who does exactly what the card says, for 14 hot days, on soil the card cannot see.
//
// Written by the reviewer without reading the fix it judges. The soil, the crop and the weather
// below come from FAO-56 and are computed here, not by the engine. Only `follow` touches the
// card: if the card gains a field, adapt that function and nothing else. The card gives one
// instruction, the middle of the range; the ends are not offered as choices.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { turnsText } from "../src/turns.ts";
import type { Irrigation } from "../src/water.ts";

/**
 * The one instruction of the card: how many runs today and how long each lasts. `off` is how
 * wrong the figure turns out to be, as a share: the farmer's system gives that much more or less.
 */
function follow(w: Irrigation, off: number): { fits: boolean; minutes: number; timesToday: number; declared: number; errorPct: number | undefined } {
  const timesToday = Math.max(1, w.pulses);
  return {
    fits: w.fits,
    minutes: (w.minutes!.mid / timesToday) * (1 + off),
    timesToday,
    declared: w.efficiency!,
    // The card's "may be wrong by X %".
    errorPct: (w as Irrigation & { error_pct?: number }).error_pct,
  };
}

// FAO-56: table 12 (mid-season Kc, height) and table 22 (rooting depth range, depletion p).
/** Mid-season range accepted in Chile (CNR, Ley 18.450); avocado is INIA's figure, uncorrected. */
const CHILE: Record<string, [number, number]> = {
  table_grape: [1.0, 1.3], wine_grape: [0.5, 0.6], avocado: [0.75, 0.75], citrus: [0.65, 0.9], olive: [0.5, 0.8], walnut: [0.9, 1.1],
  almond: [0.95, 1.05], cherry: [1.0, 1.25], peach: [1.0, 1.15], alfalfa: [0.85, 1.0], potato: [1.0, 1.1], tomato: [1.0, 1.1],
};
const inChile = (crop: string, kc: number) => Math.min(CHILE[crop]?.[1] ?? kc, Math.max(CHILE[crop]?.[0] ?? kc, kc));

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
function demand(day: number, w: (typeof WEATHER)[number], crop: string, kcTable: number, height: number) {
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
  return { etc: inChile(crop, kc) * et0, solar };
}

interface Parcel {
  crop: string;
  soil: string | null;
  e: (typeof EMITTERS)[number];
  etc: number;
  /** Lowest and highest water-holding cases the card may be facing. */
  truths: { raw: number; what: string }[];
  ask: (since: number) => WaterRequest;
}

function* parcels(): Generator<Parcel> {
  for (const [crop, kcTable, height, rootMin, rootMax, p] of CROPS) {
    for (let month = 1; month <= 12; month++) {
      const day = Math.round((month - 0.5) * 30.4);
      for (const weather of WEATHER) {
        const { etc, solar } = demand(day, weather, crop, kcTable, height);
        for (const [soil, awLow, awHigh] of SOILS) {
          for (const e of EMITTERS) {
            const truths = [];
            for (const aw of [awLow, awHigh]) {
              for (const root of [rootMin, rootMax]) {
                for (const wetted of WETTED) {
                  // What the wet bulb can lose before the crop suffers, mm over the field.
                  const raw = 1000 * aw * root * wetted * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - etc)));
                  truths.push({ raw, what: `${crop} ${soil ?? "unknown"} (aw ${aw}, root ${root} m, wetted ${wetted}), month ${month}, ${weather.name}, ${e.l} L/h ${e.along}x${e.between} m: demand ${etc.toFixed(1)} mm/day, holds ${raw.toFixed(1)} mm` });
                }
              }
            }
            const ask = (since: number): WaterRequest => ({
              day: { latitude_deg: LATITUDE, elevation_m: ELEVATION, day_of_year: day, tmin_c: weather.tmin, tmax_c: weather.tmax, dew_c: weather.dew, wind_ms: weather.wind10, wind_height_m: 10, solar_mj_m2: solar },
              irrigation: { crop, stage: "mid", system: "drip", litres_per_hour: e.l, emitter_spacing_m: e.along, line_spacing_m: e.between, soil, days_since_irrigation: since, rain_mm: 0 },
            });
            yield { crop, soil, e, etc, truths, ask };
          }
        }
      }
    }
  }
}

/** Follow the card for 14 days on every soil, each parcel asked afresh every morning. */
async function season(off: number) {
  const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
  const count = { runs: 0, refused: 0, falseRefusals: 0, missedRefusals: 0, extraAdvice: 0, noError: 0, stressed: 0, short: 0, overflow: 0, wasted: 0 };
  const examples: Record<string, string> = {};
  const errors: number[] = [];
  const note = (kind: keyof typeof count, what: string) => {
    count[kind]++;
    examples[kind] ??= what;
  };
  for (const parcel of parcels()) {
    const { etc, e } = parcel;
    const rate = e.l / (e.along * e.between); // mm per hour
    const req = parcel.ask(1);
    const w = irrigation(engine.water(waterInput(req), parcel.crop), "2026-01-01", req);
    const c = follow(w, off);
    const first = parcel.truths[0]!.what;
    if (!c.fits) {
      // The sentence must be true of the very figure the card would have given, and of the crop.
      const hours = etc / c.declared / rate;
      count.refused += parcel.truths.length;
      if (w.minutes!.mid <= 24 * 60 || hours <= 24 * 0.98) note("falseRefusals", `${first}; needs ${hours.toFixed(1)} h`);
      // No depth and no "repeat every day" under a refusal.
      if (turnsText("es", w).length > 0) note("extraAdvice", `${first}: ${turnsText("es", w)[0]}`);
      continue;
    }
    if (w.minutes!.mid > 24 * 60) note("missedRefusals", `${first}; the figure is ${(w.minutes!.mid / 60).toFixed(1)} h`);
    if (c.errorPct === undefined || !(c.errorPct > 0)) note("noError", first);
    else errors.push(c.errorPct);
    const net = (c.minutes / 60) * rate * c.declared;
    for (const { raw, what } of parcel.truths) {
      count.runs++;
      // On the morning of day 1 the soil lacks yesterday's use, but never more than it can
      // lose without stress: no card can undo harm already done.
      let depletion = Math.min(etc, raw);
      let drained = 0;
      let stressed = false;
      for (let d = 1; d <= 14; d++) {
        for (let k = 0; k < c.timesToday; k++) {
          if (depletion > raw * 1.05) stressed = true;
          drained += Math.max(0, net - depletion);
          depletion = Math.max(0, depletion - net);
          depletion += etc / c.timesToday;
        }
      }
      const applied = 14 * c.timesToday * net;
      if (stressed) note("stressed", what);
      if (net > raw * 1.05) note("overflow", what);
      if (applied < 0.95 * 14 * etc) note("short", `${what}; gave ${applied.toFixed(1)} of ${(14 * etc).toFixed(1)} mm`);
      // Water that drains, beyond the losses the page already states.
      if (drained > 0.05 * applied) note("wasted", `${what}; ${((100 * drained) / applied).toFixed(0)} % drains`);
    }
  }
  errors.sort((a, b) => a - b);
  const report = () => Object.entries(count).map(([k, n]) => `${k}: ${n}${examples[k] ? `\n    e.g. ${examples[k]}` : ""}`).join("\n  ");
  return { count, report, errors };
}

test("following the card neither starves the crop, floods the soil nor wastes water", async () => {
  const { count, report } = await season(0);
  assert.deepEqual([count.stressed, count.short, count.overflow, count.wasted], [0, 0, 0, 0], report());
});

test("no card says the system cannot keep up when it can, or the other way round", async () => {
  const { count, report } = await season(0);
  assert.deepEqual([count.falseRefusals, count.missedRefusals], [0, 0], report());
});

test("a card that refuses gives no other instruction", async () => {
  const { count, report } = await season(0);
  assert.equal(count.extraAdvice, 0, report());
});

test("the card says how wrong its figure may be", async () => {
  const { count, report } = await season(0);
  assert.equal(count.noError, 0, report());
});

// Published, not judged: what an error of that size does to the crop. Until the card carries its
// own measured figure, a few sizes are shown.
test("what happens if the figure is wrong", async (t) => {
  const { errors } = await season(0);
  const sizes = errors.length ? [errors[errors.length >> 1]!, errors[errors.length - 1]!] : [10, 20, 30];
  for (const x of [...new Set(sizes)]) {
    for (const off of [-x / 100, x / 100]) {
      const { count } = await season(off);
      const pct = (n: number) => `${((100 * n) / count.runs).toFixed(0)} %`;
      t.diagnostic(`figure ${off < 0 ? "-" : "+"}${x.toFixed(0)} %: stress ${pct(count.stressed)}, short of water ${pct(count.short)}, drains over 5 % ${pct(count.wasted)}, one run overfills ${pct(count.overflow)}`);
    }
  }
});
