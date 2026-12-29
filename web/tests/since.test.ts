import assert from "node:assert/strict";
import { test } from "node:test";
import { corrected, daysBetween, startOwed } from "../src/history.ts";
import { rainSince, type PastDay } from "../src/ledger.ts";
import { quickPlot } from "../src/quick.ts";

const past = (date: string, rain_mm: number | null): PastDay => ({ date, etc_mm: 4, rain_mm });

test("the days answered are the days charged, and more once time goes by", () => {
  const q = quickPlot(["Ovalle", "Coquimbo", -30.6, -71.2, 220], { crop: "citrus", stage: "mid", drippers: 4, litres: 4, plant_m: 4, row_m: 6, since: 3 });
  assert.equal(q.irrigation.days_since_irrigation, 3);
  assert.equal(daysBetween("2026-12-26", "2026-12-29"), 3);
  assert.equal(startOwed(3, 0, 4), 8);
});

test("rain since the last watering comes from the weather there was", () => {
  const days = [past("2026-12-26", 30), past("2026-12-27", 10), past("2026-12-28", 0)];
  assert.deepEqual(rainSince(days, "2026-12-29", 3), { mm: 4, known: true });
  assert.deepEqual(rainSince(days, "2026-12-29", 1), { mm: 0, known: true });
});

test("a day without its rain is not taken as dry without saying", () => {
  assert.equal(rainSince([past("2026-12-28", 0)], "2026-12-29", 3).known, false);
  assert.equal(rainSince([past("2026-12-27", null), past("2026-12-28", 0)], "2026-12-29", 3).known, false);
});

test("rain from the weather is taken off what was short once, not twice", () => {
  const ledger = { owed0_mm: 30, log: [{ date: "2026-12-20", said_net_mm: 0, did: null }] };
  assert.equal(corrected(ledger, [], "2026-12-29", 0, 5, 5).owed0_mm, 25);
});
