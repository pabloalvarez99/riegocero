// Days without a forecast. A failed request is kept on the phone, and the card says since when
// there is none. Not to be confused with a gap in the watering record.
export interface Outage {
  /** The day the last forecast arrived. */
  ok: string | null;
  /** The first and latest day a request failed since then. */
  first: string | null;
  last: string | null;
}

const NONE: Outage = { ok: null, first: null, last: null };

export function readOutage(text: string | null): Outage {
  try {
    return { ...NONE, ...(JSON.parse(text ?? "null") as Partial<Outage> | null) };
  } catch {
    return NONE;
  }
}

export const arrived = (today: string): Outage => ({ ...NONE, ok: today });

export const failed = (o: Outage, today: string): Outage => ({ ok: o.ok, first: o.first ?? today, last: today });

/**
 * The day since which there is no forecast, or null: said only when today's request failed and
 * the last forecast, or the first failure when none ever arrived, is two days old or more.
 */
export function noForecastSince(o: Outage, today: string): string | null {
  const since = o.ok ?? o.first;
  if (o.last !== today || since === null) return null;
  return Date.parse(today) - Date.parse(since) >= 2 * 86_400_000 ? since : null;
}
