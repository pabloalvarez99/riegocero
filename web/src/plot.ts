// The farmer's own parcel: corners on the scene grid and how it is irrigated.
// It is stored on this phone and nowhere else.
import type { WaterRequest } from "./engine.ts";
import type { Grid } from "./scene.ts";

/** A point in cell units: column and row, fractions allowed. */
export type Point = [number, number];

export interface Plot {
  corners: Point[];
  irrigation: WaterRequest["irrigation"];
}

export function areaHa(corners: Point[], cellM: number): number {
  let twice = 0;
  corners.forEach(([x, y], i) => {
    const [u, v] = corners[(i + 1) % corners.length]!;
    twice += x * v - u * y;
  });
  return (Math.abs(twice) / 2) * (cellM * cellM) * 1e-4;
}

/** From the middle of the corners to the farthest one, and a cell more: the middle is kept to the cell. */
export function radiusKm(corners: Point[], cellM: number): number {
  const mean = (i: 0 | 1) => corners.reduce((s, p) => s + p[i], 0) / corners.length;
  const [x, y] = [mean(0), mean(1)];
  return ((Math.max(...corners.map((p) => Math.hypot(p[0] - x, p[1] - y))) + 1) * cellM) / 1000;
}

function inside(corners: Point[], x: number, y: number): boolean {
  let odd = false;
  corners.forEach(([x1, y1], i) => {
    const [x2, y2] = corners[(i + 1) % corners.length]!;
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd;
  });
  return odd;
}

/** The cell that stands for the parcel and the mean height of the cells it covers. */
export function footprint(corners: Point[], dem: Int16Array, grid: Grid): { col: number; row: number; elevation_m: number } {
  const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v)));
  const mean = (i: 0 | 1) => corners.reduce((s, p) => s + p[i], 0) / corners.length;
  const col = clamp(mean(0), grid.nx);
  const row = clamp(mean(1), grid.ny);
  let sum = 0;
  let n = 0;
  for (let y = 0; y < grid.ny; y++) {
    for (let x = 0; x < grid.nx; x++) {
      if (!inside(corners, x + 0.5, y + 0.5)) continue;
      sum += dem[y * grid.nx + x]!;
      n++;
    }
  }
  // A parcel smaller than a cell covers no cell centre: use the cell it sits in.
  return { col, row, elevation_m: n ? Math.round(sum / n) : dem[row * grid.nx + col]! };
}

/** Latitude of a row position on a grid in degrees (CONTRATO.md, epsg 4326). */
export function latitude(grid: Grid, row: number): number {
  return grid.lat_north - (row * grid.cell_m) / 111_320;
}

export function longitude(grid: Grid, col: number): number {
  const mid = latitude(grid, grid.ny / 2);
  return grid.lon_west + (col * grid.cell_m) / (111_320 * Math.cos((mid * Math.PI) / 180));
}

/** The scene's weather applied to this parcel. */
export function plotRequest(plot: Plot, dem: Int16Array, grid: Grid, day: WaterRequest["day"]): WaterRequest {
  const at = footprint(plot.corners, dem, grid);
  return {
    day: { ...day, latitude_deg: latitude(grid, at.row + 0.5), elevation_m: at.elevation_m },
    irrigation: plot.irrigation,
  };
}

/** What was saved, or null when it does not fit this scene any more. */
export function readPlot(text: string | null, grid: Grid): Plot | null {
  try {
    const p = JSON.parse(text ?? "null") as Plot | null;
    const ok =
      p !== null &&
      Array.isArray(p.corners) &&
      p.corners.length >= 3 &&
      p.corners.every(([x, y]) => x >= 0 && y >= 0 && x <= grid.nx && y <= grid.ny) &&
      typeof p.irrigation.crop === "string";
    return ok ? p : null;
  } catch {
    return null;
  }
}
