import assert from "node:assert/strict";
import { test } from "node:test";
import { dayBefore, missingPast, readLedger, startOwed, status } from "../src/history.ts";
import type { Ledger } from "../src/ledger.ts";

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
