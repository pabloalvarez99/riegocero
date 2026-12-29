import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { cell, proposeSoil } from "../src/soilmap.ts";

const read = async (tile: string) => {
  const url = new URL(`../public/data/soil/${tile}.bin`, import.meta.url);
  return existsSync(url) ? new Uint8Array(readFileSync(url)) : null;
};

test("a point falls in the tile and cell that cover it", () => {
  // Tile 50_118 spans 30.0 to 30.6 south and 71.4 to 70.8 west.
  assert.deepEqual(cell(-30.0015, -71.3985), { tile: "50_118", index: 0 });
  assert.deepEqual(cell(-30.5985, -70.8015), { tile: "50_118", index: 200 * 200 - 1 });
});

test("fields in the valleys get a proposal; sea, towns outside and the far south none", async () => {
  for (const [lat, lon] of [[-27.45, -70.27], [-30.51, -71.23], [-32.8, -70.84], [-34.2, -70.75], [-34.99, -71.36]] as const) {
    assert.ok(await proposeSoil(lat, lon, read), `${lat} ${lon}`);
  }
  assert.equal(await proposeSoil(-30.5, -75, read), null);
  assert.equal(await proposeSoil(-41.5, -73, read), null);
});
