import assert from "node:assert/strict";
import { test } from "node:test";
import { cropSource } from "../src/cropsource.ts";
import { notReviewed } from "../src/reviewed.ts";

test("outside drip from Copiapó to Curicó the card says it was not checked", () => {
  for (const lat of [-27.37, -30.6, -34.98]) assert.equal(notReviewed("es", lat, "drip"), null);
  for (const [lat, system] of [[-18.5, "drip"], [-35.43, "drip"], [-41.5, "drip"], [-30.6, "sprinkler"], [-30.6, null]] as const) {
    assert.match(notReviewed("es", lat, system)!, /No la hemos revisado/);
  }
});

test("walnut, olive and cherry say there is no Chilean measurement", () => {
  for (const crop of ["walnut", "olive", "cherry"]) assert.match(cropSource("es", crop), /^Sin medición chilena; valor internacional/);
});
