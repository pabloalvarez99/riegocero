// Over a grid of cards: the question about a day the card said to wait moves the next day's figure
// only when it is answered «yes» or «I do not remember». A record without its two fields is summed
// as before the question existed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { rebase, startOwed } from "../src/history.ts";
import { answer, answerAnyway, mayWait, owed, recentUse, record, type Ledger, type PastDay } from "../src/ledger.ts";
import { CROPS } from "../src/quick.ts";

const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
const water = (date: string, req: WaterRequest) => irrigation(engine.water(waterInput(req), req.irrigation.crop), date, req);
const [d0, d1, d2] = ["2000-01-09", "2000-01-10", "2000-01-11"];

/** The page's sums for one orchard with a record. */
function card(date: string, day: WaterRequest["day"], answered: WaterRequest["irrigation"], kept: Ledger | null, past: PastDay[]) {
  const base = { ...answered, days_since_irrigation: 1, rain_mm: 0 };
  let ledger = kept ?? { owed0_mm: startOwed(answered.days_since_irrigation, answered.rain_mm, water(date, { day, irrigation: base }).etc_mm), log: [] };
  ledger = rebase(ledger, past, date);
  const req = { day: { ...day, rain_chance_pct: mayWait(ledger, date) ? day.rain_chance_pct! : 0 }, irrigation: { ...base, owed_mm: owed(ledger, past, date), recent_etc_mm: recentUse(past, date) } };
  const w = water(date, req);
  const now = w.wait ? water(date, { ...req, day: { ...req.day, rain_chance_pct: 0 } }) : undefined;
  return { w, now, ledger: record(ledger, date, w.wait || !w.fits ? 0 : w.net_mm, now && (now.fits ? now.net_mm : 0)) };
}

const without = (l: Ledger): Ledger => ({ ...l, log: l.log.map(({ date, said_net_mm, did }) => ({ date, said_net_mm, did })) });

test("only an answered «yes» or «not remembered» after a wait changes the next card", (t) => {
  const changed = { unanswered: 0, no: 0, yes: 0, unknown: 0 };
  let cards = 0;
  let waited = 0;
  for (const crop of CROPS) for (const stage of ["initial", "mid", "late"]) for (const days of [1, 3, 7, 15]) for (const rain of [0, 10, 60]) for (const chance of [0, 70, 100]) for (const tmax of [17, 29]) for (const soil of [null, "sand", "clay"]) {
    const day = { latitude_deg: -30.6, elevation_m: 250, day_of_year: 10, tmin_c: 8, tmax_c: tmax, dew_c: 6, wind_ms: 2, wind_height_m: 2, solar_mj_m2: 29, rain_forecast_mm: rain, rain_chance_pct: chance };
    const answered = { crop, stage, system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, soil, days_since_irrigation: days, rain_mm: 0 };
    const use = water(d1, { day, irrigation: { ...answered, days_since_irrigation: 1 } }).etc_mm;
    const past = [{ date: d0, etc_mm: use, rain_mm: 0 }];
    const first = card(d1, day, answered, null, past);
    cards++;
    if (!first.w.wait) {
      assert.equal(first.ledger.log.at(-1)!.wait_net_mm, undefined, "a card that did not wait is never asked about");
      continue;
    }
    waited++;
    assert.ok(first.now!.net_mm <= first.w.net_mm, "today asks no more than the card for tomorrow");
    // The rain did not come.
    const gone = [...past, { date: d1, etc_mm: use, rain_mm: 0 }];
    const next = (l: Ledger) => JSON.stringify(card(d2, day, answered, l, gone).w);
    const before = next(without(first.ledger));
    for (const said of ["unanswered", "no", "yes", "unknown"] as const) {
      const l = said === "unanswered" ? first.ledger : answerAnyway(first.ledger, d1, said);
      if (next(l) !== before) changed[said]++;
    }
    assert.equal(answer(first.ledger, d1, "yes").log.at(-1)!.anyway, undefined);
  }
  t.diagnostic(JSON.stringify({ cards, waited, changed }));
  assert.equal(cards, 12312);
  assert.equal(changed.unanswered + changed.no, 0);
  assert.ok(changed.yes > 0 && changed.unknown > 0, "the answer moved no card: the grid checks nothing");
});
