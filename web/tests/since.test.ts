import assert from "node:assert/strict";
import { test } from "node:test";
import { corrected, daysBetween, startOwed, unwatered } from "../src/history.ts";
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

test("an unanswered card after the date given was not watered", () => {
  const card = (date: string, did: "yes" | null) => ({ date, said_net_mm: 10, did });
  const ledger = { owed0_mm: 30, log: [card("2026-12-25", null), card("2026-12-27", "yes"), card("2026-12-28", null)] };
  assert.deepEqual(unwatered(ledger, "2026-12-26").log.map((e) => e.did), [null, "yes", "no"]);
  // With the card's own day given, it stays as it was.
  assert.equal(unwatered(ledger, "2026-12-28").log[2]!.did, null);
  const after = corrected(unwatered(ledger, "2026-12-26"), [past("2026-12-28", 0)], "2026-12-29", 8, 0);
  assert.equal(after.owed0_mm, 34);
});

test("after days without a card the rain already in the record is not taken off again", () => {
  const ledger = { owed0_mm: 40, log: [{ date: "2026-12-20", said_net_mm: 0, did: null }, { date: "2026-12-26", said_net_mm: 0, did: null }] };
  const days = [20, 21, 22, 23, 24, 25].map((d) => ({ date: `2026-12-${d}`, etc_mm: 4, rain_mm: d === 24 ? 40 : 0 }));
  // 40 + six days of 4 mm, less 19 mm of that rain, once.
  assert.equal(corrected(ledger, days, "2026-12-29", 0, 40, 19).owed0_mm, 45);
});
