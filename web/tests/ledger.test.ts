import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, owed, recentUse, record, type Ledger } from "../src/ledger.ts";
import { pastWeather } from "../src/today.ts";

const past = [1, 2, 3, 4].map((d) => ({ date: `2026-01-0${d}`, etc_mm: 5, rain_mm: 0 }));

test("what went short is carried until it is put back", () => {
  let l: Ledger = { owed0_mm: 0, log: [] };
  // A forecast 30 % low: the card said 3.5 and the day used 5.
  l = record(l, "2026-01-01", 3.5);
  assert.equal(owed(l, past, "2026-01-02"), 1.5);
  assert.equal(owed(answer(l, "2026-01-01", "no"), past, "2026-01-02"), 5);
  assert.equal(owed(answer(l, "2026-01-01", "less"), past, "2026-01-02"), 3.25);
  // Next card puts back the day and what was owed; nothing is left.
  l = record(l, "2026-01-02", 6.5);
  assert.equal(owed(l, past, "2026-01-03"), 0);
  // Two days without opening the page are two days without irrigation.
  assert.equal(owed(l, past, "2026-01-05"), 10);
});

test("fallen rain pays part, extra water does not become credit, the answer survives a reload", () => {
  let l = record({ owed0_mm: 0, log: [] }, "2026-01-01", 20);
  assert.equal(owed(l, past, "2026-01-02"), 0);
  l = record(answer(l, "2026-01-01", "no"), "2026-01-01", 5);
  assert.equal(l.log.length, 1);
  assert.equal(l.log[0]!.did, "no");
  assert.equal(owed(l, [{ date: "2026-01-01", etc_mm: 5, rain_mm: 6 }], "2026-01-02"), 3);
  assert.equal(recentUse(past, "2026-01-04"), 5);
  assert.equal(recentUse([], "2026-01-04"), null);
});

test("the days before today come out of the same answer as today", () => {
  const units = { temperature_2m_min: "°C", temperature_2m_max: "°C", precipitation_sum: "mm" };
  const raw = { daily_units: units, daily: { time: ["2026-12-27", "2026-12-28", "2026-12-29"], temperature_2m_min: [10, null, 12], temperature_2m_max: [25, 26, 27], precipitation_sum: [4, 0, 0] } };
  const days = pastWeather(raw, -30.6, 250, new Date("2026-12-29T12:00:00Z"));
  assert.deepEqual(days.map((d) => [d.date, d.rain_mm, d.day.tmax_c]), [["2026-12-27", 4, 25]]);
});
