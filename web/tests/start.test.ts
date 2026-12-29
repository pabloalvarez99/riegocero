import assert from "node:assert/strict";
import { test } from "node:test";
import { startTimes } from "../src/start.ts";

test("one run starts in the morning, several spread over the day", () => {
  assert.deepEqual(startTimes(1, 200), [420]);
  assert.deepEqual(startTimes(3, 60), [420, 780, 1140]);
  assert.deepEqual(startTimes(0, 60), []);
});

test("pulses never overlap and end within the day, an hour apart when there is room", () => {
  for (let n = 1; n <= 30; n++) {
    for (const length of [10, 25, 45, 90, 170, 300, 700, 1440]) {
      if (n * length > 1440) continue;
      const t = startTimes(n, length);
      assert.equal(t.length, n);
      assert.ok(t[0]! >= 0 && t[n - 1]! + length <= 1440 + 1e-9, `${n} x ${length}: ${t}`);
      const roomy = n * length + (n - 1) * 75 <= 1440;
      for (let i = 1; i < n; i++) assert.ok(t[i]! - t[i - 1]! >= Math.floor(length + (roomy ? 60 : 0)), `${n} x ${length}: ${t}`);
    }
  }
});

test("on a day of 23 hours the pulses end within them", () => {
  for (const n of [1, 2, 5, 12]) {
    for (const length of [30, 100, 600, 1380]) {
      if (n * length > 1380) continue;
      const t = startTimes(n, length, 1380);
      assert.ok(t[0]! >= 0 && t[n - 1]! + length <= 1380 + 1e-9, `${n} x ${length}: ${t}`);
    }
  }
});
