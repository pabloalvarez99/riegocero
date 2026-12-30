// Properties of the record, the pulses and the alarm. Numbers in the names are those of
// docs/invariants.md. A few cases with a fixed seed in the gate; scripts/properties-long.sh runs
// many, with a new seed.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as fc from "fast-check";
import { corrected, dayBefore, foundWet, noFigure, readLedger, rebase, startOwed, status } from "../src/history.ts";
import { answer, effectiveRain, mayWait, owed, record, SHARE, type Did, type Entry, type Ledger, type PastDay } from "../src/ledger.ts";
import { frostFrom, type NightResult } from "../src/scene.ts";
import { startTimes } from "../src/start.ts";
import { readForecast, type Forecast } from "../src/today.ts";

const times = Number(process.env.PROPERTIES_TIMES ?? 1);
const many = { numRuns: 300 * times, ...(times === 1 ? { seed: 20261229 } : {}) };

const TODAY = "2026-12-29";
const ago = (n: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const mm = (max: number) => fc.integer({ min: 0, max: max * 100 }).map((n) => n / 100);
const did = fc.constantFrom<Entry["did"]>(null, "yes", "less", "no");

/**
 * How often a check really had something to compare. One that almost never does proves nothing:
 * under one case in twenty the test fails.
 */
function reach(test: string, ...names: string[]) {
  let seen = 0;
  const hits = names.map(() => 0);
  return {
    see(...reached: boolean[]) {
      seen += 1;
      reached.forEach((yes, i) => (hits[i]! += yes ? 1 : 0));
    },
    enough() {
      names.forEach((name, i) => {
        console.log(`REACH ${test} ${name} ${hits[i]}/${seen}`);
        assert.ok(hits[i]! * 20 >= seen, `${test}: the check of ${name} ran in ${hits[i]} of ${seen} cases`);
      });
    },
  };
}

/** A record with a card every day up to yesterday, and the weather of those days. */
const history = (longest: number) =>
  fc
    .array(fc.record({ said: mm(20), did, etc: mm(10), rain: fc.option(mm(30)) }), { minLength: 1, maxLength: longest, size: "max" })
    .chain((days) =>
      mm(100).map((owed0) => {
        const log = days.map((d, i) => ({ date: ago(days.length - i), said_net_mm: d.said, did: d.did }));
        const past: PastDay[] = days.map((d, i) => ({ date: ago(days.length - i), etc_mm: d.etc, rain_mm: d.rain }));
        return { ledger: { owed0_mm: owed0, log } as Ledger, past };
      }),
    );

test("inv06 an unanswered watering never lets a figure through, nor a wait for rain", async () => {
  const r = reach("inv06", "record");
  await fc.assert(
    fc.property(history(20), mm(20), ({ ledger }, said) => {
      r.see(true);
      const last = { date: dayBefore(TODAY), said_net_mm: said + 0.01, did: null };
      const open: Ledger = { ...ledger, log: [...ledger.log.slice(0, -1), last] };
      assert.equal(status(open, TODAY), "ask");
      assert.equal(status({ ...open, log: [...open.log, { date: TODAY, said_net_mm: said, did: null }] }, TODAY), "ask");
      assert.equal(mayWait(open, TODAY), false);
    }),
    many,
  );
  r.enough();
});

test("inv07 a long record gives the same figure once its old days are folded in", async () => {
  const r = reach("inv07", "folded");
  await fc.assert(
    fc.property(history(59), ({ ledger, past }) => {
      // The forecast only serves the last 14 days.
      const short = rebase(ledger, past, TODAY);
      const got = owed(short, past.slice(-14), TODAY);
      const want = owed(ledger, past, TODAY);
      assert.ok(Math.abs(got - want) < 1e-9, `${got} ${want}`);
      r.see(short.log.length < ledger.log.length && want > 0);
    }),
    many,
  );
  r.enough();
});

/** Pulses that fit in a day of 23, 24 or 25 hours. */
const pulses = fc.constantFrom(1380, 1440, 1500).chain((day) =>
  fc.integer({ min: 1, max: 48 }).chain((n) => fc.integer({ min: 1, max: Math.floor(day / n) }).map((length) => ({ n, length, day }))),
);

test("inv08 every pulse starts and ends within the day, none on top of another", async () => {
  const r = reach("inv08", "two or more pulses");
  await fc.assert(
    fc.property(pulses, ({ n, length, day }) => {
      const at = startTimes(n, length, day);
      assert.equal(at.length, n);
      at.forEach((t, i) => {
        assert.ok(t >= 0 && t + length <= day, `${t} ${length} ${day}`);
        assert.ok(i === 0 || t >= at[i - 1]! + length, `${at}`);
      });
      r.see(n >= 2);
    }),
    many,
  );
  r.enough();
});

const nearlyFull = fc.constantFrom(1380, 1440, 1500).chain((day) => fc.integer({ min: day - 1160, max: day - 1120 }).map((length) => ({ n: 2, length, day })));

test("continuity: a minute more of pulse moves the start times a little", async () => {
  await fc.assert(
    fc.property(fc.oneof(pulses, nearlyFull), ({ n, length, day }) => {
      fc.pre(n * (length + 1) <= day);
      const a = startTimes(n, length, day);
      const b = startTimes(n, length + 1, day);
      // Starts are on quarter hours: each step may move by one.
      a.forEach((t, i) => assert.ok(Math.abs(t - b[i]!) <= 15 * n, `${a} -> ${b}`));
    }),
    many,
  );
});

test("known: two pulses of 4 h on a 23 h day, then one minute more", async () => {
  assert.ok(Math.abs(startTimes(2, 240, 1380)[1]! - startTimes(2, 241, 1380)[1]!) <= 30);
});

test("inv09 what the phone saves reads back unchanged", async () => {
  const r = reach("inv09", "round trip");
  await fc.assert(
    fc.property(history(30), mm(40), mm(20), ({ ledger }, tmin, spread) => {
      assert.deepEqual(readLedger(JSON.stringify(ledger)), ledger);
      const saved: Forecast = { date: TODAY, asked: 1, day: { tmin_c: tmin, tmax_c: tmin + spread } };
      assert.deepEqual(readForecast(JSON.stringify(saved), new Date(`${TODAY}T15:00:00Z`)), saved);
      r.see(true);
    }),
    many,
  );
  r.enough();
});

test("inv10 a higher frost probability never delays the alarm", async () => {
  const r = reach("inv10", "an alarm");
  const odds = fc.array(fc.tuple(mm(1), mm(1)), { minLength: 1, maxLength: 30 });
  await fc.assert(
    fc.property(odds, mm(1), (steps, threshold) => {
      const night = (p: number[]) => ({ minutes: p.map((_, i) => 1200 + 30 * i), pFrost: p }) as NightResult;
      const low = frostFrom(night(steps.map(([a, b]) => Math.min(a, b))), threshold);
      const high = frostFrom(night(steps.map(([a, b]) => Math.max(a, b))), threshold);
      assert.ok(low === null || (high !== null && high <= low), `${low} ${high}`);
      r.see(low !== null);
    }),
    many,
  );
  r.enough();
});

// Invariant 11. The screen as `applyForecast` and the buttons of main.ts drive the record; only
// history.ts and ledger.ts are the real code, so main.ts itself is not under this test.

/** Days of the past that the forecast still serves. */
const SERVED = 14;

type Act =
  | { act: "open"; said: number | null }
  | { act: "answer"; did: Did; said: number | null }
  | { act: "correct"; days: number; rain: number; said: number | null }
  | { act: "wet"; said: number | null }
  | { act: "sleep"; days: number }
  | { act: "rewind"; days: number };

/** What the card says to put back: nothing, what is short, or some other figure of the engine. */
const said = fc.oneof(fc.constant(null), fc.constant(0), mm(30));
const rainy = fc.oneof({ weight: 3, arbitrary: fc.constant(0) }, { weight: 1, arbitrary: mm(40) });
const acts = (longestSleep: number) =>
  fc.array(
    fc.oneof(
      fc.record({ act: fc.constant("open" as const), said }),
      fc.record({ act: fc.constant("answer" as const), did: fc.constantFrom<Did>("yes", "less", "no"), said }),
      fc.record({ act: fc.constant("correct" as const), days: fc.integer({ min: 0, max: 60 }), rain: rainy, said }),
      fc.record({ act: fc.constant("wet" as const), said }),
      {
        weight: 2,
        arbitrary: fc.record({ act: fc.constant("sleep" as const), days: fc.oneof({ weight: 4, arbitrary: fc.constant(1) }, { weight: 1, arbitrary: fc.integer({ min: 2, max: longestSleep }) }) }),
      },
    ),
    { minLength: 1, maxLength: 40, size: "max" },
  );
const weathers = fc.array(fc.record({ etc: mm(8), rain: rainy }), { minLength: 120, maxLength: 120 });

/** `n` days after the first day of the walk. */
const day = (n: number) => new Date(Date.parse("2026-09-01T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
const dayNumber = (date: string) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse("2026-09-01T12:00:00Z")) / 86_400_000);

/**
 * Walks the acts and asks after each one that what is short did not drop, save for rain fallen,
 * watering counted and soil found wet. After days without a card, what is short is what the last
 * card had short: the typed date covers the days since (history.ts, `corrected`).
 * `capped` keeps the record within the days the forecast still serves. Without it the past of the
 * last card may be gone, so a correction is held to what that card computed when it was made.
 */
function walk(weather: { etc: number; rain: number }[], list: Act[], first: { days: number; rain: number }, capped: boolean, checked: Set<string>) {
  let today = 0;
  let ledger: Ledger | null = null;
  let typed = first;
  // What the last card had short, as it computed it then.
  let shown = 0;
  let rewound = false;
  const past = (): PastDay[] => weather.slice(0, today).map((w, i) => ({ date: day(i), etc_mm: w.etc, rain_mm: w.rain })).slice(-SERVED);
  const state = () => status(ledger, day(today));
  const short = () => {
    if (!ledger) return 0;
    const last = ledger.log.at(-1);
    return owed(ledger, past(), state() === "gap" ? last!.date : day(today));
  };
  // Saved and read back, as on every write of the page.
  const save = (l: Ledger) => (ledger = readLedger(JSON.stringify(l))!);
  const open = (figure: number | null) => {
    if (noFigure(ledger, day(today))) return;
    let l = ledger;
    if (!l || l.corrected) {
      const claimed = startOwed(typed.days, typed.rain, weather[today]!.etc);
      l = l ? corrected(l, past(), day(today), claimed, typed.rain) : { owed0_mm: claimed, log: [] };
    }
    l = rebase(l, past(), day(today));
    shown = owed(l, past(), day(today));
    save(record(l, day(today), figure ?? owed(l, past(), day(today))));
  };
  const hold = (what: string, before: number, allowed: number, step: number) => {
    const after = short();
    assert.ok(after >= before - allowed - 1e-9, `step ${step}, ${what}: ${before} -> ${after}, allowed ${allowed}`);
    if (before - allowed > 0.5) checked.add(what);
  };

  open(null);
  list.forEach((a, step) => {
    const before = short();
    const last = ledger?.log.at(-1);
    if (a.act === "open") {
      open(a.said);
      hold("open", before, 0, step);
    } else if (a.act === "answer") {
      const yesterday = ledger?.log.find((e) => e.date === dayBefore(day(today)));
      if (!yesterday || yesterday.said_net_mm <= 0 || ["gap", "future"].includes(state())) return;
      const counted = yesterday.said_net_mm * Math.max(0, SHARE[a.did] - SHARE[yesterday.did ?? "yes"]);
      save(answer(ledger!, yesterday.date, a.did));
      open(a.said);
      hold("answer", before, counted, step);
    } else if (a.act === "correct") {
      if (state() === "ask") return;
      if (state() === "future") {
        // The page offers no form then; typed all the same, nothing may be written.
        const kept = JSON.stringify(ledger);
        ledger = { ...ledger!, corrected: true };
        open(a.said);
        assert.equal(JSON.stringify({ ...ledger, corrected: undefined }), kept, `step ${step}: written over with the clock back`);
        ledger = readLedger(kept);
        rewound = true;
        return;
      }
      // Over days without a card, the rain typed and the last card's water count.
      const counted = state() === "gap" ? effectiveRain(a.rain) + last!.said_net_mm * SHARE[last!.did ?? "yes"] : 0;
      const what = state() === "gap" ? "correct after days away" : "correct";
      const had = !capped && state() === "gap" ? shown : before;
      typed = { days: a.days, rain: a.rain };
      if (ledger) save({ ...ledger, corrected: true });
      open(a.said);
      hold(what, had, counted, step);
    } else if (a.act === "wet") {
      // The question is only on a card that kept water after a correction.
      if (ledger?.kept !== day(today) || !["ready", "new"].includes(state())) return;
      save(foundWet());
      open(a.said);
    } else if (a.act === "rewind") {
      today = Math.max(0, today - a.days);
    } else {
      const since = ledger?.log[0] ? dayNumber(ledger.log[0].date) : today;
      const days = capped ? Math.min(a.days, Math.max(0, since + SERVED - today)) : a.days;
      if (days === 0 || today + days >= weather.length) return;
      // What the passing days may take off: the water counted and the rain that fell in them.
      let allowed = 0;
      for (let i = today; i < today + days; i++) {
        const e = ledger?.log.find((x) => x.date === day(i));
        allowed += (e ? e.said_net_mm * SHARE[e.did ?? "yes"] : 0) + effectiveRain(weather[i]!.rain);
      }
      const old = past();
      const was = today;
      today += days;
      const then = ledger ? owed(ledger, old, state() === "gap" ? ledger.log.at(-1)!.date : day(was)) : 0;
      if (rewound && state() !== "future") {
        // What the last card had short is still there, over the days since.
        assert.ok(short() >= shown - allowed - 1e-9, `step ${step}, clock right again: ${shown} -> ${short()}`);
        if (shown - allowed > 0.5) checked.add("clock right again");
        rewound = false;
      } else if (capped) hold("days passing", then, allowed, step);
    }
  });
}

const firstAnswer = fc.record({ days: fc.integer({ min: 0, max: 60 }), rain: rainy });
const WALKED = ["open", "answer", "correct", "correct after days away", "days passing"];

test("inv11 what is short only drops for rain fallen, water counted or soil found wet", async () => {
  const r = reach("inv11", ...WALKED);
  await fc.assert(
    fc.property(weathers, acts(12), firstAnswer, (weather, list, first) => {
      const checked = new Set<string>();
      walk(weather, list, first, true, checked);
      r.see(...WALKED.map((w) => checked.has(w)));
    }),
    many,
  );
  r.enough();
});

/** The card of day 1 has a day's use short; twenty days away, it must still be owed. */
const away = {
  weather: Array.from({ length: 120 }, () => ({ etc: 5, rain: 0 })),
  list: [
    { act: "sleep", days: 1 },
    { act: "open", said: 0 },
    { act: "sleep", days: 20 },
    { act: "correct", days: 1, rain: 0, said: 0 },
  ] as Act[],
};

test("known: a day short is still owed after more days away than the forecast serves", () => {
  const checked = new Set<string>();
  walk(away.weather, away.list, { days: 1, rain: 0 }, false, checked);
  assert.ok(checked.has("correct after days away"), "the case no longer reaches its check");
});

/** The same use every day: the day no longer served is then taken at its true use. */
const steady = fc.tuple(mm(8), fc.array(rainy, { minLength: 120, maxLength: 120 })).map(([etc, rain]) => rain.map((r) => ({ etc, rain: r })));

test("inv11 also after more days away than the forecast serves", async () => {
  const r = reach("inv11 long", "correct after days away");
  await fc.assert(
    fc.property(steady, acts(40), firstAnswer, (weather, list, first) => {
      const checked = new Set<string>();
      walk(weather, list, first, false, checked);
      r.see(checked.has("correct after days away"));
    }),
    many,
  );
  r.enough();
});

/** 5 mm short on day 1; the phone's clock goes back a day, the days are typed again, and the date is put right. */
test("water short is kept when the phone's clock goes back", () => {
  const checked = new Set<string>();
  const list: Act[] = [
    { act: "sleep", days: 1 },
    { act: "open", said: 0 },
    { act: "rewind", days: 1 },
    { act: "correct", days: 1, rain: 0, said: 0 },
    { act: "sleep", days: 1 },
    { act: "open", said: 0 },
  ];
  walk(away.weather, list, { days: 1, rain: 0 }, true, checked);
  assert.ok(checked.has("clock right again"), "the case no longer reaches its check");
});
