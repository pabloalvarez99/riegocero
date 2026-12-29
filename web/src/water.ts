// Irrigation result, as described in CONTRATO.md.

export interface Range {
  low: number;
  mid: number;
  high: number;
}

export interface Irrigation {
  day: string;
  crop: string;
  system: "drip" | "micro" | "sprinkler" | "furrow" | null;
  et0_mm: number;
  etc_mm: number;
  /** The equipment and history the minutes are computed for. */
  setup: {
    litres_per_hour: number | null;
    emitter_spacing_m: number | null;
    line_spacing_m: number | null;
    mm_per_hour: number | null;
    days_since_irrigation: number;
  };
  /** Null when the irrigation system is unknown. */
  gross_mm: Range | null;
  minutes: Range | null;
  /** The dose may not fit in the root zone: apply it in two turns. */
  split: boolean;
  missing: string[];
}

/** "14" when the range rounds to one value, otherwise "12–18". */
export function rangeText(r: Range): string {
  const lo = Math.round(r.low);
  const hi = Math.round(r.high);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/** Minutes, or hours to the half hour once a run is longer than three of them. */
export function duration(minutes: Range): { text: string; unit: "minutes" | "hours" } {
  if (minutes.high < 180) return { text: rangeText(minutes), unit: "minutes" };
  const h = (m: number) => Math.round(m / 30) / 2;
  const lo = h(minutes.low);
  const hi = h(minutes.high);
  return { text: lo === hi ? String(lo) : `${lo}–${hi}`, unit: "hours" };
}
