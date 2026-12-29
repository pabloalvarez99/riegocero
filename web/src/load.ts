// Reads scene.json and dem.bin. Anything that does not match CONTRATO.md is an error:
// a page that guesses would show a confident picture of the wrong place.
import type { Scene } from "./scene.ts";

export function parseDem(buf: ArrayBuffer, nx: number, ny: number): Int16Array {
  if (buf.byteLength !== nx * ny * 2) throw new Error(`dem.bin: ${buf.byteLength} bytes, expected ${nx * ny * 2}`);
  const view = new DataView(buf);
  const out = new Int16Array(nx * ny);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true);
  return out;
}

export function parseScene(raw: unknown): Scene {
  const s = raw as Scene;
  const fail = (what: string): never => {
    throw new Error(`scene.json: ${what}`);
  };
  const count = (v: unknown) => Number.isInteger(v) && (v as number) > 1;
  if (!count(s?.grid?.nx) || !count(s.grid.ny) || !(s.grid.cell_m > 0)) fail("grid");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.night)) fail("night");
  for (const k of s.station ? (["parcel", "station"] as const) : (["parcel"] as const)) {
    const p = s[k]!;
    const inside = Number.isInteger(p?.col) && Number.isInteger(p.row) && p.col >= 0 && p.row >= 0;
    if (!inside || p.col >= s.grid.nx || p.row >= s.grid.ny) fail(`${k} outside the grid`);
  }
  if (!Array.isArray(s.obs) || !Array.isArray(s.sources)) fail("obs and sources must be lists");
  return s;
}
