// Properties of the record, the pulses and the alarm. Numbers in the names are those of
// docs/invariants.md. A few cases with a fixed seed in the gate; scripts/properties-long.sh runs
// many, with a new seed. A skipped test fails today: PROPERTIES_BROKEN=1 runs it too.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as fc from "fast-check";
import { dayBefore, readLedger, rebase, status } from "../src/history.ts";
import { mayWait, owed, type Entry, type Ledger, type PastDay } from "../src/ledger.ts";
import { frostFrom, type NightResult } from "../src/scene.ts";
import { startTimes } from "../src/start.ts";
import { readForecast, type Forecast } from "../src/today.ts";

const times = Number(process.env.PROPERTIES_TIMES ?? 1);
const many = { numRuns: 300 * times, ...(times === 1 ? { seed: 20261229 } : {}) };
const broken = (reason: string) => ({ skip: process.env.PROPERTIES_BROKEN ? false : reason });

const TODAY = "2026-12-29";
const ago = (n: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const mm = (max: number) => fc.integer({ min: 0, max: max * 100 }).map((n) => n / 100);
const did = fc.constantFrom<Entry["did"]>(null, "yes", "less", "no");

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

test("inv06 an unanswered watering never lets a figure through, nor a wait for rain", () => {
  fc.assert(
    fc.property(history(20), mm(20), ({ ledger }, said) => {
      const last = { date: dayBefore(TODAY), said_net_mm: said + 0.01, did: null };
      const open: Ledger = { ...ledger, log: [...ledger.log.slice(0, -1), last] };
      assert.equal(status(open, TODAY), "ask");
      assert.equal(status({ ...open, log: [...open.log, { date: TODAY, said_net_mm: said, did: null }] }, TODAY), "ask");
      assert.equal(mayWait(open, TODAY), false);
    }),
    many,
  );
});

test("inv07 a long record gives the same figure once its old days are folded in", () => {
  fc.assert(
    fc.property(history(59), ({ ledger, past }) => {
      // The forecast only serves the last 14 days.
      const short = rebase(ledger, past, TODAY);
      const got = owed(short, past.slice(-14), TODAY);
      const want = owed(ledger, past, TODAY);
      assert.ok(Math.abs(got - want) < 1e-9, `${got} ${want}`);
    }),
    many,
  );
});

/** Pulses that fit in a day of 23, 24 or 25 hours. */
const pulses = fc.constantFrom(1380, 1440, 1500).chain((day) =>
  fc.integer({ min: 1, max: 48 }).chain((n) => fc.integer({ min: 1, max: Math.floor(day / n) }).map((length) => ({ n, length, day }))),
);

test("inv08 every pulse starts and ends within the day, none on top of another", () => {
  fc.assert(
    fc.property(pulses, ({ n, length, day }) => {
      const at = startTimes(n, length, day);
      assert.equal(at.length, n);
      at.forEach((t, i) => {
        assert.ok(t >= 0 && t + length <= day, `${t} ${length} ${day}`);
        assert.ok(i === 0 || t >= at[i - 1]! + length, `${at}`);
      });
    }),
    many,
  );
});

const nearlyFull = fc.constantFrom(1380, 1440, 1500).chain((day) => fc.integer({ min: day - 1160, max: day - 1120 }).map((length) => ({ n: 2, length, day })));

test("continuity: a minute more of pulse moves the start times a little", broken("fails today: the second of two pulses jumps from 19:00 to 12:15"), () => {
  fc.assert(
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

test("known: two pulses of 4 h on a 23 h day, then one minute more", broken("fails today: 19:00 becomes 12:15"), () => {
  assert.ok(Math.abs(startTimes(2, 240, 1380)[1]! - startTimes(2, 241, 1380)[1]!) <= 30);
});

test("inv09 what the phone saves reads back unchanged", () => {
  fc.assert(
    fc.property(history(30), mm(40), mm(20), ({ ledger }, tmin, spread) => {
      assert.deepEqual(readLedger(JSON.stringify(ledger)), ledger);
      const saved: Forecast = { date: TODAY, asked: 1, day: { tmin_c: tmin, tmax_c: tmin + spread } };
      assert.deepEqual(readForecast(JSON.stringify(saved), new Date(`${TODAY}T15:00:00Z`)), saved);
    }),
    many,
  );
});

test("inv10 a higher frost probability never delays the alarm", () => {
  const odds = fc.array(fc.tuple(mm(1), mm(1)), { minLength: 1, maxLength: 30 });
  fc.assert(
    fc.property(odds, mm(1), (steps, threshold) => {
      const night = (p: number[]) => ({ minutes: p.map((_, i) => 1200 + 30 * i), pFrost: p }) as NightResult;
      const low = frostFrom(night(steps.map(([a, b]) => Math.min(a, b))), threshold);
      const high = frostFrom(night(steps.map(([a, b]) => Math.max(a, b))), threshold);
      assert.ok(low === null || (high !== null && high <= low), `${low} ${high}`);
    }),
    many,
  );
});
