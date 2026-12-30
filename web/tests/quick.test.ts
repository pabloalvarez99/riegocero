import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput } from "../src/engine.ts";
import { quickPlot, readQuick, type Comuna } from "../src/quick.ts";

const comunas = JSON.parse(readFileSync(new URL("../public/data/comunas.json", import.meta.url), "utf8")) as Comuna[];

test("every comuna is there once, inside Chile", () => {
  assert.equal(comunas.length, 345);
  assert.equal(new Set(comunas.map((c) => `${c[0]} ${c[1]}`)).size, 345);
  for (const [name, , lat, lon, elev] of comunas) {
    assert.ok(lat < -17 && lat > -56 && lon < -66 && lon > -110 && elev >= -10 && elev < 5000, `${name} ${lat} ${lon} ${elev}`);
  }
});

test("drippers per plant and spacing give the hours, without drawing", async () => {
  const ovalle = comunas.find((c) => c[0] === "Ovalle")!;
  const q = quickPlot(ovalle, { crop: "citrus", stage: "mid", drippers: 4, litres: 4, plant_m: 2, row_m: 5, since: 1 });
  const day = { latitude_deg: ovalle[2], elevation_m: ovalle[4], day_of_year: 363, tmin_c: 14, tmax_c: 29, dew_c: 14, wind_ms: 2, wind_height_m: 10, solar_mj_m2: 32 };
  const bytes = readFileSync(new URL("../src/generated/engine.wasm", import.meta.url));
  const w = irrigation((await load(bytes)).water(waterInput({ day, irrigation: q.irrigation }), "citrus"), "2026-12-28", { day, irrigation: q.irrigation });
  // 4 drippers of 4 L/h on 10 m2 are 1.6 mm an hour.
  assert.ok(Math.abs((w.gross_mm!.mid / 1.6) * 60 - w.minutes!.mid) < 1e-6);
  assert.deepEqual(readQuick(JSON.stringify(q)), q);
  assert.equal(readQuick('{"comuna":["x"]}'), null);
});

// It was assumed to be yesterday without asking: whoever watered three days ago was told a third.
test("the form asks when it was last watered, and says so when that is not known", () => {
  const ovalle = comunas.find((c) => c[0] === "Ovalle")!;
  const a = { crop: "citrus", stage: "mid", drippers: 4, litres: 4, plant_m: 2, row_m: 5 };
  assert.equal(quickPlot(ovalle, { ...a, since: 3 }).irrigation.days_since_irrigation, 3);
  assert.equal(quickPlot(ovalle, { ...a, since: 3 }).unsure, undefined);
  const unknown = quickPlot(ovalle, { ...a, since: "unknown" });
  assert.equal(unknown.irrigation.days_since_irrigation, 1);
  assert.equal(unknown.unsure, "unknown");
  assert.equal(quickPlot(ovalle, { ...a, since: "more" }).irrigation.days_since_irrigation, 8);
});
