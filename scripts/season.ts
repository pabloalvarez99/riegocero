// A whole season, September to April, with the forecast wrong the way it really is wrong.
//
// The card gets each morning the forecast made the day before (Open-Meteo previous runs), the
// model's account of the days gone, as the page does, and keeps its record with the page's own
// functions. The crop uses what the weather station of the place measured (FAO-56). The farmer
// does what the card says. Run from web/ after `npm run build`:
//
//   RIEGOCERO_DATA=... node --experimental-strip-types ../scripts/season.ts
//
// With CAUSES=1 it turns one thing off at a time, to find where the water over and the potato's
// thirst come from. With ZONE=1 it fits and tries one factor for the zone, by the rule written in
// docs/zone-correction.md. With SPLIT=1 it tries finer runs with the same water, by the rule in
// docs/split-runs.md.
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
const CAUSES = process.env.CAUSES === "1";
/** `recent`: the card sizes today by the last three days. `rain`: none anywhere, or counted whole by the record. */
interface Mode { name: string; weather: "real" | "perfect"; recent: boolean; rain: "as is" | "none" | "whole" }
const mode = (name: string, weather: Mode["weather"], recent = true, rain: Mode["rain"] = "as is"): Mode => ({ name, weather, recent, rain });
const MODES = CAUSES
  ? [mode("perfect weather", "perfect"), mode("today's use, not the last three days'", "perfect", false), mode("no rain", "perfect", true, "none"), mode("record counts all the rain", "perfect", true, "whole"), mode("today's use and no rain", "perfect", false, "none")]
  : [mode("real", "real"), mode("perfect", "perfect")];
const ZONE = process.env.ZONE === "1";
if (ZONE) MODES.splice(0, MODES.length, mode("real", "real"));
/** The two halves of docs/zone-correction.md: other places and another year. */
const HALVES: [string, number][][] = [
  [["TLH", 2024], ["INIA305", 2024], ["INIA66", 2024]],
  [["PICHA", 2025], ["RPL", 2025], ["INIA319", 2025]],
];
const half = (code: string, year: number) => HALVES.findIndex((h) => h.some(([c, y]) => c === code && y === year));
/** Parcels of each half, as the card says and with the other half's factor. */
const tried = new Map<string, Tally>();
const SPLIT = process.env.SPLIT === "1";
const RULES: [string, (runs: number) => number][] = [
  ["as is", (n) => n],
  ["doubled, to 6 at most", (n) => (n < 2 ? n : Math.max(n, Math.min(2 * n, 6)))],
  ["doubled, no cap", (n) => (n < 2 ? n : 2 * n)],
];
const splits = new Map<string, Tally>();
const changed = { days: 0, all: 0, most: 0 };
const tallies = new Map(MODES.map((m) => [m.name, new Map<string, Tally>()]));
/** One parcel through one season. */
const parcels: { name: string; thirsty: number; extra: number }[] = [];
/** Card's own crop use against the truth's, mm, by mode. */
const own = new Map(MODES.map((m) => [m.name, { card: 0, truth: 0 }]));
/** Potato with perfect weather: thirsty days, by how the same water is split and by what the ground is. */
const potato = new Map<string, { days: number; seasons: number }>();
const count = (key: string, days: number) => {
  const c = potato.get(key) ?? { days: 0, seasons: 0 };
  potato.set(key, c);
  c.days += days;
  c.seasons++;
};
const covered: string[] = [];
/** Season totals of a reference use, mm, by the station and by the two model series, and rain. */
const sky = { station: 0, forecast: 0, past: 0, rain: 0, seasons: 0 };

/** Reference use over a half: by the stations, and by the model's days gone. */
function ratio(h: [string, number][]): number {
  let station = 0;
  let model = 0;
  for (const [code, year] of h) {
    const s = season(code, year);
    if (!s) continue;
    const { lat, alt } = places.get(code)!;
    s.days.forEach((d) => {
      const q = pastWeather(s.past, lat, alt, new Date(`${next(d.date)}T15:00:00Z`), "America/Santiago").at(-1)!.day;
      station += use(d.truth, d, lat, alt, "", 1, 0);
      model += use({ tmin: q.tmin_c!, tmax: q.tmax_c!, dew: q.dew_c!, u2: q.wind_ms! / U10, solar: q.solar_mj_m2! }, d, lat, alt, "", 1, 0);
    });
  }
  return station / model;
}
const factor = ZONE ? HALVES.map((h) => Math.round(100 * ratio(h)) / 100) : [];
if (ZONE) console.log(`Station over model, one season at a time: ${HALVES.flat().filter(([c, y]) => season(c, y)).map((x) => `${x[0]} ${x[1]} ${ratio([x]).toFixed(3)}`).join(", ")}.`);

for (const code of STATIONS) {
  for (const year of SEASONS) {
    if (ZONE && half(code, year) < 0) continue;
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
      for (const m of MODES) {
        const uses = new Map<string, number>();
        const all = !CAUSES || crop === "potato";
        for (const known of all ? [...SOILS.map((x) => x[0]), null] : ["loam"]) {
          for (const e of all ? EMITTERS : [EMITTERS[1]!]) {
            const rate = e.l / (e.along * e.between);
            const base: WaterRequest["irrigation"] = { crop, stage: "mid", system: "drip", litres_per_hour: e.l, emitter_spacing_m: e.along, line_spacing_m: e.between, soil: known, days_since_irrigation: 1, rain_mm: 0 };
            const run = (req: WaterRequest, date: string) => irrigation(engine.water(waterInput(req), crop), date, req);
            let ledger: Ledger | null = null;
            let short = 0;
            let refused = 0;
            const cards = s.days.map((d, i) => {
              if (ledger) ledger = answer(ledger, s.days[i - 1]!.date, "yes");
              const past: PastDay[] = (m.weather === "real" ? gone[i]! : s.days.slice(Math.max(0, i - 14), i).map((x) => ({ date: x.date, day: day(x, x.truth), rain_mm: x.rain }))).map((q) => {
                let etc = uses.get(q.date);
                if (etc === undefined) uses.set(q.date, (etc = run({ day: { ...q.day, latitude_deg: lat, elevation_m: alt }, irrigation: base }, q.date).etc_mm));
                const fell = q.rain_mm ?? 0;
                // The record takes half less 1 mm: twice (rain + 1) makes it take all of it.
                return { date: q.date, etc_mm: etc, rain_mm: m.rain === "none" ? 0 : m.rain === "whole" && fell > 0 ? 2 * (fell + 1) : q.rain_mm };
              });
              const today = day(d, m.weather === "real" ? d.forecast : d.truth);
              ledger ??= { owed0_mm: startOwed(1, 0, run({ day: today, irrigation: base }, d.date).etc_mm), log: [] };
              const state = status(ledger, d.date);
              if (state !== "new" && state !== "ready") throw new Error(`${d.date}: ${state}`);
              if (i > 0 && missingPast(ledger, past, d.date)) throw new Error(`${d.date}: past missing`);
              ledger = rebase(ledger, past, d.date);
              const w = run({ day: { ...today, rain_chance_pct: mayWait(ledger, d.date) ? null : 0 }, irrigation: { ...base, owed_mm: owed(ledger, past, d.date), recent_etc_mm: m.recent ? recentUse(past, d.date) : null } }, d.date);
              ledger = record(ledger, d.date, w.wait || !w.fits ? 0 : w.net_mm);
              if (w.falls_short) short++;
              if (!w.fits) refused++;
              const runs = w.wait || !w.fits ? 0 : w.pulses;
              return { runs, net: runs ? (w.minutes!.mid / 60) * rate * w.efficiency! : 0, etc: w.etc_mm };
            });
            for (const [soil, awLow, awHigh] of known ? SOILS.filter((x) => x[0] === known) : SOILS) {
              const key = `${crop},${known ? soil : "unknown"}`;
              const t = tallies.get(m.name)!.get(key) ?? empty();
              tallies.get(m.name)!.set(key, t);
              cards.forEach((c, i) => {
                own.get(m.name)!.card += c.etc;
                own.get(m.name)!.truth += truth[i]!;
              });
              for (const aw of [awLow, awHigh]) for (const root of [rootMin, rootMax]) for (const wetted of WETTED) {
                const live = (split: number, k = 1, rule = (n: number) => n) => {
                  let depletion = 0;
                  const out = { thirsty: 0, applied: 0, used: 0, drained: 0 };
                  s.days.forEach((d, i) => {
                    const u = truth[i]!;
                    const raw = 1000 * aw * root * wetted * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - u)));
                    const rain = m.rain === "none" ? 0 : d.rain;
                    depletion = Math.max(0, depletion - (rain > 0.2 * u ? rain : 0));
                    const c = cards[i]!;
                    const parts = Math.max(1, rule(c.runs)) * split;
                    let thirsty = false;
                    for (let n = 0; n < parts; n++) {
                      thirsty ||= depletion > raw * 1.05;
                      const net = (k * c.net) / parts;
                      out.applied += net;
                      out.drained += Math.max(0, net - depletion);
                      depletion = Math.max(0, depletion - net) + u / parts;
                    }
                    out.used += u;
                    if (thirsty) out.thirsty++;
                  });
                  return out;
                };
                const got = live(1);
                if (SPLIT) {
                  for (const [name, rule] of RULES) {
                    const o = live(1, 1, rule);
                    const key = `${m.name},${name},${crop},${soil}${known ? "" : " not told"}`;
                    const z = splits.get(key) ?? empty();
                    splits.set(key, z);
                    z.seasons++;
                    z.days += s.days.length;
                    z.thirsty += o.thirsty;
                    if (o.thirsty) z.any++;
                    z.applied += o.applied;
                    z.used += o.used;
                    z.drained += o.drained;
                  }
                  for (const c of cards) {
                    changed.all++;
                    if (RULES[1]![1](c.runs) !== c.runs) changed.days++;
                    changed.most = Math.max(changed.most, c.runs);
                  }
                }
                if (ZONE) {
                  const h = half(code, year);
                  for (const [name, o] of [["as is", got], ["corrected", live(1, factor[1 - h]!)]] as const) {
                    for (const key of [`${h},${name},all`, `${h},${name},${crop}`]) {
                      const z = tried.get(key) ?? empty();
                      tried.set(key, z);
                      z.seasons++;
                      z.days += s.days.length;
                      z.thirsty += o.thirsty;
                      if (o.thirsty) z.any++;
                      z.applied += o.applied;
                      z.used += o.used;
                      z.drained += o.drained;
                    }
                  }
                }
                t.seasons++;
                t.days += s.days.length;
                t.thirsty += got.thirsty;
                if (got.thirsty) t.any++;
                t.applied += got.applied;
                t.used += got.used;
                t.drained += got.drained;
                t.short += short;
                t.refused += refused;
                if (m.name === "real") parcels.push({ name: `${crop}, ${soil}${known ? "" : " (not told)"}, ${code} ${year}, ${e.l} L/h ${e.along}x${e.between} m, holds ${aw}, roots ${root} m, wets ${wetted}`, thirsty: got.thirsty, extra: (100 * (got.applied - got.used)) / got.used });
                if (CAUSES && crop === "potato" && m.name === "perfect weather" && known) {
                  for (const split of [1, 2, 4, 8]) count(`split ${split}`, live(split).thirsty);
                  count(`soil ${soil}`, got.thirsty);
                  count(`available water ${aw === awLow ? "low" : "high"} end`, got.thirsty);
                  count(`roots ${root} m`, got.thirsty);
                  count(`wetted ${wetted}`, got.thirsty);
                }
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
if (SPLIT) {
  for (const m of MODES) {
    console.log(`Weather ${m.name}\n\n| Rule | Thirsty days | Potato in sand | Water beyond use | Drained | Crop and soil gaining most |\n|---|---|---|---|---|---|`);
    const keys = [...splits.keys()].filter((k) => k.startsWith(`${m.name},as is,`)).map((k) => k.split(",").slice(2).join(","));
    for (const [name] of RULES) {
      const of = (ks: string[]) => figures(sum(ks.map((k) => splits.get(`${m.name},${name},${k}`)!)));
      const f = of(keys);
      const gains = keys.map((k) => [k, of([k]).thirsty - figures(splits.get(`${m.name},as is,${k}`)!).thirsty] as const).sort((a, b) => b[1] - a[1])[0]!;
      console.log(`| ${name} | ${f.thirsty.toFixed(2)} | ${of(["potato,sand", "potato,sand not told"]).thirsty.toFixed(1)} | ${f.extra.toFixed(2)} % | ${f.drained.toFixed(1)} % | ${gains[1] > 0 ? `${gains[0]} +${gains[1].toFixed(2)}` : "none"} |`);
    }
    console.log("");
  }
  console.log(`Card days changed by the capped rule: ${((100 * changed.days) / changed.all).toFixed(1)} %. Most runs the card asks today: ${changed.most}.`);
  process.exit(0);
}
if (ZONE) {
  console.log(`Factors: fit half ${factor[0]}, test half ${factor[1]}. Seasons run: ${covered.join("; ")}\n`);
  for (const [h, title] of [[1, `Test half, with the factor of the fit half (${factor[0]})`], [0, `Swapped: fit half, with the factor of the test half (${factor[1]})`]] as const) {
    console.log(`${title}\n\n| | Thirsty days | Parcels with any | Water beyond use | Drained |\n|---|---|---|---|---|`);
    let worstCrop = -Infinity;
    let worstName = "";
    for (const name of ["as is", "corrected"]) {
      const f = figures(tried.get(`${h},${name},all`)!);
      console.log(`| ${name} | ${f.thirsty.toFixed(2)} | ${f.any.toFixed(1)} % | ${f.extra.toFixed(1)} % | ${f.drained.toFixed(1)} % |`);
    }
    console.log("\n| Crop | Thirsty days, as is | corrected | Water beyond use, corrected |\n|---|---|---|---|");
    for (const [c] of CROPS) {
      const [a, b] = ["as is", "corrected"].map((n) => figures(tried.get(`${h},${n},${c}`)!));
      console.log(`| ${c} | ${a!.thirsty.toFixed(1)} | ${b!.thirsty.toFixed(1)} | ${b!.extra.toFixed(1)} % |`);
      if (b!.thirsty - a!.thirsty > worstCrop) [worstCrop, worstName] = [b!.thirsty - a!.thirsty, c];
    }
    console.log(`\nMost a crop gains: ${worstCrop.toFixed(2)} days (${worstName}).\n`);
  }
  process.exit(0);
}
if (CAUSES) {
  console.log("| With the weather known, and | Water beyond use | Drained | Thirsty days | Card's crop use against the truth's |\n|---|---|---|---|---|");
  for (const m of MODES) {
    // The same parcels in every row: loam, one emitter.
    const f = figures(sum(CROPS.map(([c]) => tallies.get(m.name)!.get(`${c},loam`)!)));
    const o = own.get(m.name)!;
    console.log(`| ${m.name} | ${f.extra.toFixed(1)} % | ${f.drained.toFixed(1)} % | ${f.thirsty.toFixed(1)} | ${(100 * (o.card / o.truth - 1)).toFixed(2)} % |`);
  }
  console.log("\n| Potato | Thirsty days a season |\n|---|---|");
  for (const [k, c] of potato) console.log(`| ${k} | ${(c.days / c.seasons).toFixed(1)} |`);
  process.exit(0);
}
const rank = (key: "thirsty" | "extra") => {
  const v = [...parcels].sort((a, b) => a[key] - b[key]);
  const at = (q: number) => v[Math.min(v.length - 1, Math.floor(q * v.length))]!;
  return { median: at(0.5)[key], p90: at(0.9)[key], p99: at(0.99)[key], worst: at(1) };
};
const th = rank("thirsty");
const ex = rank("extra");
console.log(`Parcels one by one (${parcels.length}):\n\n| | Median | 9 in 10 are under | 99 in 100 | Worst |\n|---|---|---|---|---|`);
console.log(`| Thirsty days a season | ${th.median} | ${th.p90} | ${th.p99} | ${th.worst.thirsty} |`);
console.log(`| Water beyond use | ${ex.median.toFixed(1)} % | ${ex.p90.toFixed(1)} % | ${ex.p99.toFixed(1)} % | ${ex.worst.extra.toFixed(1)} % |`);
console.log(`\nParcels with no thirsty day: ${((100 * parcels.filter((x) => !x.thirsty).length) / parcels.length).toFixed(0)} %.\nMost thirst: ${th.worst.name} (${th.worst.thirsty} days, ${th.worst.extra.toFixed(0)} % over).\nMost water over: ${ex.worst.name} (${ex.worst.extra.toFixed(0)} % over, ${ex.worst.thirsty} thirsty days).\n`);
const row = (name: string, keys: string[]) => {
  const [r, q] = [tallies.get("real")!, tallies.get("perfect")!].map((m) => figures(sum(keys.map((k) => m.get(k)!))));
  console.log(`| ${name} | ${r!.thirsty.toFixed(1)} | ${q!.thirsty.toFixed(1)} | ${r!.any.toFixed(0)} % | ${r!.extra.toFixed(1)} % | ${q!.extra.toFixed(1)} % | ${r!.drained.toFixed(1)} % |`);
};
const keys = [...tallies.get("real")!.keys()];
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
for (const [k, t] of tallies.get("real")!) {
  const f = figures(t);
  console.log(`| ${k.replace(",", ", ")} | ${f.thirsty.toFixed(1)} | ${f.extra.toFixed(1)} % |`);
}
console.log(`\nCard days that say the system cannot keep up: ${figures(sum([...tallies.get("real")!.values()])).short.toFixed(1)} %. Refused: ${sum([...tallies.get("real")!.values()]).refused}.`);
