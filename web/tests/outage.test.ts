import assert from "node:assert/strict";
import { test } from "node:test";
import { arrived, failed, noForecastSince, readOutage } from "../src/outage.ts";

test("one bad day is not an outage; several in a row are, from the last forecast that arrived", () => {
  let o = arrived("2026-12-26");
  o = failed(o, "2026-12-27");
  assert.equal(noForecastSince(o, "2026-12-27"), null);
  o = failed(o, "2026-12-28");
  o = failed(o, "2026-12-29");
  assert.equal(noForecastSince(o, "2026-12-29"), "2026-12-26");
  // A day nothing was asked says nothing about today.
  assert.equal(noForecastSince(o, "2026-12-30"), null);
  assert.equal(noForecastSince(arrived("2026-12-30"), "2026-12-30"), null);
});

test("with no forecast ever received, it counts from the first failure", () => {
  let o = failed(readOutage(null), "2026-12-27");
  o = failed(o, "2026-12-29");
  assert.equal(noForecastSince(o, "2026-12-29"), "2026-12-27");
  assert.deepEqual(readOutage("not json"), readOutage(null));
});
