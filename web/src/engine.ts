// Calls crates/bindings. NaN stands for "not known" on both sides.
import type { Irrigation } from "./water.ts";

interface Exports {
  memory: WebAssembly.Memory;
  rc_alloc(len: number): number;
  rc_free(ptr: number, len: number): void;
  rc_cold(input: number, len: number, out: number, outLen: number): number;
  rc_water(input: number, crop: number, cropLen: number, out: number): number;
}

export const MISSING = ["humidity", "wind", "solar", "system", "flow", "soil"];
const STAGES = ["initial", "development", "mid", "late"];
const SYSTEMS = ["drip", "micro", "sprinkler", "furrow"] as const;
const SOILS = ["sand", "loamy_sand", "sandy_loam", "loam", "silt_loam", "clay_loam", "clay"];

/** The `day` and `irrigation` objects of scene.json. */
export interface WaterRequest {
  day: Partial<Record<(typeof DAY)[number] | "rain_forecast_mm" | "rain_chance_pct", number | null>>;
  irrigation: {
    crop: string;
    stage: string;
    system: string | null;
    litres_per_hour?: number | null;
    emitter_spacing_m?: number | null;
    line_spacing_m?: number | null;
    mm_per_hour?: number | null;
    soil: string | null;
    days_since_irrigation: number;
    rain_mm: number;
    /** From the record on the phone (`ledger.ts`): mm left short before today, and
     * the crop's real use of the last days, mm per day. */
    owed_mm?: number | null;
    recent_etc_mm?: number | null;
  };
}

const DAY = [
  "latitude_deg",
  "elevation_m",
  "day_of_year",
  "tmin_c",
  "tmax_c",
  "dew_c",
  "rh_max",
  "rh_min",
  "wind_ms",
  "wind_height_m",
  "solar_mj_m2",
] as const;

/** Position in `table`, NaN for unknown, and an error for a word the engine does not have. */
function code(table: readonly string[], word: string | null, what: string): number {
  if (word === null) return NaN;
  const i = table.indexOf(word);
  if (i < 0) throw new Error(`unknown ${what}: ${word}`);
  return i;
}

export function waterInput({ day, irrigation: r }: WaterRequest): number[] {
  const n = (v: number | null | undefined) => v ?? NaN;
  return [
    ...DAY.map((k) => n(day[k])),
    code(STAGES, r.stage, "stage"),
    code(SYSTEMS, r.system, "system"),
    n(r.litres_per_hour),
    n(r.emitter_spacing_m),
    n(r.line_spacing_m),
    n(r.mm_per_hour),
    code(SOILS, r.soil, "soil"),
    r.days_since_irrigation,
    r.rain_mm,
    n(day.rain_forecast_mm),
    n(day.rain_chance_pct),
    n(r.owed_mm),
    n(r.recent_etc_mm),
  ];
}

export async function load(wasm: BufferSource) {
  const { instance } = await WebAssembly.instantiate(wasm);
  const x = instance.exports as unknown as Exports;
  return {
    /** Depth of cold air, `outLen` doubles, as `riegocero_bindings::cold` lays them out. */
    cold(input: Float64Array, outLen: number): Float64Array {
      const inPtr = x.rc_alloc(input.length);
      const outPtr = x.rc_alloc(outLen);
      try {
        new Float64Array(x.memory.buffer, inPtr, input.length).set(input);
        if (x.rc_cold(inPtr, input.length, outPtr, outLen) !== 0) throw new Error("the engine refused the night");
        return new Float64Array(x.memory.buffer, outPtr, outLen).slice();
      } finally {
        x.rc_free(inPtr, input.length);
        x.rc_free(outPtr, outLen);
      }
    },
    /** The raw output slots of `riegocero_bindings::water`. */
    water(input: number[], crop: string): number[] {
      const name = new TextEncoder().encode(crop);
      const nIn = input.length;
      const nName = Math.max(1, Math.ceil(name.length / 8));
      const nOut = 21;
      const inPtr = x.rc_alloc(nIn);
      const namePtr = x.rc_alloc(nName);
      const outPtr = x.rc_alloc(nOut);
      try {
        // Views are made after the last allocation: growing memory detaches older ones.
        new Float64Array(x.memory.buffer, inPtr, nIn).set(input);
        new Uint8Array(x.memory.buffer, namePtr, name.length).set(name);
        if (x.rc_water(inPtr, namePtr, name.length, outPtr) !== 0) throw new Error("the engine refused the input");
        return [...new Float64Array(x.memory.buffer, outPtr, nOut)];
      } finally {
        x.rc_free(inPtr, nIn);
        x.rc_free(namePtr, nName);
        x.rc_free(outPtr, nOut);
      }
    },
  };
}

export function irrigation(out: number[], day: string, req: WaterRequest): Irrigation {
  const range = (i: number) => (Number.isNaN(out[i]!) ? null : { low: out[i]!, mid: out[i + 1]!, high: out[i + 2]! });
  return {
    day,
    crop: req.irrigation.crop,
    system: req.irrigation.system as Irrigation["system"],
    setup: {
      litres_per_hour: req.irrigation.litres_per_hour ?? null,
      emitter_spacing_m: req.irrigation.emitter_spacing_m ?? null,
      line_spacing_m: req.irrigation.line_spacing_m ?? null,
      mm_per_hour: req.irrigation.mm_per_hour ?? null,
      days_since_irrigation: req.irrigation.days_since_irrigation,
    },
    gross_mm: range(0),
    minutes: range(3),
    et0_mm: out[6]!,
    etc_mm: out[7]!,
    pulses: out[8]!,
    fits: out[10] === 1,
    capped: out[11] === 1,
    partial: out[12] === 1,
    kc: out[13]!,
    net_mm: out[14]!,
    efficiency: Number.isNaN(out[15]!) ? null : out[15]!,
    short_mm: out[16]!,
    error_pct: out[17]!,
    wait: out[18] === 1,
    rain_chance_pct: req.day.rain_chance_pct ?? null,
    falls_short: out[19] === 1,
    holds_days: out[20]!,
    missing: MISSING.filter((_, b) => out[9]! & (1 << b)),
  };
}
