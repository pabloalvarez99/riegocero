import assert from "node:assert/strict";
import { test } from "node:test";
import { forecastUrl, readForecast, todayDay } from "../src/today.ts";

test("the position leaves the phone rounded", () => {
  const url = forecastUrl(-30.605236, -71.248281);
  assert.match(url, /latitude=-30\.6&longitude=-71\.2&/);
  assert.doesNotMatch(url, /605|248/);
});

test("a forecast value that is missing stays missing", () => {
  const raw = {
    daily_units: { temperature_2m_min: "°C", temperature_2m_max: "°C" },
    daily: { time: ["2026-12-28"], temperature_2m_min: [14.4], temperature_2m_max: [29.1], dew_point_2m_mean: [null] },
  };
  const { date, day } = todayDay(raw, -30.6, 280, new Date("2026-12-28T15:00:00Z"));
  assert.equal(date, "2026-12-28");
  // 2026 is not a leap year: 28 December is day 362.
  assert.equal(day.day_of_year, 362);
  assert.equal(day.dew_c, null);
  assert.equal(day.wind_ms, null);
});

test("a saved forecast expires with its day in Chile", () => {
  const saved = JSON.stringify({ date: "2026-12-28", asked: 0, day: { tmin_c: 14, tmax_c: 29 } });
  // 02:00 UTC of the 29th is still the 28th in Santiago.
  assert.notEqual(readForecast(saved, new Date("2026-12-29T02:00:00Z")), null);
  assert.equal(readForecast(saved, new Date("2026-12-29T12:00:00Z")), null);
  assert.equal(readForecast("garbage", new Date()), null);
});

test("without temperatures there is no estimate", () => {
  assert.throws(() => todayDay({ daily: { time: ["2026-12-28"] } }, 0, 0, new Date("2026-12-28T15:00:00Z")), /temperatures/);
  assert.throws(() => todayDay({}, 0, 0), /date/);
});
