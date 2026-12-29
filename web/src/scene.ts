// The replay scene and the frost result, as described in CONTRATO.md.

export interface Grid {
  nx: number;
  ny: number;
  cell_m: number;
  lat_north: number;
  lon_west: number;
  epsg: number;
}

export interface Obs {
  t: string;
  tair_c: number | null;
}

export interface Source {
  what: string;
  name: string;
  url: string;
  licence: string;
  fetched: string;
}

export interface Scene {
  id: string;
  name: string;
  night: string;
  utc_offset_min: number;
  grid: Grid;
  parcel: { lat: number; lon: number; col: number; row: number };
  /** Only invented data has one: the published scene names no station. */
  station?: { name: string; col: number; row: number; url: string };
  obs: Obs[];
  /** Present when the night was chosen on purpose, which the page must say. */
  selection_note?: string;
  forecast: { source: string; issued: string; url: string; tmin_c: number } | null;
  sources: Source[];
}

export interface NightResult {
  /** Minutes after local midnight of the evening; values past 1440 are the next morning. */
  minutes: number[];
  /** Air temperature at 2 m, °C, `minutes.length * ny * nx`, rows north to south. */
  tair: Float32Array;
  /** Parcel cell, one entry per step. */
  p10: number[];
  p50: number[];
  p90: number[];
  pFrost: number[];
}

/** First step whose frost probability reaches `threshold`, or null. */
export function frostFrom(r: NightResult, threshold: number): number | null {
  const i = r.pFrost.findIndex((p) => p >= threshold);
  return i < 0 ? null : r.minutes[i]!;
}

export function clock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Station observation as minutes on the same axis as `NightResult.minutes`. */
export function obsMinutes(t: string, night: string): number {
  const hh = Number(t.slice(11, 13));
  const mm = Number(t.slice(14, 16));
  return (t.slice(0, 10) === night ? 0 : 1440) + hh * 60 + mm;
}

export function nearestObs(scene: Scene, minute: number, maxGap = 30): number | null {
  let best: number | null = null;
  let gap = maxGap;
  for (const o of scene.obs) {
    const d = Math.abs(obsMinutes(o.t, scene.night) - minute);
    if (o.tair_c !== null && d <= gap) {
      gap = d;
      best = o.tair_c;
    }
  }
  return best;
}
