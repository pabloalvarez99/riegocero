// Water by turns: it reaches the farm every few days. Between turns the farmer cannot irrigate and
// says so (or never opens the page); on the turn they do what the card says. No single run may ask
// for more than the soil holds, and the day must not pour away.
//
// Constant clear weather, FAO-56 tables for the soil. The card is the page's: engine, record and
// the start the page computes when it has to ask again.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { rebase, startOwed } from "../src/history.ts";
import { answer, owed, recentUse, record, type Ledger, type PastDay } from "../src/ledger.ts";
import { thirstyDays } from "../src/thirst.ts";

// id, root min and max m, depletion p (FAO-56 table 22).
const CROPS: [string, number, number, number][] = [
  ["table_grape", 1.0, 2.0, 0.35], ["wine_grape", 1.0, 2.0, 0.45], ["avocado", 0.5, 1.0, 0.7], ["citrus", 1.1, 1.5, 0.5],
  ["olive", 1.2, 1.7, 0.65], ["walnut", 1.7, 2.4, 0.5], ["almond", 1.0, 2.0, 0.4], ["cherry", 1.0, 2.0, 0.5],
  ["peach", 1.0, 2.0, 0.5], ["alfalfa", 1.0, 2.0, 0.55], ["potato", 0.4, 0.6, 0.35], ["tomato", 0.7, 1.5, 0.4],
];
// FAO-56 table 19, available water m3/m3.
const SOILS: [string, number, number][] = [
  ["sand", 0.05, 0.11], ["loamy_sand", 0.06, 0.12], ["sandy_loam", 0.11, 0.15], ["loam", 0.13, 0.18],
  ["silt_loam", 0.13, 0.19], ["clay_loam", 0.13, 0.18], ["clay", 0.12, 0.2],
];
const WETTED = [0.3, 0.4];
const EMITTERS = [{ l: 2, along: 0.5, between: 2 }, { l: 4, along: 1, between: 3 }, { l: 4, along: 1.5, between: 5 }, { l: 8, along: 1, between: 1.5 }];
const TURNS = 6;

const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
const date = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);

interface Card { etc: number; pulses: number; net: number; fits: boolean; holds: number }

/** The cards of `TURNS` cycles of `off` days without water and one with it. */
function cards(crop: string, soil: string, e: (typeof EMITTERS)[number], off: number, opened: boolean): Card[] {
  const rate = e.l / (e.along * e.between);
  const base: WaterRequest["irrigation"] = { crop, stage: "mid", system: "drip", litres_per_hour: e.l, emitter_spacing_m: e.along, line_spacing_m: e.between, soil, days_since_irrigation: 1, rain_mm: 0 };
  const day: WaterRequest["day"] = { latitude_deg: -30.6, elevation_m: 281, day_of_year: 15, tmin_c: 16, tmax_c: 33, dew_c: 11, wind_ms: 2.5, wind_height_m: 10, solar_mj_m2: 29 };
  const run = (req: WaterRequest, d: string) => irrigation(engine.water(waterInput(req), crop), d, req);
  const etc = run({ day, irrigation: base }, date(0)).etc_mm;
  const out: Card[] = [];
  let ledger: Ledger = { owed0_mm: 0, log: [] };
  const past: PastDay[] = [];
  for (let i = 0; i < TURNS * (off + 1); i++) {
    const turn = i % (off + 1) === off;
    // Never opened: nothing is recorded between turns, and on the turn the page asks how long it has been.
    if (!opened && !turn) {
      out.push({ etc, pulses: 0, net: 0, fits: true, holds: 0 });
      continue;
    }
    if (!opened) ledger = { owed0_mm: startOwed(off + 1, 0, etc), log: [] };
    else if (i > 0) ledger = answer(ledger, date(i - 1), (i - 1) % (off + 1) === off ? "yes" : "no");
    const known = opened ? past.slice(-14) : [];
    ledger = rebase(ledger, known, date(i));
    const w = run({ day, irrigation: { ...base, owed_mm: owed(ledger, known, date(i)), recent_etc_mm: recentUse(known, date(i)) } }, date(i));
    ledger = record(ledger, date(i), w.fits ? w.net_mm : 0);
    past.push({ date: date(i), etc_mm: w.etc_mm, rain_mm: 0 });
    const net = w.fits && w.pulses ? (w.minutes!.mid / 60) * rate * w.efficiency! : 0;
    assert.ok(!w.fits || net <= 24 * rate * w.efficiency! + 1e-6, "more than a day of running");
    out.push({ etc: w.etc_mm, pulses: w.pulses, net, fits: w.fits, holds: w.holds_days });
  }
  return out;
}

for (const off of [2, 4, 7]) {
  for (const opened of [true, false]) {
    test(`${off} days without water, ${opened ? "page opened daily" : "page not opened"}`, () => {
      const n = { parcels: 0, overfill: 0, pours: 0, short: 0, thirsty: 0, unavoidable: 0, overDay: 0, refused: 0 };
      let asked = 0;
      let owedAll = 0;
      let turns = 0;
      /** Days of a round: what the warning says less what happens with a full root zone. */
      const errors: number[] = [];
      let told = 0;
      let happened = 0;
      /** Per parcel, the mean turn: what was asked and what went below the roots, mm over the whole ground. */
      const each: { name: string; asked: number; lost: number; holds: number; use: number }[] = [];
      let draining = 0;
      let tooSmallGround = 0;
      let stillDraining = 0;
      let worst = 0;
      let left = 0;
      for (const [crop, rootMin, rootMax, p] of CROPS) {
        for (const [soil, awLow, awHigh] of SOILS) {
          for (const e of EMITTERS) {
            const all = cards(crop, soil, e, off, opened);
            const most = 1000 * awHigh * rootMax * WETTED[1]!;
            all.forEach((c, i) => {
              if (i % (off + 1) !== off) return;
              // A day's runs, all together, against the most this class of soil can hold for this crop.
              if (c.net > most * 1.05) n.overDay++;
              asked += c.net;
              owedAll += (off + 1) * c.etc;
              turns++;
            });
            for (const aw of [awLow, awHigh]) for (const root of [rootMin, rootMax]) for (const wetted of WETTED) {
              n.parcels++;
              const total = 1000 * aw * root * wetted;
              let depletion = 0;
              let applied = 0;
              let drained = 0;
              const turn_ = { asked: 0, lost: 0, use: 0, over: 0 };
              let after = 0;
              const hit = { overfill: false, thirsty: false, short: false, unavoidable: false };
              // The same days with the root zone filled to the top on every turn: the best any card can do.
              let best = 0;
              let bestDays = 0;
              for (const [i, c] of all.entries()) {
                const raw = total * Math.min(0.8, Math.max(0.1, p + 0.04 * (5 - c.etc)));
                const turn = i % (off + 1) === off;
                const parts = turn ? Math.max(1, c.pulses) : 1;
                const net = turn ? c.net / parts : 0;
                const all_ = turn ? (best + c.etc) / Math.max(parts, Math.ceil((best + c.etc) / raw)) : 0;
                const fills = turn ? Math.max(parts, Math.ceil((best + c.etc) / raw)) : 1;
                let dryToday = false;
                for (let k = 0; k < fills; k++) {
                  if (best > raw * 1.05) dryToday = hit.unavoidable = true;
                  best = Math.min(total, Math.max(0, best - all_) + c.etc / fills);
                }
                // Days are counted over whole rounds, from the first turn on.
                if (i > off && dryToday) bestDays++;
                if (turn && net > raw * 1.05) hit.overfill = true;
                // What would not fit even if the whole day's use were already gone from the ground.
                if (turn) turn_.over += Math.max(0, c.net - Math.min(total, depletion + c.etc));
                for (let k = 0; k < parts; k++) {
                  if (depletion > raw * 1.05) hit.thirsty = true;
                  applied += net;
                  drained += Math.max(0, net - depletion);
                  if (turn) turn_.lost += Math.max(0, net - depletion);
                  depletion = Math.min(total, Math.max(0, depletion - net) + c.etc / parts);
                }
                if (turn) {
                  turn_.asked += c.net;
                  turn_.use += c.etc;
                  if (!c.fits) n.refused++;
                  after = Math.max(0, depletion - c.etc);
                  // Not full again after its turn: more than a tenth of what it can give up is missing.
                  if (after > 0.1 * raw) hit.short = true;
                  left = Math.max(left, after / total);
                }
              }
              const share = applied > 0 ? drained / applied : 0;
              worst = Math.max(worst, share);
              if (share > 0.05) n.pours++;
              const mean = { name: `${crop} ${soil}, ${e.l} L/h ${e.along}x${e.between} m, holds ${aw}, roots ${root} m, wets ${wetted}`, asked: turn_.asked / TURNS, lost: turn_.lost / TURNS, holds: total, use: turn_.use / TURNS };
              each.push(mean);
              if (mean.lost > 0.05 * mean.asked) {
                draining++;
                if (turn_.over / TURNS > 0.05 * mean.asked) stillDraining++;
                // All it asks would not fit even in ground bone dry, with the day's use on top.
                if (mean.asked > mean.holds + mean.use) tooSmallGround++;
              }
              if (hit.overfill) n.overfill++;
              if (hit.thirsty) n.thirsty++;
              if (hit.short) n.short++;
              if (hit.unavoidable) n.unavoidable++;
              const x = thirstyDays(off + 1, { holds_days: all[off]!.holds });
              const real = bestDays / (TURNS - 1);
              errors.push(x - real);
              told += x;
              happened += real;
            }
          }
        }
      }
      const pct = (k: number) => `${((100 * k) / n.parcels).toFixed(0)} %`;
      console.log(`${off} off, ${opened ? "opened" : "closed"}: a run over what the soil holds ${pct(n.overfill)}; drains over 5 % ${pct(n.pours)} (worst ${(100 * worst).toFixed(0)} %); not full after a turn ${pct(n.short)} (worst, ${(100 * left).toFixed(0)} % of all the root zone holds); thirsty at some point ${pct(n.thirsty)}, ${pct(n.unavoidable)} even if filled every turn; the card asks ${((100 * asked) / owedAll).toFixed(0)} % of the turn's use; days asking more than the class can hold ${n.overDay} of ${turns / 8}; refused turns ${n.refused}; of ${n.parcels}`);
      const sorted = [...each].sort((a, b) => a.lost / a.asked - b.lost / b.asked);
      const mid = [...each].sort((a, b) => a.asked - b.asked)[each.length >> 1]!;
      const worst_ = sorted.at(-1)!;
      const most = each.reduce((a, b) => (b.lost > a.lost ? b : a));
      const q = (v: number[], x: number) => [...v].sort((a, b) => a - b)[Math.floor(x * (v.length - 1))]!;
      const mm = (x: number) => x.toFixed(1);
      console.log(`  turn: asks median ${mm(q(each.map((x) => x.asked), 0.5))} mm (9 in 10 under ${mm(q(each.map((x) => x.asked), 0.9))}, most ${mm(q(each.map((x) => x.asked), 1))}); lost median ${mm(q(each.map((x) => x.lost), 0.5))} mm, 9 in 10 under ${mm(q(each.map((x) => x.lost), 0.9))}, parcels losing nothing ${((100 * each.filter((x) => x.lost < 0.05).length) / each.length).toFixed(0)} %`);
      console.log(`  largest share lost: ${worst_.name}: asks ${mm(worst_.asked)}, loses ${mm(worst_.lost)} (${((100 * worst_.lost) / worst_.asked).toFixed(0)} %), root zone holds ${mm(worst_.holds)}, day's use ${mm(worst_.use)}`);
      console.log(`  largest volume lost: ${most.name}: asks ${mm(most.asked)}, loses ${mm(most.lost)}, holds ${mm(most.holds)}; median asker asks ${mm(mid.asked)}; of ${draining} losing over 5 %, ${tooSmallGround} could not take it even bone dry; still over 5 % if the day's use were all gone first: ${stillDraining}`);
      const within = (d: number) => `${((100 * errors.filter((v) => Math.abs(v) <= d).length) / errors.length).toFixed(0)} %`;
      console.log(`  warning: says ${(told / errors.length).toFixed(1)} thirsty days of ${off + 1}, a full zone gives ${(happened / errors.length).toFixed(1)}; within 1 day in ${within(1)} of parcels, within 2 in ${within(2)}; says too few by over 1 day in ${((100 * errors.filter((v) => v < -1).length) / errors.length).toFixed(0)} %`);
      assert.equal(n.overfill, 0, "a run larger than the soil holds");
      assert.equal(n.overDay, 0, "a day larger than the soil can hold");
    });
  }
}
