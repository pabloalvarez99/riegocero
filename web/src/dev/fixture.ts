// An invented valley for developing the drawing. Never part of a production build,
// and the page says so in large letters while it is on screen.
import type { NightResult, Scene } from "../scene.ts";
import type { Irrigation } from "../water.ts";

export function fixture(): { scene: Scene; dem: Int16Array; result: NightResult } {
  const nx = 200;
  const ny = 140;
  const dem = new Int16Array(nx * ny);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const floor = 250 + (ny - y) * 0.5;
      const axis = 110 + 25 * Math.sin(y / 35);
      const side = Math.abs(x - axis) / 90;
      const ridge = 18 * Math.sin(x / 9 + y / 17) * Math.min(1, side * 2);
      dem[y * nx + x] = Math.round(floor + 420 * side ** 2 + ridge);
    }
  }
  const col = 100;
  const row = 80;
  const minutes: number[] = [];
  for (let m = 18 * 60; m <= 33 * 60; m += 20) minutes.push(m);
  const tair = new Float32Array(minutes.length * nx * ny);
  const p10: number[] = [];
  const p50: number[] = [];
  const p90: number[] = [];
  const pFrost: number[] = [];
  minutes.forEach((m, k) => {
    const f = (m - 18 * 60) / (15 * 60);
    const air = 11 - 10 * Math.sqrt(f);
    const pool = 260 + 90 * f;
    for (let i = 0; i < nx * ny; i++) {
      const cold = Math.max(0, Math.min(1, (pool + 40 - dem[i]!) / 70));
      tair[k * nx * ny + i] = air - 5 * cold * Math.sqrt(f);
    }
    const t = tair[k * nx * ny + row * nx + col]!;
    p10.push(t - 1.5);
    p50.push(t);
    p90.push(t + 1.5);
    pFrost.push(1 / (1 + Math.exp(2.5 * t)));
  });
  const obs = minutes.map((m, k) => ({
    t: `${m < 1440 ? "2000-07-01" : "2000-07-02"}T${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00-04:00`,
    tair_c: Math.round((p50[k]! + 0.6 * Math.sin(k)) * 10) / 10,
  }));
  const scene: Scene = {
    id: "fixture",
    name: "Valle inventado",
    night: "2000-07-01",
    utc_offset_min: -240,
    grid: { nx, ny, cell_m: 60, lat_north: 0, lon_west: 0, epsg: 4326 },
    parcel: { lat: 0, lon: 0, col, row },
    station: { name: "Estación inventada", col: 112, row: 70, url: "" },
    obs,
    forecast: null,
    sources: [],
  };
  return { scene, dem, result: { minutes, tair, p10, p50, p90, pFrost } };
}

export function irrigationFixture(): Irrigation {
  return {
    day: "2000-07-02",
    crop: "Cultivo inventado",
    system: "drip",
    setup: { litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, mm_per_hour: null, days_since_irrigation: 2 },
    et0_mm: 1.6,
    etc_mm: 1.1,
    gross_mm: { low: 1, mid: 1.2, high: 1.5 },
    minutes: { low: 18, mid: 22, high: 27 },
    pulses: 1,
    fits: true,
    partial: false,
    kc: 0.85,
    net_mm: 5,
    efficiency: 0.9,
    short_mm: 5,
    error_pct: 30,
    wait: false,
    falls_short: false,
    holds_days: 3,
    capped: false,
    missing: ["soil"],
  };
}
