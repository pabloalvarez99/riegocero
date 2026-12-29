import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "../src/dev/fixture.ts";
import { clock, frostFrom, nearestObs, obsMinutes } from "../src/scene.ts";
import { bestTransect } from "../src/transect.ts";
import { rangeText } from "../src/water.ts";

test("clock wraps past midnight", () => {
  assert.equal(clock(18 * 60), "18:00");
  assert.equal(clock(28 * 60 + 5), "04:05");
});

test("observations of the next morning land after midnight", () => {
  assert.equal(obsMinutes("2000-07-02T04:00:00-04:00", "2000-07-01"), 28 * 60);
});

test("a gap in the station record stays a gap", () => {
  const { scene } = fixture();
  scene.obs = [{ t: "2000-07-01T20:00:00-04:00", tair_c: 3 }];
  assert.equal(nearestObs(scene, 20 * 60 + 10), 3);
  assert.equal(nearestObs(scene, 23 * 60), null);
});

test("frostFrom gives the first step over the threshold", () => {
  const { result } = fixture();
  const r = { ...result, minutes: [0, 10, 20], pFrost: [0.1, 0.4, 0.9] };
  assert.equal(frostFrom(r, 0.3), 10);
  assert.equal(frostFrom(r, 0.95), null);
});

test("the cut goes through the parcel and across the valley", () => {
  // A valley running north-south: the most relief is found going east-west.
  const nx = 41;
  const ny = 41;
  const dem = new Int16Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) dem[y * nx + x] = Math.abs(x - 20) * 10;
  const tr = bestTransect(dem, nx, ny, 30, 25, 20);
  assert.equal(tr.cells[tr.parcel], 20 * nx + 25);
  assert.ok(Math.max(...tr.elev) - Math.min(...tr.elev) >= 200);
});

test("a range that rounds to one number is shown once", () => {
  assert.equal(rangeText({ low: 13.6, mid: 14, high: 14.4 }), "14");
  assert.equal(rangeText({ low: 12, mid: 15, high: 18 }), "12–18");
});
