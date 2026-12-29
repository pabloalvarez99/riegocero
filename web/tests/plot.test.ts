import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "../src/dev/fixture.ts";
import { areaHa, footprint, latitude, plotRequest, readPlot, type Plot, type Point } from "../src/plot.ts";
import { tileAt } from "../src/tiles.ts";

const square: Point[] = [[10, 10], [15, 10], [15, 15], [10, 15]];

test("area is the shoelace area whichever way the corners run", () => {
  // Five 60 m cells a side are 300 m: nine hectares.
  assert.ok(Math.abs(areaHa(square, 60) - 9) < 1e-9);
  assert.ok(Math.abs(areaHa([...square].reverse(), 60) - 9) < 1e-9);
});

test("the height is the mean of the cells covered, or of the cell for a tiny parcel", () => {
  const { scene } = fixture();
  const { nx, ny } = scene.grid;
  const dem = new Int16Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) dem[y * nx + x] = x;
  assert.deepEqual(footprint(square, dem, scene.grid), { col: 12, row: 12, elevation_m: 12 });
  const tiny: Point[] = [[20.1, 3.1], [20.2, 3.1], [20.2, 3.2]];
  assert.equal(footprint(tiny, dem, scene.grid).elevation_m, 20);
});

test("latitude falls southward and the request carries the parcel's own", () => {
  const { scene, dem } = fixture();
  const grid = { ...scene.grid, lat_north: -30.5 };
  assert.ok(latitude(grid, 100) < latitude(grid, 0));
  const plot: Plot = { corners: square, irrigation: { crop: "olive", stage: "mid", system: null, soil: null, days_since_irrigation: 1, rain_mm: 0 } };
  const req = plotRequest(plot, dem, grid, { tmin_c: 3, latitude_deg: 0 });
  assert.equal(req.day.latitude_deg, latitude(grid, 12.5));
  assert.equal(req.day.tmin_c, 3);
});

test("a saved parcel that no longer fits is ignored", () => {
  const { scene } = fixture();
  const plot = { corners: square, irrigation: { crop: "olive" } };
  assert.deepEqual(readPlot(JSON.stringify(plot), scene.grid), plot);
  assert.equal(readPlot(JSON.stringify({ ...plot, corners: [[999, 1], [1, 1], [2, 2]] }), scene.grid), null);
  assert.equal(readPlot("not json", scene.grid), null);
  assert.equal(readPlot(null, scene.grid), null);
});

test("tile numbers match the Web-Mercator definition", () => {
  assert.deepEqual(tileAt(0, 0, 1), [1, 1]);
  const [x, y] = tileAt(-30.6, -71.25, 12);
  assert.deepEqual([Math.floor(x), Math.floor(y)], [1237, 2413]);
});
