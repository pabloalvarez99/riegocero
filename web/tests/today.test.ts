import assert from "node:assert/strict";
import { test } from "node:test";
import { forecastUrl, todayDay } from "../src/today.ts";

test("the position leaves the phone rounded", () => {
  const url = forecastUrl(-30.605236, -71.248281);
  assert.match(url, /latitude=-30\.6&longitude=-71\.2&/);
  assert.doesNotMatch(url, /605|248/);
});

test("a forecast value that is missing stays missing", () => {
  const raw = { daily: { time: ["2026-12-28"], temperature_2m_min: [14.4], temperature_2m_max: [29.1], dew_point_2m_mean: [null] } };
  const { date, day } = todayDay(raw, -30.6, 280);
  assert.equal(date, "2026-12-28");
  // 2026 is not a leap year: 28 December is day 362.
  assert.equal(day.day_of_year, 362);
  assert.equal(day.dew_c, null);
  assert.equal(day.wind_ms, null);
});

test("without temperatures there is no estimate", () => {
  assert.throws(() => todayDay({ daily: { time: ["2026-12-28"] } }, 0, 0), /temperatures/);
  assert.throws(() => todayDay({}, 0, 0), /date/);
});
