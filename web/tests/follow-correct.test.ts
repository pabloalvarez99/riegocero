// The forecast is wrong the same way every day. Does the card correct itself from the weather that
// really happened and from what the farmer says they did?
//
// Written by the reviewer without seeing the calculation it judges. Truth (weather, soil, crop) is
// computed here from FAO-56. Only `follow` touches the card: it hands over what the page will know
// that morning and reads the instruction back. Adapt that function and nothing else.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { answer, mayWait, owed, recentUse, record, type Ledger, type PastDay } from "../src/ledger.ts";

interface Weather {
  tmin: number;
  tmax: number;
  dew: number;
  wind10: number;
  solar: number;
  dayOfYear: number;
}

/** A day already gone, as the page can know it. */
interface Past {
  date: string;
  /** What had been forecast, and what the weather really was. */
  forecast: Weather;
  weather: Weather;
  /** The answer to «¿Regaste ayer lo que decía?». */
  answer: "yes" | "less" | "no";
  /** Rain that fell, mm. */
  rainMm: number;
}

/** This morning. */
interface Today {
  date: string;
  forecast: Weather;
  rainForecastMm: number;
  rainChancePct: number;
  past: Past[];
}

type Engine = Awaited<ReturnType<typeof load>>;
type Ask = (today: Today) => WaterRequest;

/**
 * The card of that morning, as the page builds it: the record it keeps on the phone, the real use
 * of the days gone, computed by the engine itself, and the farmer's answers.
 */
function follow(engine: Engine, crop: string, today: Today, request: Ask) {
  const run = (req: WaterRequest) => irrigation(engine.water(waterInput(req), crop), today.date, req);
  // The first morning: nothing recorded yet.
  if (today.past.length === 0) phone = { owed0_mm: 0, log: [] };
  for (const p of today.past.slice(-1)) phone = answer(phone, p.date, p.answer);
  const past: PastDay[] = today.past.map((p) => {
    let use = used.get(p);
    if (use === undefined) used.set(p, (use = run(request({ ...today, forecast: p.weather, rainForecastMm: 0, rainChancePct: 0 })).etc_mm));
    return { date: p.date, etc_mm: use, rain_mm: p.rainMm };
  });
  const req = request(today);
  req.day.rain_forecast_mm = today.rainForecastMm;
  req.day.rain_chance_pct = mayWait(phone, today.date) ? today.rainChancePct : 0;
  req.irrigation.owed_mm = owed(phone, past, today.date);
  req.irrigation.recent_etc_mm = recentUse(past, today.date);
  const w = run(req);
  phone = record(phone, today.date, w.wait || !w.fits ? 0 : w.net_mm);
  const runs = w.wait || !w.fits ? 0 : w.pulses;
  return { fits: w.fits, runs, minutes: runs ? w.minutes!.mid / runs : 0, declared: w.efficiency!, fallsShort: w.falls_short };
}

let phone: Ledger = { owed0_mm: 0, log: [] };
const used = new WeakMap<Past, number>();

/** Mid-season range accepted in Chile (CNR, Ley 18.450); avocado is INIA's figure, uncorrected. */
const CHILE: Record<string, [number, number]> = {
  table_grape: [1.0, 1.3], wine_grape: [0.5, 0.6], avocado: [0.75, 0.75], citrus: [0.65, 0.9], olive: [0.5, 0.8], walnut: [0.9, 1.1],
  almond: [0.95, 1.05], cherry: [1.0, 1.25], peach: [1.0, 1.15], alfalfa: [0.85, 1.0], potato: [1.0, 1.1], tomato: [1.0, 1.1],
};
const inChile = (crop: string, kc: number) => Math.min(CHILE[crop]?.[1] ?? kc, Math.max(CHILE[crop]?.[0] ?? kc, kc));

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
const LATITUDE = -30.6;
const ELEVATION = 281;

const es = (t: number) => 0.6108 * Math.exp((17.27 * t) / (t + 237.3));

/** Reference and crop evapotranspiration, FAO-56 equations 6 and 62. */
function demand(w: Weather, crop: string, kcTable: number, height: number): number {
  const phi = (LATITUDE * Math.PI) / 180;
  const j = w.dayOfYear;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * j) / 365);
  const dec = 0.409 * Math.sin((2 * Math.PI * j) / 365 - 1.39);
  const ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
  const ra = ((24 * 60) / Math.PI) * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
  const u2 = (w.wind10 * 4.87) / Math.log(67.8 * 10 - 5.42);
  const mean = (w.tmin + w.tmax) / 2;
  const gamma = 0.000665 * 101.3 * ((293 - 0.0065 * ELEVATION) / 293) ** 5.26;
  const slope = (4098 * es(mean)) / (mean + 237.3) ** 2;
  const ea = es(w.dew);
  const rso = (0.75 + 2e-5 * ELEVATION) * ra;
  const rnl = 4.903e-9 * (((w.tmax + 273.16) ** 4 + (w.tmin + 273.16) ** 4) / 2) * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * Math.max(0.25, Math.min(w.solar / rso, 1)) - 0.35);
  const et0 = (0.408 * slope * (0.77 * w.solar - rnl) + ((gamma * 900) / (mean + 273)) * u2 * ((es(w.tmin) + es(w.tmax)) / 2 - ea)) / (slope + gamma * (1 + 0.34 * u2));
  const rhMin = Math.min(80, Math.max(20, (100 * ea) / es(w.tmax)));
  const kc = kcTable + (0.04 * (Math.min(6, Math.max(1, u2)) - 2) - 0.004 * (rhMin - 45)) * (height / 3) ** 0.3;
  return Math.max(0, inChile(crop, kc) * et0);
}

/** The weather that makes the crop use `factor` times what the forecast implies. */
function really(forecast: Weather, factor: number, crop: string, kc: number, height: number): Weather {
  if (factor === 1) return forecast;
  const bent = (k: number): Weather => ({
    ...forecast,
    tmax: Math.min(55, Math.max(forecast.tmin + 1, forecast.tmax + 12 * k)),
    wind10: Math.max(0, forecast.wind10 * (1 + 2.5 * k)),
    solar: Math.max(1, Math.min(34, forecast.solar * (1 + 0.6 * k))),
  });
  const goal = factor * demand(forecast, crop, kc, height);
  let [lo, hi] = [-1, 4];
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (demand(bent(mid), crop, kc, height) < goal) lo = mid;
    else hi = mid;
  }
  const w = bent(lo);
  assert.ok(Math.abs(demand(w, crop, kc, height) / goal - 1) < 0.02, `no weather gives ${factor} of this forecast`);
  return w;
}

const DAYS = 14;

interface Scenario {
  name: string;
  /** Real crop use over forecast crop use. */
  factor: number;
  answer: (d: number) => Past["answer"];
  /** Rain that falls, and rain announced, on day `d`. */
  rain: (d: number) => { fell: number; mm: number; chance: number };
}

const dry = () => ({ fell: 0, mm: 0, chance: 0 });
const always = () => "yes" as const;
/** What the farmer who answers "less" really gave. */
const GIVEN = { yes: 1, less: 0.5, no: 0 };

const SCENARIOS: Scenario[] = [
  { name: "forecast right", factor: 1, answer: always, rain: dry },
  { name: "forecast 30 % low", factor: 1 / 0.7, answer: always, rain: dry },
  { name: "forecast 30 % high", factor: 1 / 1.3, answer: always, rain: dry },
  { name: "30 % low, not watered every 4th day", factor: 1 / 0.7, answer: (d) => (d % 4 === 0 ? "no" : "yes"), rain: dry },
  { name: "half given every 3rd day", factor: 1, answer: (d) => (d % 3 === 0 ? "less" : "yes"), rain: dry },
  { name: "rain announced, never falls", factor: 1, answer: always, rain: () => ({ fell: 0, mm: 60, chance: 100 }) },
  { name: "30 % low, 20 mm fall on days 4 and 9", factor: 1 / 0.7, answer: always, rain: (d) => (d === 4 || d === 9 ? { fell: 20, mm: 20, chance: 90 } : { fell: 0, mm: 0, chance: 0 }) },
];

interface Outcome {
  stressed: boolean;
  /** Still stressed from day 4 on, when three days have been observed. */
  late: boolean;
  overfill: boolean;
  drains: number;
  /** Share of the water we applied that was lost because we had applied it: drained at once, or
   * in the room a later rain needed. */
  ours: number;
  /** Rain no card could have stored, more than the crop may ever lack, mm. */
  rainItself: number;
}

/** The soil is full on the first morning, or short one day's use as the card assumes. */
const START = process.env.START === "one-day" ? 1 : 0;

/** Fourteen days of a soil that holds `raw`, following `cards`. */
function live(s: Scenario, cards: ReturnType<typeof follow>[], rate: number, use: number, raw: number): Outcome {
  // The soil starts full: yesterday was watered, in pulses over the day.
  let depletion = START * use;
  let applied = 0;
  let drained = 0;
  let rainSpilled = 0;
  let rainItself = 0;
  const out: Outcome = { stressed: false, late: false, overfill: false, drains: 0, ours: 0, rainItself: 0 };
  for (let d = 1; d <= DAYS; d++) {
    const c = cards[d - 1]!;
    // Rain under 0.2 ET0 evaporates (FAO-56 chapter 8); the rest refills.
    const fell = s.rain(d).fell;
    const rain = fell > 0.2 * use ? fell : 0;
    // A crop that is never stressed lacks at most `raw`: rain beyond that is lost whatever we do.
    rainItself += Math.max(0, rain - raw);
    rainSpilled += Math.max(0, rain - depletion);
    depletion = Math.max(0, depletion - rain);
    const parts = Math.max(1, c.runs);
    const net = c.runs ? (c.minutes / 60) * rate * c.declared * GIVEN[s.answer(d)] : 0;
    for (let k = 0; k < parts; k++) {
      if (depletion > raw * 1.05) {
        out.stressed = true;
        if (d >= 4) out.late = true;
      }
      // Day one cannot be corrected: nothing has been observed yet.
      if (d > 1) {
        if (net > raw * 1.05) out.overfill = true;
        applied += net;
        drained += Math.max(0, net - depletion);
      }
      depletion = Math.max(0, depletion - net) + use / parts;
    }
  }
  out.drains = applied > 0 ? drained / applied : 0;
  out.ours = applied > 0 ? (drained + Math.max(0, rainSpilled - rainItself)) / applied : 0;
  out.rainItself = rainItself;
  return out;
}

async function season(s: Scenario) {
  const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
  const count = { runs: 0, refused: 0, stressed: 0, late: 0, idealStressed: 0, idealLate: 0, learnerStressed: 0, learnerLate: 0, avoidable: 0, refusedLater: 0, overDay: 0, silentShort: 0, overfill: 0, drains: 0, ours: 0, rainItself: 0, idealOurs: 0, worse: 0 };
  const examples: Record<string, string> = {};
  const note = (kind: keyof typeof count, what: string) => {
    count[kind]++;
    examples[kind] ??= what;
  };
  for (const [crop, kc, height, rootMin, rootMax, p] of CROPS) {
    for (let month = 1; month <= 12; month++) {
      const dayOfYear = Math.round((month - 0.5) * 30.4);
      for (const w of WEATHER) {
        const forecast: Weather = { tmin: w.tmin, tmax: w.tmax, dew: w.dew, wind10: w.wind10, solar: 0, dayOfYear };
        // Three quarters of the radiation outside the atmosphere: a clear day.
        const phi = (LATITUDE * Math.PI) / 180;
        const dec = 0.409 * Math.sin((2 * Math.PI * dayOfYear) / 365 - 1.39);
        const ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
        forecast.solar = 0.75 * ((24 * 60) / Math.PI) * 0.082 * (1 + 0.033 * Math.cos((2 * Math.PI * dayOfYear) / 365)) * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
        const truth = really(forecast, s.factor, crop, kc, height);
        const use = demand(truth, crop, kc, height);
        const told = demand(forecast, crop, kc, height);
        for (const [soil, awLow, awHigh] of SOILS) {
          for (const e of EMITTERS) {
            const rate = e.l / (e.along * e.between);
            const ask: Ask = (today) => ({
              day: { latitude_deg: LATITUDE, elevation_m: ELEVATION, day_of_year: today.forecast.dayOfYear, tmin_c: today.forecast.tmin, tmax_c: today.forecast.tmax, dew_c: today.forecast.dew, wind_ms: today.forecast.wind10, wind_height_m: 10, solar_mj_m2: today.forecast.solar },
              irrigation: { crop, stage: "mid", system: "drip", litres_per_hour: e.l, emitter_spacing_m: e.along, line_spacing_m: e.between, soil, days_since_irrigation: 1, rain_mm: 0 },
            });
            // The card does not know the soil it is on, so its instructions are the same on all.
            const past: Past[] = [];
            const cards: ReturnType<typeof follow>[] = [];
            // The yardstick: a card that knows everything that can be known that morning. It
            // gives the forecast use plus what is missing, in runs the smallest soil holds.
            const ideal: ReturnType<typeof follow>[] = [];
            let missing = 0;
            // Published beside it: the same, and the forecast scaled by how far it has been off.
            const learner: ReturnType<typeof follow>[] = [];
            let owed = 0;
            for (let d = 1; d <= DAYS; d++) {
              const date = `2026-01-${String(d).padStart(2, "0")}`;
              const rain = s.rain(d);
              const c = follow(engine, crop, { date, forecast, rainForecastMm: rain.mm, rainChancePct: rain.chance, past: [...past] }, ask);
              cards.push(c);
              const least = 1000 * awLow * rootMin * WETTED[0]! * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - (d > 1 ? use : told))));
              // No card can run the system more than 24 hours in a day.
              const most = 24 * rate * c.declared;
              const give = Math.min(told + missing, most);
              const runs = Math.ceil(give / least);
              ideal.push({ fits: true, fallsShort: use > most, runs, minutes: (give / runs / c.declared / rate) * 60, declared: c.declared });
              const scaled = Math.min((d > 1 ? use / told : 1) * told + owed, most);
              const n = Math.ceil(scaled / least);
              learner.push({ fits: true, fallsShort: use > most, runs: n, minutes: (scaled / n / c.declared / rate) * 60, declared: c.declared });
              const fell = rain.fell > 0.2 * use ? rain.fell : 0;
              owed = Math.max(0, Math.max(0, owed - fell) - scaled * GIVEN[s.answer(d)] + use);
              missing = Math.max(0, Math.max(0, missing - fell) - give * GIVEN[s.answer(d)] + use);
              past.push({ date, forecast, weather: truth, answer: s.answer(d), rainMm: rain.fell });
            }
            const first = `${crop} ${soil ?? "unknown"}, month ${month}, ${w.name}, ${e.l} L/h ${e.along}x${e.between} m`;
            if (!cards[0]!.fits) {
              count.refused++;
              continue;
            }
            if (cards.some((c) => !c.fits)) note("refusedLater", first);
            if (cards.some((c) => c.runs * c.minutes > 24 * 60 + 0.5)) note("overDay", first);
            // Once a day has been seen in which the crop used more than the system can give.
            if (use > 24 * rate * cards[0]!.declared * 1.02 && cards.slice(1).some((c) => !c.fallsShort)) note("silentShort", first);
            for (const aw of [awLow, awHigh]) {
              for (const root of [rootMin, rootMax]) {
                for (const wetted of WETTED) {
                  count.runs++;
                  const raw = 1000 * aw * root * wetted * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - use)));
                  const what = `${first} (aw ${aw}, root ${root} m, wetted ${wetted}): uses ${use.toFixed(1)}, forecast ${told.toFixed(1)} mm/day, holds ${raw.toFixed(1)} mm`;
                  const got = live(s, cards, rate, use, raw);
                  const best = live(s, ideal, rate, use, raw);
                  if (got.stressed) note("stressed", what);
                  if (got.late) note("late", what);
                  if (best.stressed) note("idealStressed", what);
                  if (best.late) note("idealLate", what);
                  const learnt = live(s, learner, rate, use, raw);
                  if (learnt.stressed) note("learnerStressed", what);
                  if (learnt.late) note("learnerLate", what);
                  // Stress that knowing the past would have spared the crop.
                  if (got.stressed && !best.stressed) note("avoidable", what);
                  if (got.overfill) note("overfill", what);
                  if (got.drains > 0.05) note("drains", `${what}; ${(100 * got.drains).toFixed(0)} %`);
                  if (got.ours > 0.05) note("ours", `${what}; ${(100 * got.ours).toFixed(0)} %`);
                  if (got.rainItself > 0) note("rainItself", what);
                  if (best.ours > 0.05) note("idealOurs", what);
                  // More than five points of the water above what the reference card loses.
                  if (got.ours > best.ours + 0.05) note("worse", what);
                }
              }
            }
          }
        }
      }
    }
  }
  return { count, examples };
}

const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(0)} %`;

for (const s of SCENARIOS) {
  test(s.name, async (t) => {
    const { count, examples } = await season(s);
    const of = (n: number) => `${n} (${pct(n, count.runs)})`;
    t.diagnostic(`${s.name}: stressed ${of(count.stressed)}, from day 4 ${of(count.late)}; ideal card ${of(count.idealStressed)}, from day 4 ${of(count.idealLate)}; avoidable ${count.avoidable}; also learning the bias ${of(count.learnerStressed)}, from day 4 ${of(count.learnerLate)}; drains over 5 % ${pct(count.drains, count.runs)}; lost by our watering over 5 % ${pct(count.ours, count.runs)}; some rain lost whatever we do ${pct(count.rainItself, count.runs)}; reference card loses over 5 % ${pct(count.idealOurs, count.runs)}; ours worse than it by 5 points ${pct(count.worse, count.runs)}; overfills ${count.overfill}; refused after day one ${count.refusedLater}; over 24 h ${count.overDay}; short and silent ${count.silentShort}; of ${count.runs}`);
    const report = Object.entries(examples).map(([k, v]) => `${k}: ${v}`).join("\n  ");
    assert.deepEqual(
      { avoidable: count.avoidable, overfill: count.overfill, refusedLater: count.refusedLater, overDay: count.overDay, silentShort: count.silentShort },
      { avoidable: 0, overfill: 0, refusedLater: 0, overDay: 0, silentShort: 0 },
      report,
    );
    // With nothing wrong there is nothing to waste.
    if (s.name === "forecast right") assert.equal(count.drains, 0, report);
  });
}
