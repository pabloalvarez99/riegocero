// The card without drawing, in every comuna from Copiapó to Curicó, for every crop on offer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cropSource } from "../src/cropsource.ts";
import { irrigation, load, waterInput } from "../src/engine.ts";
import { cropName } from "../src/i18n.ts";
import { CROPS, quickPlot, type Comuna } from "../src/quick.ts";

const comunas = JSON.parse(readFileSync(new URL("../public/data/comunas.json", import.meta.url), "utf8")) as Comuna[];
const valleys = comunas.filter(
  (c) => ["Atacama", "Coquimbo", "Valparaíso", "Metropolitana", "O'Higgins"].includes(c[1]) || (c[1] === "Maule" && c[2] >= -35.1),
);

test("every crop gives a figure in every comuna of the drip valleys, summer and spring", async () => {
  const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
  assert.ok(valleys.some((c) => c[0] === "Copiapo") && valleys.some((c) => c[0].startsWith("Curic")));
  for (const crop of CROPS) {
    assert.notEqual(cropName("es", crop), `crop_${crop}`);
    assert.ok(cropSource("es", crop));
    for (const comuna of valleys) {
      const q = quickPlot(comuna, { crop, stage: "mid", drippers: 4, litres: 4, plant_m: 2, row_m: 4, since: 1 });
      for (const day_of_year of [15, 288]) {
        const req = {
          day: { latitude_deg: comuna[2], elevation_m: comuna[4], day_of_year, tmin_c: 12, tmax_c: 30, dew_c: 8, wind_ms: 2, wind_height_m: 10 },
          irrigation: q.irrigation,
        };
        const w = irrigation(engine.water(waterInput(req), crop), "2027-01-15", req);
        assert.ok(w.etc_mm > 1 && w.etc_mm < 12, `${comuna[0]} ${crop}: ${w.etc_mm}`);
        assert.ok(w.pulses >= 1, `${comuna[0]} ${crop}`);
      }
    }
  }
});
