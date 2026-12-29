import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the published scene names no station and holds no reading", () => {
  const text = readFileSync(new URL("../public/data/talhuen/scene.json", import.meta.url), "utf8");
  const scene = JSON.parse(text) as { station?: unknown; obs: unknown[]; name: string };
  assert.equal(scene.station, undefined);
  assert.deepEqual(scene.obs, []);
  assert.doesNotMatch(text, /\[Talhuén\]|-30\.592|-71\.247/);
});
