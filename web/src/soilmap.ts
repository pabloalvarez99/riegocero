// What the national soil map says at a point: a proposal for the hand test to confirm,
// never a soil the card uses by itself. CLSoilMaps (Dinamarca and others), CC BY 4.0.

export const SOURCE = "https://doi.org/10.5281/zenodo.7464210";

// scripts/make_soil.py writes the tiles.
const CELL = 0.003;
const SIDE = 200;
const TILE = CELL * SIDE;

/** The engine's soil for each class of the map, 1 to 11. The engine has no sandy clay,
 * sandy clay loam, silty clay or silty clay loam: the nearest is proposed. */
const SOILS = [
  null,
  "clay", // clay
  "clay_loam", // clay loam
  "loam", // loam
  "loamy_sand", // loamy sand
  "sand", // sand
  "clay_loam", // sandy clay
  "clay_loam", // sandy clay loam
  "sandy_loam", // sandy loam
  "clay", // silty clay
  "clay_loam", // silty clay loam
  "silt_loam", // silt loam
] as const;

export type MapSoil = NonNullable<(typeof SOILS)[number]>;

/** Which tile holds a point, and where in it. */
export function cell(lat: number, lon: number): { tile: string; index: number } {
  const row = Math.floor(-lat / TILE);
  const column = Math.floor(-lon / TILE);
  const y = Math.min(SIDE - 1, Math.floor((-lat - row * TILE) / CELL));
  const x = Math.min(SIDE - 1, Math.floor((lon + (column + 1) * TILE) / CELL));
  return { tile: `${row}_${column}`, index: y * SIDE + x };
}

/** `read` returns the bytes of a tile, or null when there is none or no signal. */
export async function proposeSoil(lat: number, lon: number, read: (tile: string) => Promise<Uint8Array | null>): Promise<MapSoil | null> {
  const at = cell(lat, lon);
  const bytes = await read(at.tile);
  return bytes && bytes.length === SIDE * SIDE ? (SOILS[bytes[at.index]!] ?? null) : null;
}

export async function readTile(tile: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(`./data/soil/${tile}.bin`);
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
