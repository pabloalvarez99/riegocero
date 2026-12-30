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
  /** Today's water. Null when the irrigation system is unknown. */
  gross_mm: Range | null;
  minutes: Range | null;
  /** Runs to divide today's water into; 0 when nothing is needed. */
  pulses: number;
  /** False when the system cannot give today's water within a day. */
  fits: boolean;
  /** Set by the page when the day of the card is not 24 hours long: the clocks change. */
  day_hours?: number;
  /** The demand was cut to what the root zone can have lost. */
  capped: boolean;
  /** The shortfall is larger than today's water. */
  partial: boolean;
  /** The account behind the figure, central values: crop coefficient, net water
   * put back today, application efficiency and net water short. */
  kc: number;
  net_mm: number;
  efficiency: number | null;
  short_mm: number;
  /** The figure may be off by this much either way, percent. Provisional: only
   * the forecast's own error. */
  error_pct: number;
  /** Rain is expected and the soil can stand a day: do nothing today. The
   * figures are then tomorrow's, if it did not rain. */
  wait: boolean;
  /** The forecast's chance of rain it was asked with, percent. */
  rain_chance_pct?: number | null;
  /** The real use is more than the system gives in a day: the figure is its
   * most, and the crop goes short. The card must say so. */
  falls_short: boolean;
  /** Days a full root zone lasts at today's use before the crop goes thirsty. */
  holds_days: number;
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
