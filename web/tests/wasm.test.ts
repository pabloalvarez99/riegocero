// The wasm build must give the same bits as the native one (crates/bindings/tests).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, MISSING, waterInput, type WaterRequest } from "../src/engine.ts";
import { t } from "../src/i18n.ts";
import { coldInput, coldShape } from "../src/cold.ts";

const request: WaterRequest = {
  day: { latitude_deg: -30.6, elevation_m: 250, day_of_year: 10, tmin_c: 12, tmax_c: 29, dew_c: 11, wind_ms: 2, wind_height_m: 2 },
  irrigation: {
    crop: "table_grape",
    stage: "mid",
    system: "drip",
    litres_per_hour: 4,
    emitter_spacing_m: 1,
    line_spacing_m: 3,
    soil: null,
    days_since_irrigation: 2,
    rain_mm: 0,
  },
};

const bytes = readFileSync(new URL("../src/generated/engine.wasm", import.meta.url));

test("wasm and native agree to the last bit", async () => {
  const out = (await load(bytes)).water(waterInput(request), "table_grape");
  const golden = readFileSync(new URL("../../crates/bindings/tests/water.golden", import.meta.url), "utf8");
  const hex = out.map((v) => {
    const b = Buffer.alloc(8);
    b.writeDoubleBE(v);
    return b.toString("hex");
  });
  assert.deepEqual(hex, golden.trim().split("\n"));
  const card = irrigation(out, "2000-01-10", request);
  assert.deepEqual(card.missing, ["solar", "soil"]);
});

test("everything the engine can report as missing has words in both languages", () => {
  for (const lang of ["es", "en"] as const) {
    for (const m of MISSING) assert.notEqual(t(lang, `miss_${m}` as never), `miss_${m}`, `${lang}: ${m}`);
  }
});

test("a word the engine does not know is an error, not a default", () => {
  assert.throws(() => waterInput({ ...request, irrigation: { ...request.irrigation, soil: "mud" } }), /unknown soil/);
});

test("the engine refuses a day without temperatures", async () => {
  const engine = await load(bytes);
  assert.throws(() => engine.water(waterInput({ ...request, day: {} }), "table_grape"), /refused/);
});

test("the night's cold air is the same bits in wasm as in native", async () => {
  // The same night as crates/bindings/tests/cold.rs.
  const [nx, ny] = [40, 40];
  const dem = new Int16Array(nx * ny);
  const metres: number[] = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) metres.push(200 + 8 * Math.abs(x - 20) - 0.5 * y);
  const hourly = [0, 1, 2, 3].map((h) => ({ t: "", tair_c: 9 - h, tdew_c: -1, wind_ms: 0.5, cloud_frac: 0 }));
  const input = coldInput({ nx, ny, cell_m: 60, lat_north: 0, lon_west: 0, epsg: 4326 }, 300, hourly, dem);
  // Heights with half metres, which the int16 of a scene cannot hold.
  input.set(metres, input.length - metres.length);
  const [cnx, cny, frames] = coldShape(nx, ny, hourly.length);
  const out = (await load(bytes)).cold(input, cnx * cny * frames);
  let hash = 0xcbf29ce484222325n;
  const view = new DataView(out.buffer);
  for (let i = 0; i < out.byteLength; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(view.getUint8(i))) * 0x100000001b3n);
  const golden = readFileSync(new URL("../../crates/bindings/tests/cold.golden", import.meta.url), "utf8");
  assert.equal(hash.toString(16).padStart(16, "0"), golden.trim());
});
