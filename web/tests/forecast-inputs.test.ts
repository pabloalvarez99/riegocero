// Each datum of the forecast, broken one at a time. A changed value must change the figure; a
// value that is absent must be said; a value in another unit or for another day must never
// become a figure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { forecastUrl, todayDay } from "../src/today.ts";

const NOW = new Date("2026-12-29T12:00:00Z");
const TODAY = "2026-12-29";
const LATITUDE = -30.6;
const ELEVATION = 281;

// As Open-Meteo answers, with five values that cannot be mistaken for one another.
const UNITS: Record<string, string> = {
  time: "iso8601",
  temperature_2m_min: "°C",
  temperature_2m_max: "°C",
  dew_point_2m_mean: "°C",
  wind_speed_10m_mean: "m/s",
  shortwave_radiation_sum: "MJ/m²",
};
const VALUES: Record<string, number> = {
  temperature_2m_min: 12,
  temperature_2m_max: 30,
  dew_point_2m_mean: 7,
  wind_speed_10m_mean: 3,
  shortwave_radiation_sum: 27,
};
/** Field of the answer, field of the request, a different but ordinary value. */
const DATA = [
  ["temperature_2m_min", "tmin_c", 19],
  ["temperature_2m_max", "tmax_c", 37],
  ["dew_point_2m_mean", "dew_c", -3],
  ["wind_speed_10m_mean", "wind_ms", 7],
  ["shortwave_radiation_sum", "solar_mj_m2", 14],
] as const;
/** The same weather written in another unit. */
const OTHER_UNIT: Record<string, [string, number]> = {
  temperature_2m_min: ["°F", 53.6],
  temperature_2m_max: ["°F", 86],
  dew_point_2m_mean: ["°F", 44.6],
  wind_speed_10m_mean: ["km/h", 10.8],
  shortwave_radiation_sum: ["kWh/m²", 7.5],
};

interface Answer {
  daily_units: Record<string, string>;
  daily: Record<string, unknown[]>;
}

function answer(change: (a: Answer) => void = () => {}): Answer {
  const a: Answer = {
    daily_units: { ...UNITS },
    daily: { time: [TODAY], ...Object.fromEntries(Object.entries(VALUES).map(([k, v]) => [k, [v]])) },
  };
  change(a);
  return a;
}

const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));

/** The card for an answer of the forecast, or null when it is refused. */
function card(raw: Answer) {
  try {
    // `now` says which day is today; a reader that does not take it cannot tell.
    const { date, day } = (todayDay as (r: unknown, lat: number, m: number, now: Date) => ReturnType<typeof todayDay>)(raw, LATITUDE, ELEVATION, NOW);
    const req: WaterRequest = {
      day,
      irrigation: { crop: "table_grape", stage: "mid", system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, soil: "loam", days_since_irrigation: 1, rain_mm: 0 },
    };
    const w = irrigation(engine.water(waterInput(req), "table_grape"), date, req);
    return { date, day, w, figure: [w.minutes, w.gross_mm].map((r) => r && [r.low, r.mid, r.high].map((v) => v.toFixed(1)).join(" ")).join(" | ") };
  } catch {
    return null;
  }
}

const right = card(answer())!;

test("each value of the forecast reaches its own place in the request", () => {
  for (const [from, to] of DATA) assert.equal(right.day[to], VALUES[from], `${to} is not ${from}`);
  assert.equal(right.date, TODAY);
});

/** FAO-56 equation 6, written apart from the engine. */
function referenceEt0(): number {
  const es = (t: number) => 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
  const phi = (LATITUDE * Math.PI) / 180;
  const j = 363;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * j) / 365);
  const dec = 0.409 * Math.sin((2 * Math.PI * j) / 365 - 1.39);
  const ws = Math.acos(-Math.tan(phi) * Math.tan(dec));
  const ra = ((24 * 60) / Math.PI) * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.sin(ws));
  const [tmin, tmax, dew, wind, solar] = [12, 30, 7, 3, 27] as const;
  const u2 = (wind * 4.87) / Math.log(67.8 * 10 - 5.42);
  const mean = (tmin + tmax) / 2;
  const gamma = 0.000665 * 101.3 * ((293 - 0.0065 * ELEVATION) / 293) ** 5.26;
  const slope = (4098 * es(mean)) / (mean + 237.3) ** 2;
  const rso = (0.75 + 2e-5 * ELEVATION) * ra;
  const rnl = 4.903e-9 * (((tmax + 273.16) ** 4 + (tmin + 273.16) ** 4) / 2) * (0.34 - 0.14 * Math.sqrt(es(dew))) * (1.35 * Math.min(solar / rso, 1) - 0.35);
  return (0.408 * slope * (0.77 * solar - rnl) + ((gamma * 900) / (mean + 273)) * u2 * ((es(tmin) + es(tmax)) / 2 - es(dew))) / (slope + gamma * (1 + 0.34 * u2));
}

test("the figure is the one FAO-56 gives for these five values", () => {
  assert.ok(Math.abs(right.w.et0_mm - referenceEt0()) < 0.02, `${right.w.et0_mm} against ${referenceEt0()}`);
});

for (const [from, to, other] of DATA) {
  test(`${from} changed: the figure changes`, () => {
    const c = card(answer((a) => (a.daily[from] = [other])));
    assert.ok(c === null || c.figure !== right.figure, `still ${right.figure}`);
  });

  for (const [how, broken] of [["null", [null]], ["absent", undefined], ["a string", [String(VALUES[from])]]] as const) {
    test(`${from} ${how}: refused, or said to be assumed`, () => {
      const c = card(answer((a) => {
        if (broken) a.daily[from] = [...broken];
        else delete a.daily[from];
      }));
      if (c === null) return;
      assert.equal(c.day[to], null);
      assert.ok(c.w.missing.length > 0, "nothing says a value was assumed");
      assert.notEqual(c.figure, right.figure);
    });
  }

  test(`${from} in another unit: never turned into a figure as if it were ${UNITS[from]}`, () => {
    const [unit, value] = OTHER_UNIT[from]!;
    const c = card(answer((a) => {
      a.daily_units[from] = unit;
      a.daily[from] = [value];
    }));
    // Refused, treated as unknown, or converted back to the same figure.
    assert.ok(c === null || c.day[to] === null || c.figure === right.figure, `${value} ${unit} read as ${c?.day[to]}: ${c?.figure} instead of ${right.figure}`);
  });
}

// The values above are out of range in °F on a hot day; on a cold one they are not. The label
// itself has to be read.
for (const [from, to] of DATA) {
  test(`${from} labelled ${OTHER_UNIT[from]![0]}: the number is not taken at face value`, () => {
    const c = card(answer((a) => (a.daily_units[from] = OTHER_UNIT[from]![0])));
    assert.ok(c === null || c.day[to] !== VALUES[from], `${to} = ${c?.day[to]} read from a value in ${OTHER_UNIT[from]![0]}`);
  });
}

test("the wind is asked for in the unit it is read in", () => {
  assert.match(forecastUrl(LATITUDE, -71.2), /[?&]wind_speed_unit=ms(&|$)/);
});

for (const [name, date] of [["yesterday", "2026-12-28"], ["tomorrow", "2026-12-30"], ["a year ago", "2025-12-29"]] as const) {
  test(`an answer for ${name} is refused`, () => {
    assert.equal(card(answer((a) => (a.daily["time"] = [date]))), null);
  });
}

test("with yesterday listed first, today's values are used or the answer is refused", () => {
  const c = card(answer((a) => {
    a.daily["time"] = ["2026-12-28", TODAY];
    for (const [from, , other] of DATA) a.daily[from] = [other, VALUES[from]];
  }));
  assert.ok(c === null || (c.date === TODAY && c.figure === right.figure), `${c?.date}: ${c?.figure}`);
});
