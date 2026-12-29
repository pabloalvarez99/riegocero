import assert from "node:assert/strict";
import { test } from "node:test";
import { cropName } from "../src/i18n.ts";
import { CROPS } from "../src/quick.ts";

test("every crop the form offers has a name in both languages", () => {
  for (const lang of ["es", "en"] as const) assert.deepEqual(CROPS.filter((c) => cropName(lang, c) === c), []);
});
