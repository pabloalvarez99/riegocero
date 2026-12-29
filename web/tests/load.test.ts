import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "../src/dev/fixture.ts";
import { parseDem, parseScene } from "../src/load.ts";

test("heights are read as little-endian", () => {
  const buf = new Uint8Array([0xe8, 0x03, 0xff, 0xff]).buffer;
  assert.deepEqual([...parseDem(buf, 2, 1)], [1000, -1]);
});

test("a truncated terrain file is refused", () => {
  assert.throws(() => parseDem(new ArrayBuffer(6), 2, 2), /expected 8/);
});

test("a parcel outside the grid is refused", () => {
  const { scene } = fixture();
  assert.equal(parseScene(scene), scene);
  assert.throws(() => parseScene({ ...scene, parcel: { ...scene.parcel, col: scene.grid.nx } }), /parcel/);
  assert.throws(() => parseScene({ ...scene, station: { name: "x", url: "" } }), /station/);
});
