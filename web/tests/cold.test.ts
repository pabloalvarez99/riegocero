import assert from "node:assert/strict";
import { test } from "node:test";
import { coldShape, depthAt, type Cold } from "../src/cold.ts";

test("depth is blended between cells and between pictures, and held at the edges", () => {
  // Two cells east-west, two pictures.
  const c: Cold = { nx: 2, ny: 1, frames: 2, depth: new Float64Array([0, 10, 0, 30]) };
  assert.equal(depthAt(c, 0.5, 0.5, 0), 0);
  assert.equal(depthAt(c, 2.5, 0.5, 0), 10);
  assert.equal(depthAt(c, 1.5, 0.5, 0), 5);
  assert.equal(depthAt(c, 2.5, 0.5, 0.5), 20);
  assert.equal(depthAt(c, 99, 99, 9), 30);
});

test("a sixteen hour forecast gives thirty-one pictures", () => {
  assert.deepEqual(coldShape(200, 140, 16), [100, 70, 31]);
});
