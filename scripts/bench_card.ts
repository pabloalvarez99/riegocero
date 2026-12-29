// How many irrigation cards a second the engine of the page computes, one thread.
//
// Run after `npm run wasm` in web/: node --experimental-strip-types scripts/bench_card.ts
import { readFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { irrigation, load, waterInput, type WaterRequest } from "../web/src/engine.ts";

const engine = await load(readFileSync(new URL("../web/src/generated/engine.wasm", import.meta.url)));
const CROPS = ["table_grape", "citrus", "avocado", "olive", "lettuce"];
const SOILS = ["sand", "loam", "clay"];

/** Every parcel differs, so nothing can be reused between calls. */
function parcel(i: number): WaterRequest {
  return {
    day: {
      latitude_deg: -30 - (i % 200) / 100, elevation_m: 100 + (i % 900), day_of_year: 1 + (i % 365),
      tmin_c: 3 + (i % 12), tmax_c: 18 + (i % 17), dew_c: 2 + (i % 8), rh_max: null, rh_min: null,
      wind_ms: 1 + (i % 4), wind_height_m: 10, solar_mj_m2: 8 + (i % 20),
    },
    irrigation: {
      crop: CROPS[i % CROPS.length]!, stage: "mid", system: "drip", litres_per_hour: 2 + (i % 7),
      emitter_spacing_m: 1, line_spacing_m: 3, soil: SOILS[i % SOILS.length]!,
      days_since_irrigation: 1 + (i % 9), rain_mm: i % 3,
    },
  };
}

console.log(`${cpus()[0]!.model}, load ${loadavg()[0]!.toFixed(1)} on ${cpus().length} threads`);
let next = 0;
for (const parcels of [100, 1_000, 10_000, 100_000]) {
  const start = performance.now();
  for (let i = 0; i < parcels; i++) {
    const req = parcel(next++);
    irrigation(engine.water(waterInput(req), req.irrigation.crop), "2026-01-01", req);
  }
  const seconds = (performance.now() - start) / 1000;
  console.log(`${parcels} parcels: ${seconds.toFixed(3)} s, ${Math.round(parcels / seconds)} per second`);
}
