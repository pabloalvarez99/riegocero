// A whole season, September to April, with the forecast wrong the way it really is wrong.
//
// The card gets each morning the forecast made the day before (Open-Meteo previous runs), the
// model's account of the days gone, as the page does, and keeps its record with the page's own
// functions. The crop uses what the weather station of the place measured (FAO-56). The farmer
// does what the card says. Run from web/ after `npm run build`:
//
//   RIEGOCERO_DATA=... node --experimental-strip-types ../scripts/season.ts
import { readFileSync } from "node:fs";
import { irrigation, load, waterInput, type WaterRequest } from "../web/src/engine.ts";
import { missingPast, rebase, startOwed, status } from "../web/src/history.ts";
import { answer, mayWait, owed, recentUse, record, type Ledger, type PastDay } from "../web/src/ledger.ts";
import { pastWeather } from "../web/src/today.ts";

const ROOT = process.env.RIEGOCERO_DATA ?? "../data";
const STATIONS = ["TLH", "PICHA", "RPL", "INIA305", "INIA319", "INIA66"];
const SEASONS = [2024, 2025];

// FAO-56 tables 12 and 22, as web/tests/follow-correct.test.ts keeps them: id, Kc mid, height m,
// root min and max m, depletion p.
const CROPS: [string, number, number, number, number, number][] = [
  ["table_grape", 0.85, 2.0, 1.0, 2.0, 0.35], ["wine_grape", 0.7, 1.75, 1.0, 2.0, 0.45],
  ["avocado", 0.85, 3.0, 0.5, 1.0, 0.7], ["citrus", 0.6, 3.0, 1.1, 1.5, 0.5],
  ["olive", 0.7, 4.0, 1.2, 1.7, 0.65], ["walnut", 1.1, 4.5, 1.7, 2.4, 0.5],
  ["almond", 0.9, 5.0, 1.0, 2.0, 0.4], ["cherry", 0.95, 4.0, 1.0, 2.0, 0.5],
  ["peach", 0.9, 3.0, 1.0, 2.0, 0.5], ["alfalfa", 0.95, 0.7, 1.0, 2.0, 0.55],
  ["potato", 1.15, 0.6, 0.4, 0.6, 0.35], ["tomato", 1.15, 0.6, 0.7, 1.5, 0.4],
];
/** Mid-season range accepted in Chile (CNR); avocado is INIA's figure. */
const CHILE: Record<string, [number, number]> = {
  table_grape: [1.0, 1.3], wine_grape: [0.5, 0.6], citrus: [0.65, 0.9], olive: [0.5, 0.8], walnut: [0.9, 1.1],
  almond: [0.95, 1.05], cherry: [1.0, 1.25], peach: [1.0, 1.15], alfalfa: [0.85, 1.0], potato: [1.0, 1.1], tomato: [1.0, 1.1],
};
// FAO-56 table 19, available water m3/m3.
const SOILS: [string, number, number][] = [
  ["sand", 0.05, 0.11], ["loamy_sand", 0.06, 0.12], ["sandy_loam", 0.11, 0.15], ["loam", 0.13, 0.18],
  ["silt_loam", 0.13, 0.19], ["clay_loam", 0.13, 0.18], ["clay", 0.12, 0.2],
];
const WETTED = [0.3, 0.4];
const EMITTERS = [
  { l: 2, along: 0.5, between: 2 }, { l: 4, along: 1, between: 3 },
  { l: 4, along: 1.5, between: 5 }, { l: 8, along: 1, between: 1.5 },
];

interface Weather { tmin: number; tmax: number; dew: number; u2: number; solar: number }
interface Day { date: string; doy: number; month: number; truth: Weather; forecast: Weather; rain: number }

const es = (t: number) => 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
/** FAO-56 eq. 47, from the height measured to 2 m. */
const at2m = (u: number, z: number) => (u * 4.87) / Math.log(67.8 * z - 5.42);
const U10 = 1 / at2m(1, 10);
const next = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const dayOfYear = (date: string) => (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000 + 1;
const rows = (path: string) => {
  const [head, ...body] = readFileSync(path, "utf8").trim().split("\n").map((l) => l.split(","));
  return body.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])));
};

/** Crop use by FAO-56 equations 6 and 62, mm a day. */
function use(w: Weather, day: Day, lat: number, alt: number, crop: string, kcTable: number, height: number): number {
  const phi = (lat * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * day.doy) / 365);
  const dec = 0.409 * Math.sin((2 * Math.PI * day.doy) / 365 - 1.39);
  const ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
  const ra = ((24 * 60) / Math.PI) * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
  const mean = (w.tmin + w.tmax) / 2;
  const gamma = 0.000665 * 101.3 * ((293 - 0.0065 * alt) / 293) ** 5.26;
  const slope = (4098 * es(mean)) / (mean + 237.3) ** 2;
  const ea = es(w.dew);
  const rso = (0.75 + 2e-5 * alt) * ra;
  const rnl = 4.903e-9 * (((w.tmax + 273.16) ** 4 + (w.tmin + 273.16) ** 4) / 2) * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * Math.max(0.25, Math.min(w.solar / rso, 1)) - 0.35);
  const et0 = (0.408 * slope * (0.77 * w.solar - rnl) + ((gamma * 900) / (mean + 273)) * w.u2 * ((es(w.tmin) + es(w.tmax)) / 2 - ea)) / (slope + gamma * (1 + 0.34 * w.u2));
  const rhMin = Math.min(80, Math.max(20, (100 * ea) / es(w.tmax)));
  const adjusted = kcTable + (0.04 * (Math.min(6, Math.max(1, w.u2)) - 2) - 0.004 * (rhMin - 45)) * (height / 3) ** 0.3;
  const range = CHILE[crop];
  let kc = range ? Math.min(range[1], Math.max(range[0], adjusted)) : adjusted;
  if (crop === "avocado") kc = day.month >= 6 && day.month <= 10 ? 0.65 : 0.75;
  return Math.max(0, kc * et0);
}

/** The days of one season that the station and both model series cover; gaps repeat the day before. */
function season(code: string, year: number): { days: Day[]; filled: number; past: unknown } | null {
  const station = new Map<string, Record<string, { mean: number; min: number; max: number; z: number }>>();
  for (const r of rows(`${ROOT}/daily/${code}.csv`)) {
    if (Number(r.coverage) < 90) continue;
    const day = station.get(r.date!) ?? {};
    day[r.variable!] = { mean: Number(r.mean), min: Number(r.min), max: Number(r.max), z: Number(r.height_m) };
    station.set(r.date!, day);
  }
  const forecast = new Map(rows(`${ROOT}/forecast-daily/${code}.csv`).map((r) => [r.date!, { tmin: Number(r.tmin), tmax: Number(r.tmax), dew: Number(r.dew), u2: Number(r.wind10) / U10, solar: Number(r.solar_mj) }]));
  const past = JSON.parse(readFileSync(`${ROOT}/analysis/${code}.json`, "utf8")) as { daily: Record<string, unknown[]> };
  const rain = new Map(past.daily.time!.map((d, i) => [d as string, Number(past.daily.precipitation_sum![i] ?? 0)]));
  const days: Day[] = [];
  let filled = 0;
  let last: Weather | null = null;
  for (let date = `${year}-09-01`; date <= `${year + 1}-04-30`; date = next(date)) {
    const s = station.get(date);
    if (s?.ta && s.rh && s.wind && s.rs) {
      const ea = (s.rh.mean / 100) * ((es(s.ta.min) + es(s.ta.max)) / 2);
      const x = Math.log(ea / 0.6108);
      last = { tmin: s.ta.min, tmax: s.ta.max, dew: (237.3 * x) / (17.27 - x), u2: at2m(s.wind.mean, s.wind.z), solar: s.rs.mean * 0.0864 };
    } else filled++;
    const f = forecast.get(date);
    if (!last || !f) return null;
    days.push({ date, doy: dayOfYear(date), month: Number(date.slice(5, 7)), truth: last, forecast: f, rain: rain.get(date) ?? 0 });
  }
  return filled > 14 ? null : { days, filled, past };
}

interface Tally { seasons: number; days: number; thirsty: number; any: number; applied: number; used: number; drained: number; short: number; refused: number }
const empty = (): Tally => ({ seasons: 0, days: 0, thirsty: 0, any: 0, applied: 0, used: 0, drained: 0, short: 0, refused: 0 });

const engine = await load(readFileSync(new URL("../web/src/generated/engine.wasm", import.meta.url)));
const places = new Map(readFileSync(`${ROOT}/ceaza/stations.csv`, "utf8").split("\n").map((l) => l.split(",")).map((r) => [r[0]!, { lat: Number(r[2]), alt: Number(r[4]) }]));
const tallies = { real: new Map<string, Tally>(), perfect: new Map<string, Tally>() };
const covered: string[] = [];
/** Season totals of a reference use, mm, by the station and by the two model series, and rain. */
const sky = { station: 0, forecast: 0, past: 0, rain: 0, seasons: 0 };

for (const code of STATIONS) {
  for (const year of SEASONS) {
    const s = season(code, year);
    if (!s) continue;
    covered.push(`${code} ${year}-${(year + 1) % 100} (${s.filled} days filled)`);
    const { lat, alt } = places.get(code)!;
    const day = (d: Day, w: Weather): WaterRequest["day"] => ({ latitude_deg: lat, elevation_m: alt, day_of_year: d.doy, tmin_c: w.tmin, tmax_c: w.tmax, dew_c: w.dew, wind_ms: w.u2 * U10, wind_height_m: 10, solar_mj_m2: w.solar });
    // The days gone, read once with the page's own function.
    const gone = s.days.map((d) => pastWeather(s.past, lat, alt, new Date(`${d.date}T15:00:00Z`), "America/Santiago").slice(-14));
    const plain = (w: Weather, d: Day) => use(w, d, lat, alt, "", 1, 0);
    s.days.forEach((d, i) => {
      const q = gone[i + 1]?.at(-1)?.day ?? null;
      sky.station += plain(d.truth, d);
      sky.forecast += plain(d.forecast, d);
      sky.past += q ? plain({ tmin: q.tmin_c!, tmax: q.tmax_c!, dew: q.dew_c!, u2: q.wind_ms! / U10, solar: q.solar_mj_m2! }, d) : plain(d.truth, d);
      sky.rain += d.rain;
    });
    sky.seasons++;
    for (const [crop, kc, height, rootMin, rootMax, p] of CROPS) {
      const truth = s.days.map((d) => use(d.truth, d, lat, alt, crop, kc, height));
      for (const mode of ["real", "perfect"] as const) {
        const uses = new Map<string, number>();
        for (const known of [...SOILS.map((x) => x[0]), null]) {
          for (const e of EMITTERS) {
            const rate = e.l / (e.along * e.between);
            const base: WaterRequest["irrigation"] = { crop, stage: "mid", system: "drip", litres_per_hour: e.l, emitter_spacing_m: e.along, line_spacing_m: e.between, soil: known, days_since_irrigation: 1, rain_mm: 0 };
            const run = (req: WaterRequest, date: string) => irrigation(engine.water(waterInput(req), crop), date, req);
            let ledger: Ledger | null = null;
            let short = 0;
            let refused = 0;
            const cards = s.days.map((d, i) => {
              if (ledger) ledger = answer(ledger, s.days[i - 1]!.date, "yes");
              const past: PastDay[] = (mode === "real" ? gone[i]! : s.days.slice(Math.max(0, i - 14), i).map((x) => ({ date: x.date, day: day(x, x.truth), rain_mm: x.rain }))).map((q) => {
                let etc = uses.get(q.date);
                if (etc === undefined) uses.set(q.date, (etc = run({ day: { ...q.day, latitude_deg: lat, elevation_m: alt }, irrigation: base }, q.date).etc_mm));
                return { date: q.date, etc_mm: etc, rain_mm: q.rain_mm };
              });
              const today = day(d, mode === "real" ? d.forecast : d.truth);
              ledger ??= { owed0_mm: startOwed(1, 0, run({ day: today, irrigation: base }, d.date).etc_mm), log: [] };
              const state = status(ledger, d.date);
              if (state !== "new" && state !== "ready") throw new Error(`${d.date}: ${state}`);
              if (i > 0 && missingPast(ledger, past, d.date)) throw new Error(`${d.date}: past missing`);
              ledger = rebase(ledger, past, d.date);
              const w = run({ day: { ...today, rain_chance_pct: mayWait(ledger, d.date) ? null : 0 }, irrigation: { ...base, owed_mm: owed(ledger, past, d.date), recent_etc_mm: recentUse(past, d.date) } }, d.date);
              ledger = record(ledger, d.date, w.wait || !w.fits ? 0 : w.net_mm);
              if (w.falls_short) short++;
              if (!w.fits) refused++;
              const runs = w.wait || !w.fits ? 0 : w.pulses;
              return { runs, net: runs ? (w.minutes!.mid / 60) * rate * w.efficiency! : 0 };
            });
            for (const [soil, awLow, awHigh] of known ? SOILS.filter((x) => x[0] === known) : SOILS) {
              const key = `${crop},${known ? soil : "unknown"}`;
              const t = tallies[mode].get(key) ?? empty();
              tallies[mode].set(key, t);
              for (const aw of [awLow, awHigh]) for (const root of [rootMin, rootMax]) for (const wetted of WETTED) {
                let depletion = 0;
                let thirstyDays = 0;
                s.days.forEach((d, i) => {
                  const u = truth[i]!;
                  const raw = 1000 * aw * root * wetted * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - u)));
                  depletion = Math.max(0, depletion - (d.rain > 0.2 * u ? d.rain : 0));
                  const c = cards[i]!;
                  const parts = Math.max(1, c.runs);
                  let thirsty = false;
                  for (let k = 0; k < parts; k++) {
                    thirsty ||= depletion > raw * 1.05;
                    const net = c.net / parts;
                    t.applied += net;
                    t.drained += Math.max(0, net - depletion);
                    depletion = Math.max(0, depletion - net) + u / parts;
                  }
                  t.used += u;
                  if (thirsty) thirstyDays++;
                });
                t.seasons++;
                t.days += s.days.length;
                t.thirsty += thirstyDays;
                if (thirstyDays) t.any++;
                t.short += short;
                t.refused += refused;
              }
            }
          }
        }
      }
    }
    console.error(code, year, "done");
  }
}

const sum = (ts: Tally[]) => ts.reduce((a, t) => (Object.keys(a).forEach((k) => (a[k as keyof Tally] += t[k as keyof Tally])), a), empty());
const figures = (t: Tally) => ({
  thirsty: (242 * t.thirsty) / t.days,
  any: (100 * t.any) / t.seasons,
  extra: (100 * (t.applied - t.used)) / t.used,
  drained: (100 * t.drained) / t.applied,
  short: (100 * t.short) / t.days,
});
const row = (name: string, keys: string[]) => {
  const [r, q] = [tallies.real, tallies.perfect].map((m) => figures(sum(keys.map((k) => m.get(k)!))));
  console.log(`| ${name} | ${r!.thirsty.toFixed(1)} | ${q!.thirsty.toFixed(1)} | ${r!.any.toFixed(0)} % | ${r!.extra.toFixed(1)} % | ${q!.extra.toFixed(1)} % | ${r!.drained.toFixed(1)} % |`);
};
const keys = [...tallies.real.keys()];
const head = "| | Thirsty days a season | with perfect weather | Parcels with any | Water beyond use | with perfect weather | Drained below the roots |\n|---|---|---|---|---|---|---|";
const pct = (x: number) => `${x >= sky.station ? "+" : ""}${(100 * (x / sky.station - 1)).toFixed(0)} %`;
console.log(`Station seasons: ${covered.join("; ")}\n`);
console.log(`Reference use beside the station's: day-ahead forecast ${pct(sky.forecast)}, the model's days gone ${pct(sky.past)}. Rain a season: ${(sky.rain / sky.seasons).toFixed(0)} mm.\n\n${head}`);
row("all", keys);
console.log(`\n${head}`);
for (const [c] of CROPS) row(c, keys.filter((k) => k.startsWith(`${c},`)));
console.log(`\n${head}`);
for (const soil of [...SOILS.map((x) => x[0]), "unknown"]) row(soil, keys.filter((k) => k.endsWith(`,${soil}`)));
console.log(`\n| crop, soil | thirsty days | water beyond use |\n|---|---|---|`);
for (const [k, t] of tallies.real) {
  const f = figures(t);
  console.log(`| ${k.replace(",", ", ")} | ${f.thirsty.toFixed(1)} | ${f.extra.toFixed(1)} % |`);
}
console.log(`\nCard days that say the system cannot keep up: ${figures(sum([...tallies.real.values()])).short.toFixed(1)} %. Refused: ${sum([...tallies.real.values()]).refused}.`);
