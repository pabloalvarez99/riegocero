// A card that said to wait records no water. Whoever watered on their turn anyway says so next day.
import assert from "node:assert/strict";
import { test } from "node:test";
import { irrigationFixture } from "../src/dev/fixture.ts";
import { readLedger } from "../src/history.ts";
import { answerAnyway, mayWait, owed, record, type Ledger, type PastDay } from "../src/ledger.ts";
import { ifToday } from "../src/turns.ts";

const past: PastDay[] = [{ date: "2026-01-01", etc_mm: 4, rain_mm: 0 }];
const waited = (): Ledger => record({ owed0_mm: 3, log: [] }, "2026-01-01", 0, 7);

test("the answer about a card that said to wait decides whether that water is counted", () => {
  const short = (l: Ledger) => owed(l, past, "2026-01-02");
  assert.equal(short(waited()), 7, "not answered: the card said not to water");
  assert.equal(short(answerAnyway(waited(), "2026-01-01", "no")), 7);
  assert.equal(short(answerAnyway(waited(), "2026-01-01", "yes")), 0);
  // Not remembered is not known, and the app counts what is not known as watered.
  assert.equal(short(answerAnyway(waited(), "2026-01-01", "unknown")), 0);
});

test("no waiting for rain on top of a watering that is not remembered", () => {
  const told = record({ owed0_mm: 0, log: [{ date: "2025-12-31", said_net_mm: 5, did: "yes" }] }, "2026-01-01", 0, 7);
  assert.equal(mayWait(told, "2026-01-02"), true);
  assert.equal(mayWait(answerAnyway(told, "2026-01-01", "yes"), "2026-01-02"), true);
  assert.equal(mayWait(answerAnyway(told, "2026-01-01", "unknown"), "2026-01-02"), false);
});

test("the answer is kept when the card is computed again, and read back", () => {
  const again = record(answerAnyway(waited(), "2026-01-01", "yes"), "2026-01-01", 0, 7);
  assert.equal(again.log[0]!.anyway, "yes");
  assert.deepEqual(readLedger(JSON.stringify(again)), again);
  assert.equal(readLedger(JSON.stringify(again).replace('"yes"', '"perhaps"')), null);
});

test("today's figure for whoever waters on their turn is labelled so", () => {
  const w = { ...irrigationFixture(), pulses: 2 };
  assert.equal(ifToday("es", w), "Si riegas hoy: 2 riegos de 11 minutos.");
  assert.equal(ifToday("en", w), "If you water today: 2 runs of 11 minutes.");
  assert.equal(ifToday("es", { ...w, pulses: 0 }), null);
  assert.equal(ifToday("es", { ...w, fits: false }), null);
});
