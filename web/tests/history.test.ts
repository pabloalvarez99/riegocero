import assert from "node:assert/strict";
import { test } from "node:test";
import { corrected, foundWet, dayBefore, missingPast, readLedger, rebase, startOwed, status, unwatered } from "../src/history.ts";
import { answer, owed, record, type Ledger } from "../src/ledger.ts";

const ledger = (date: string, said = 4, did: "yes" | null = null): Ledger => ({ owed0_mm: 0, log: [{ date, said_net_mm: said, did }] });

test("an unanswered card holds back the next figure; nothing is assumed", () => {
  assert.equal(dayBefore("2027-01-01"), "2026-12-31");
  assert.equal(status(null, "2026-12-30"), "new");
  assert.equal(status(ledger("2026-12-29"), "2026-12-30"), "ask");
  assert.equal(status(ledger("2026-12-29", 4, "yes"), "2026-12-30"), "ready");
  // A day it said not to water needs no answer.
  assert.equal(status(ledger("2026-12-29", 0), "2026-12-30"), "ready");
  assert.equal(status(ledger("2026-12-27", 4, "yes"), "2026-12-30"), "gap");
  // Today's card already made does not answer for yesterday's.
  const two = { owed0_mm: 0, log: [...ledger("2026-12-29").log, ...ledger("2026-12-30").log] };
  assert.equal(status(two, "2026-12-30"), "ask");
});

test("the past is missing when a day since the first card has no weather", () => {
  const day = (date: string) => ({ date, etc_mm: 4, rain_mm: 0 });
  assert.equal(missingPast(ledger("2026-12-28"), [], "2026-12-30"), true);
  assert.equal(missingPast(ledger("2026-12-28"), [day("2026-12-29")], "2026-12-30"), true);
  assert.equal(missingPast(ledger("2026-12-28"), [day("2026-12-28"), day("2026-12-29")], "2026-12-30"), false);
});

test("the first shortfall comes from the farmer's answer, and the record is not trusted blindly", () => {
  assert.equal(startOwed(1, 0, 5), 0);
  assert.equal(startOwed(3, 4, 5), 6);
  assert.equal(startOwed(2, 40, 5), 0);
  assert.equal(readLedger("{}"), null);
  assert.equal(readLedger('{"owed0_mm":0,"log":[{"date":"x","said_net_mm":1,"did":null}]}'), null);
  assert.deepEqual(readLedger(JSON.stringify(ledger("2026-12-29"))), ledger("2026-12-29"));
});

// Found by the reviewer: after the 14 days of weather served, the first shortfall came back.
test("forty days of doing what the card says never charges the first shortfall again", () => {
  const iso = (i: number) => new Date(Date.UTC(2026, 0, 1 + i, 12)).toISOString().slice(0, 10);
  let ledger: Ledger = { owed0_mm: 36, log: [] };
  for (let i = 0; i <= 40; i++) {
    const past = Array.from({ length: Math.min(i, 14) }, (_, k) => ({ date: iso(i - Math.min(i, 14) + k), etc_mm: 4, rain_mm: 0 }));
    if (i > 0) assert.equal(missingPast(ledger, past, iso(i)), false, `day ${i}`);
    ledger = rebase(ledger, past, iso(i));
    const short = owed(ledger, past, iso(i));
    assert.equal(short, i === 0 ? 36 : 0, `day ${i}`);
    ledger = answer(record(ledger, iso(i), short + 4), iso(i), "yes");
    assert.ok(ledger.log.length <= 2);
  }
});

test("moving the start keeps what was left short and the answer that can still change", () => {
  const past = [{ date: "2026-01-01", etc_mm: 4, rain_mm: 0 }, { date: "2026-01-02", etc_mm: 4, rain_mm: 0 }];
  const entry = (date: string) => ({ date, said_net_mm: 4, did: "no" as const });
  const before: Ledger = { owed0_mm: 2, log: [entry("2026-01-01"), entry("2026-01-02")] };
  const after = rebase(before, past, "2026-01-03");
  assert.deepEqual(after, { owed0_mm: 6, log: [entry("2026-01-02")] });
  assert.equal(owed(after, past, "2026-01-03"), owed(before, past, "2026-01-03"));
});

test("typing that you watered yesterday does not erase what was short", () => {
  const past = [{ date: "2026-01-01", etc_mm: 4, rain_mm: 0 }];
  const half: Ledger = { owed0_mm: 30, log: [{ date: "2026-01-01", said_net_mm: 10, did: "yes" }, { date: "2026-01-02", said_net_mm: 10, did: null }] };
  // 30 short, 4 used, 10 put back.
  const after = corrected(half, past, "2026-01-02", 0, 0);
  assert.equal(after.owed0_mm, 24);
  assert.equal(after.kept, "2026-01-02");
  // A date further back than the record knows can only add.
  assert.equal(corrected(half, past, "2026-01-02", 50, 0).owed0_mm, 50);
  assert.equal(corrected(half, past, "2026-01-02", 50, 0).kept, undefined);
  // Days without a card: what the last one left short stays, less the rain typed.
  assert.equal(corrected({ owed0_mm: 30, log: [half.log[0]!] }, past, "2026-01-09", 0, 0).owed0_mm, 20);
  assert.equal(corrected({ owed0_mm: 30, log: [half.log[0]!] }, past, "2026-01-09", 0, 12).owed0_mm, 15);
});

test("wet soil leaves nothing owed, and the answer is not carried to the next day", () => {
  const today = record(foundWet(), "2026-01-02", 4);
  assert.equal(owed(today, [], "2026-01-02"), 0);
  assert.equal(today.kept, undefined);
  // The next day counts that day only: 4 used, 4 put back.
  assert.equal(owed(today, [{ date: "2026-01-02", etc_mm: 4, rain_mm: 0 }], "2026-01-03"), 0);
});

test("a day short is not forgotten after more days away than the weather served", () => {
  const entry = (date: string, did: "yes" | "no") => ({ date, said_net_mm: did === "no" ? 0 : 5, did });
  const ledger: Ledger = { owed0_mm: 0, log: [entry("2026-01-01", "no"), entry("2026-01-02", "yes")] };
  // Away three weeks: the 14 days served start long after the record. 5 used, 5 said and put back.
  const past = Array.from({ length: 14 }, (_, k) => ({ date: `2026-01-${String(9 + k).padStart(2, "0")}`, etc_mm: 5, rain_mm: 0 }));
  assert.equal(corrected(ledger, past, "2026-01-23", 0, 0).owed0_mm, 0);
  const dry: Ledger = { ...ledger, log: [ledger.log[0]!, { date: "2026-01-02", said_net_mm: 5, did: "no" }] };
  assert.equal(corrected(dry, past, "2026-01-23", 0, 0).owed0_mm, 5);
});

// Typing a date skips «did you water?»: the card never answered may not have been watered, so its water stays short.
test("typing a date does not take an unanswered card as watered", () => {
  const ledger: Ledger = { owed0_mm: 27.3, log: [{ date: "2026-01-01", said_net_mm: 3.9, did: null }] };
  const past = [{ date: "2026-01-01", etc_mm: 4, rain_mm: 0 }];
  assert.equal(corrected(ledger, past, "2026-01-09", 0, 0).owed0_mm, 27.3);
  const answered: Ledger = { ...ledger, log: [{ date: "2026-01-01", said_net_mm: 3.9, did: "yes" }] };
  assert.equal(corrected(answered, past, "2026-01-09", 0, 0).owed0_mm, 27.3 - 3.9);
});

test("changing the answers with an older date: a card after it that was never answered was not watered", () => {
  const entry = (date: string, did: "yes" | null) => ({ date, said_net_mm: 5, did });
  const ledger: Ledger = { owed0_mm: 10, log: [entry("2026-01-01", null), entry("2026-01-02", "yes"), entry("2026-01-04", null), entry("2026-01-05", null)] };
  assert.deepEqual(unwatered(ledger, "2026-01-05", 2).log.map((e) => e.did), [null, "yes", "no", null]);
});

// Autumn, 90 days away: the day before the last card is no longer served, and today's use is far less than it was.
test("a day no longer served is taken at the use its own card computed", () => {
  const ledger = record(record({ owed0_mm: 10, log: [] }, "2026-01-01", 2, undefined, 8), "2026-01-02", 2, undefined, 7);
  const answered = answer(answer(ledger, "2026-01-01", "no"), "2026-01-02", "no");
  const past = Array.from({ length: 14 }, (_, k) => ({ date: `2026-03-${String(18 + k).padStart(2, "0")}`, etc_mm: 2, rain_mm: 0 }));
  assert.equal(corrected(readLedger(JSON.stringify(answered))!, past, "2026-04-01", 0, 0).owed0_mm, 18);
});
