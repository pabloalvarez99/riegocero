// The card can say "wait for the rain". The page must remember it: the answer it saved about the
// last irrigation does not grow by itself, and the day waited would be forgotten.

/** What the last card said, as the page saves it beside the parcel. */
export interface Last {
  /** The day of that card, YYYY-MM-DD, local to the parcel. */
  date: string;
  /** Days without irrigation it was computed for. */
  since: number;
  wait: boolean;
}

/**
 * Days since the last irrigation to compute today's card with. `answered` is what the farmer
 * said; a new answer from the farmer replaces the memory, so the page drops `last` then.
 */
export function daysSince(answered: number, last: Last | null, today: string): number {
  if (!last) return answered;
  const gap = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last.date}T00:00:00Z`)) / 86_400_000);
  // The same day's card is the same card. After a wait, every day since is a day without water.
  if (gap === 0) return last.since;
  return last.wait && gap > 0 ? Math.min(60, last.since + gap) : answered;
}

/** What was saved, or null when there is none or it cannot be trusted. */
export function readLast(text: string | null): Last | null {
  try {
    const v = JSON.parse(text ?? "") as Partial<Last>;
    const ok = typeof v.date === "string" && /^\d{4}-\d\d-\d\d$/.test(v.date) && Number.isFinite(v.since) && typeof v.wait === "boolean";
    return ok ? (v as Last) : null;
  } catch {
    return null;
  }
}
