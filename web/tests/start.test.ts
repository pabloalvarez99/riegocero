import assert from "node:assert/strict";
import { test } from "node:test";
import { startTimes } from "../src/start.ts";

test("one run starts in the morning, several spread over the day", () => {
  assert.deepEqual(startTimes(1, 200), [420]);
  assert.deepEqual(startTimes(3, 60), [420, 780, 1140]);
  assert.deepEqual(startTimes(0, 60), []);
});

test("pulses never overlap, keep an hour between them and end within the day", () => {
  for (let n = 1; n <= 8; n++) {
    for (const length of [10, 45, 90, 170, 300]) {
      if (n * length + (n - 1) * 75 > 1440) continue;
      const t = startTimes(n, length);
      assert.equal(t.length, n);
      assert.ok(t[0]! >= 0 && t[n - 1]! + length <= 1440, `${n} x ${length}: ${t}`);
      for (let i = 1; i < n; i++) assert.ok(t[i]! - t[i - 1]! >= length + 60, `${n} x ${length}: ${t}`);
    }
  }
});
