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
  gross_mm: Range;
  minutes: Range | null;
  missing: string[];
  source: string;
}

/** "14" when the range rounds to one value, otherwise "12–18". */
export function rangeText(r: Range): string {
  const lo = Math.round(r.low);
  const hi = Math.round(r.high);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}
