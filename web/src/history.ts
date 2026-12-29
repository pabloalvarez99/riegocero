// When may the page trust its own record, and when must it ask first? The record itself and its
// sums are in ledger.ts.
import { owed, type Ledger, type PastDay } from "./ledger.ts";

export function readLedger(text: string | null): Ledger | null {
  try {
    const v = JSON.parse(text ?? "") as Partial<Ledger>;
    const ok =
      Number.isFinite(v.owed0_mm) &&
      Array.isArray(v.log) &&
      v.log.every((e) => /^\d{4}-\d\d-\d\d$/.test(e.date) && Number.isFinite(e.said_net_mm) && [null, "yes", "less", "no"].includes(e.did));
    return ok ? (v as Ledger) : null;
  } catch {
    return null;
  }
}

export function dayBefore(date: string): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * - new: nothing recorded, the farmer's own answer about the last irrigation is used.
 * - gap: days went by without a card; nothing is charged to them without asking.
 * - ask: yesterday's card said to water and there is no answer; no figure until there is one.
 * - ready: the record is complete up to yesterday.
 * - future: the record holds a later day than the phone's; no figure until the dates agree.
 */
export type Status = "new" | "gap" | "ask" | "ready" | "future";

export function status(ledger: Ledger | null, today: string): Status {
  const last = ledger?.log.at(-1);
  if (!last) return "new";
  if (last.date > today) return "future";
  if (last.date === today) {
    const before = ledger!.log.find((e) => e.date === dayBefore(today));
    return before && before.said_net_mm > 0 && before.did === null ? "ask" : "ready";
  }
  if (last.date < dayBefore(today)) return "gap";
  return last.said_net_mm > 0 && last.did === null ? "ask" : "ready";
}

/** Short before the first card: the days without water less one, at today's use, less the rain. */
export function startOwed(days: number, rain_mm: number, etc_mm: number): number {
  return Math.min(2000, Math.max(0, (days - 1) * etc_mm - rain_mm));
}

/**
 * Moves the start of the record to yesterday. The weather of older days is only served for a while:
 * what they left short is added up while it is known, or what was repaid then would be charged
 * again once they drop out of the answer.
 */
export function rebase(ledger: Ledger, past: PastDay[], today: string): Ledger {
  const yesterday = dayBefore(today);
  if (!ledger.log.some((e) => e.date === yesterday) || ledger.log[0]!.date >= yesterday) return ledger;
  return { owed0_mm: owed(ledger, past, yesterday), log: ledger.log.filter((e) => e.date >= yesterday) };
}

/** Whether a day since the first card lacks its real weather. */
export function missingPast(ledger: Ledger, past: PastDay[], today: string): boolean {
  if (!past.length) return true;
  const first = ledger.log[0]?.date;
  if (first === undefined) return false;
  const known = new Set(past.map((d) => d.date));
  for (let d = dayBefore(today); d >= first; d = dayBefore(d)) if (!known.has(d)) return true;
  return false;
}

/** Whether a day the balance counts has no figure for its rain. */
export function missingRain(ledger: Ledger, past: PastDay[], today: string): boolean {
  const first = ledger.log[0]?.date;
  return first !== undefined && past.some((d) => d.rain_mm === null && d.date >= first && d.date < today);
}
