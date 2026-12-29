// The card beside water actually applied in published Chilean trials. Nothing is adjusted.
//
// Weather of the trial's place and seasons from the Open-Meteo archive (CC BY 4.0), cached in
// data/trials/. Each day goes through the engine as the page would send it; the season's water is
// the sum of the daily use over the drip efficiency, without taking rain off.
//
// Run after `npm run wasm` in web/: node --experimental-strip-types scripts/compare_trials.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { irrigation, load, waterInput, type WaterRequest } from "../web/src/engine.ts";

const engine = await load(readFileSync(new URL("../web/src/generated/engine.wasm", import.meta.url)));
const CACHE = new URL("../data/trials/", import.meta.url);
const VARIABLES = "temperature_2m_min,temperature_2m_max,dew_point_2m_mean,wind_speed_10m_mean,shortwave_radiation_sum,precipitation_sum,et0_fao_evapotranspiration";

interface Site {
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  daily: Record<string, (number | null)[]> & { time: string[] };
}

async function weather(name: string, lat: number, lon: number, from: string, to: string): Promise<Site> {
  const file = new URL(`${name}.json`, CACHE);
  if (!existsSync(file)) {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${from}&end_date=${to}&daily=${VARIABLES}&wind_speed_unit=ms&timezone=America%2FSantiago`;
    const r = await fetch(url, { headers: { "user-agent": "riegocero-research" } });
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(file, await r.text());
  }
  const j = JSON.parse(readFileSync(file, "utf8"));
  return { name, lat, lon, elevation: j.elevation, daily: j.daily };
}

/** Month (1 to 12) to the growth stage a farmer would pick. */
type Stages = (month: number) => string;
const avocado: Stages = (m) => (m >= 6 && m <= 10 ? "initial" : "mid");
const citrus: Stages = () => "mid";
// Budbreak in September, harvest in February and March (FAO-56 table 11 lengths for grapes).
const grape: Stages = (m) => (m === 9 || m === 10 ? "initial" : m === 11 ? "development" : m === 12 || m <= 2 ? "mid" : "late");

/** Card water and reference evapotranspiration, mm, per month "YYYY-MM". */
function card(site: Site, crop: string, stages: Stages) {
  const out: Record<string, { gross: number; et0: number; theirs: number; rain: number }> = {};
  site.daily.time.forEach((date, i) => {
    const v = (k: string) => site.daily[k]![i]!;
    const month = Number(date.slice(5, 7));
    const request: WaterRequest = {
      day: { latitude_deg: site.lat, elevation_m: site.elevation, day_of_year: Math.round((Date.parse(date) - Date.parse(`${date.slice(0, 4)}-01-01`)) / 86400000) + 1, tmin_c: v("temperature_2m_min"), tmax_c: v("temperature_2m_max"), dew_c: v("dew_point_2m_mean"), wind_ms: v("wind_speed_10m_mean"), wind_height_m: 10, solar_mj_m2: v("shortwave_radiation_sum") },
      irrigation: { crop, stage: stages(month), system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, soil: null, days_since_irrigation: 1, rain_mm: 0 },
    };
    const w = irrigation(engine.water(waterInput(request), crop), date, request);
    const sum = (out[date.slice(0, 7)] ??= { gross: 0, et0: 0, theirs: 0, rain: 0 });
    sum.gross += w.etc_mm / w.efficiency!;
    sum.et0 += w.et0_mm;
    sum.theirs += v("et0_fao_evapotranspiration");
    sum.rain += v("precipitation_sum");
  });
  return out;
}

/** Totals over July to June, or May to April, starting in `year`. */
function season(months: ReturnType<typeof card>, year: number, first: number) {
  const total = { gross: 0, et0: 0, rain: 0, months: 0 };
  for (let k = 0; k < 12; k++) {
    const m = ((first - 1 + k) % 12) + 1;
    const found = months[`${year + (m < first ? 1 : 0)}-${String(m).padStart(2, "0")}`];
    if (!found) continue;
    total.gross += found.gross;
    total.et0 += found.et0;
    total.rain += found.rain;
    total.months++;
  }
  return total;
}

const m3 = (mm: number) => Math.round(mm * 10);

// INIA Boletín 240 (Osorio et al.), Limarí: m3/ha the grower applied (T1), mean of the seasons.
const limari: [string, string, Stages, number, number, number, number[], number, string][] = [
  // site, crop, stages, lat, lon, applied, seasons, share of ground shaded, note
  ["palqui", "citrus", citrus, -30.738, -70.9, 9481, [2006, 2007, 2008], 0.69, "mandarin, El Palqui"],
  ["chilecito", "citrus", citrus, -30.742, -70.871, 11116, [2007, 2008], 0.49, "mandarin, Chilecito"],
  ["camarico", "citrus", citrus, -30.769, -71.334, 8173, [2007, 2008], 0.79, "mandarin, Camarico"],
  ["sotaqui", "avocado", avocado, -30.616, -71.12, 11059, [2006, 2007, 2008], 0.87, "avocado, Sotaquí"],
  ["huallillinga", "avocado", avocado, -30.656, -71.106, 10350, [2007, 2008], 0.66, "avocado, Huallillinga"],
  ["tabali", "avocado", avocado, -30.651, -71.473, 7158, [2008], Number.NaN, "avocado, Tabalí"],
];
console.log("| Orchard | Applied by the grower, m3/ha | Card, m3/ha | Card / applied | Shaded ground | Station ET0, mm | Our ET0, mm |");
console.log("|---|---|---|---|---|---|---|");
// Reference evapotranspiration measured at the avocado sites (Cuadro 30), complete seasons.
const station: Record<string, number> = { sotaqui: 1322, huallillinga: 1364 };
for (const [name, crop, stages, lat, lon, applied, seasons, shade, note] of limari) {
  const months = card(await weather(name, lat, lon, "2006-05-01", "2009-04-30"), crop, stages);
  const years = seasons.map((y) => season(months, y, 5));
  const mean = (f: (s: (typeof years)[number]) => number) => years.reduce((a, s) => a + f(s), 0) / years.length;
  console.log(`| ${note} | ${applied} | ${m3(mean((s) => s.gross))} | ${(m3(mean((s) => s.gross)) / applied).toFixed(2)} | ${Number.isNaN(shade) ? "n/a" : shade.toFixed(2)} | ${station[name] ?? "n/a"} | ${Math.round(mean((s) => s.et0))} |`);
}

// Sellés et al. 2003, Santa María (San Felipe): Thompson Seedless on overhead trellis, 4 x 3 m.
const grapes = card(await weather("santamaria", -32.747, -70.66, "1998-09-01", "2000-04-30"), "table_grape", grape);
console.log("\nTable grape, Santa María, September to April (applied 5428 to 5438 m3/ha a year):");
for (const y of [1998, 1999]) {
  const months = ["09", "10", "11", "12", "01", "02", "03", "04"].map((m) => `${m >= "09" ? y : y + 1}-${m}`);
  console.log(`  ${y}/${y + 1}: ${months.map((k) => `${k.slice(5)}:${m3(grapes[k]!.gross)}`).join(" ")}  total ${m3(months.reduce((a, k) => a + grapes[k]!.gross, 0))}, rain ${Math.round(months.reduce((a, k) => a + grapes[k]!.rain, 0))} mm`);
}

// Ferreyra and Sellés (Serie Actas INIA 41), table 1: avocado near Quillota, average year.
const inia = { 1: 5.0, 2: 5.2, 3: 4.1, 4: 2.9, 5: 1.9, 6: 0.8, 7: 0.6, 8: 0.8, 9: 1.6, 10: 2.5, 11: 4.1, 12: 4.9 } as Record<number, number>;
const inia0 = { 1: 5.7, 2: 5.9, 3: 4.6, 4: 3.3, 5: 2.1, 6: 1.1, 7: 0.8, 8: 1.1, 9: 2.1, 10: 3.3, 11: 4.6, 12: 5.5 } as Record<number, number>;
const quillota = card(await weather("quillota", -32.894, -71.209, "2015-01-01", "2024-12-31"), "avocado", avocado);
console.log("\nAvocado, Quillota, by month, mm a day (our card: mean of 2015 to 2024):");
console.log("| Month | INIA gross | Card gross | INIA ET0 | Our ET0 |\n|---|---|---|---|---|");
let a = 0, b = 0;
for (let m = 1; m <= 12; m++) {
  const rows = Object.entries(quillota).filter(([k]) => Number(k.slice(5)) === m);
  const days = new Date(2023, m, 0).getDate();
  const mean = (f: (s: (typeof rows)[number][1]) => number) => rows.reduce((t, [, s]) => t + f(s), 0) / rows.length / days;
  a += inia[m]! * days;
  b += mean((s) => s.gross) * days;
  console.log(`| ${m} | ${inia[m]!.toFixed(1)} | ${mean((s) => s.gross).toFixed(1)} | ${inia0[m]!.toFixed(1)} | ${mean((s) => s.et0).toFixed(1)} |`);
}
console.log(`year, m3/ha: INIA ${m3(a)}, card ${m3(b)}`);
