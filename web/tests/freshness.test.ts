import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { chileDay, minutesInDay, wallMinute, watchDay } from "../src/freshness.ts";

test("the day changes at midnight in Chile, not in UTC", () => {
  assert.equal(chileDay(new Date("2026-12-29T02:59:00Z")), "2026-12-28");
  assert.equal(chileDay(new Date("2026-12-29T03:00:00Z")), "2026-12-29");
});

test("an open page is told once when midnight passes", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  let now = new Date("2026-12-29T02:58:30Z");
  let calls = 0;
  const stop = watchDay(() => calls++, () => now);
  mock.timers.tick(60_000);
  assert.equal(calls, 0);
  now = new Date("2026-12-29T03:00:30Z");
  mock.timers.tick(60_000);
  mock.timers.tick(60_000);
  assert.equal(calls, 1);
  stop();
  mock.timers.reset();
});

// Chile jumps from 00:00 to 01:00 on 6 September 2026 and repeats an hour on 4 April 2026.
test("a day lasts 23 hours when the clocks jump and 25 when they go back", () => {
  assert.equal(minutesInDay("2026-12-29"), 24 * 60);
  assert.equal(minutesInDay("2026-09-06"), 23 * 60);
  assert.equal(minutesInDay("2026-04-04"), 25 * 60);
  assert.equal(minutesInDay("2026-09-06", "America/Punta_Arenas"), 24 * 60);
  assert.equal(minutesInDay("2026-09-05", "Pacific/Easter"), 23 * 60);
});

test("a start time is one the wall clock will show", () => {
  assert.equal(wallMinute("2026-12-29", 420), 420);
  assert.equal(wallMinute("2026-09-06", 0), 60);
  assert.equal(wallMinute("2026-09-06", 420), 8 * 60);
});
