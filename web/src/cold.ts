// The night's cold air as `bindings::cold` returns it: depth per coarse cell, picture after picture.
import type { Scene } from "./scene.ts";

export const COARSEN = 2;
export const STEP_MIN = 30;

export interface Cold {
  nx: number;
  ny: number;
  frames: number;
  /** Metres, `frames * ny * nx`. */
  depth: Float64Array;
}

export interface Hourly {
  t: string;
  tair_c: number;
  tdew_c: number;
  wind_ms: number;
  cloud_frac: number;
}

/** The input of `bindings::cold` for a scene. */
export function coldInput(grid: Scene["grid"], referenceM: number, hourly: Hourly[], dem: Int16Array): Float64Array {
  const head = [grid.nx, grid.ny, grid.cell_m, referenceM, hourly.length];
  const weather = hourly.flatMap((h) => [h.tair_c, h.tdew_c, h.wind_ms, h.cloud_frac]);
  const out = new Float64Array(head.length + weather.length + dem.length);
  out.set(head);
  out.set(weather, head.length);
  out.set(dem, head.length + weather.length);
  return out;
}

export function coldShape(nx: number, ny: number, hours: number): [number, number, number] {
  return [Math.floor(nx / COARSEN), Math.floor(ny / COARSEN), (hours - 1) * (60 / STEP_MIN) + 1];
}

/** Depth over a terrain position (in fine cells), blended between cells and between pictures. */
export function depthAt(c: Cold, col: number, row: number, pos: number): number {
  const x = Math.max(0, Math.min(c.nx - 1, (col + 0.5) / COARSEN - 0.5));
  const y = Math.max(0, Math.min(c.ny - 1, (row + 0.5) / COARSEN - 0.5));
  const k = Math.max(0, Math.min(c.frames - 1, pos));
  const [x0, y0, k0] = [Math.floor(x), Math.floor(y), Math.floor(k)];
  const [x1, y1, k1] = [Math.min(x0 + 1, c.nx - 1), Math.min(y0 + 1, c.ny - 1), Math.min(k0 + 1, c.frames - 1)];
  const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
  const at = (f: number) => {
    const v = (i: number, j: number) => c.depth[f * c.nx * c.ny + j * c.nx + i]!;
    return lerp(lerp(v(x0, y0), v(x1, y0), x - x0), lerp(v(x0, y1), v(x1, y1), x - x0), y - y0);
  };
  return lerp(at(k0), at(k1), k - k0);
}
