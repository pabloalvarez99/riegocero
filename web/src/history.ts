// When may the page trust its own record, and when must it ask first? The record itself and its
// sums are in ledger.ts.
import { applied, effectiveRain, owed, SHARE, type Ledger, type PastDay } from "./ledger.ts";

export function readLedger(text: string | null): Ledger | null {
  try {
    const v = JSON.parse(text ?? "") as Partial<Ledger>;
    const ok =
      Number.isFinite(v.owed0_mm) &&
      Array.isArray(v.log) &&
      v.log.every((e) => /^\d{4}-\d\d-\d\d$/.test(e.date) && Number.isFinite(e.said_net_mm) && [null, "yes", "less", "no"].includes(e.did) &&
        [undefined, "yes", "no", "unknown"].includes(e.anyway) && (e.wait_net_mm === undefined || Number.isFinite(e.wait_net_mm)) && (e.used_mm === undefined || Number.isFinite(e.used_mm)));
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

/**
 * No figure over an unanswered card, or over days nobody has told us about, until the days are typed.
 * With the phone's date behind the record's there is none either, whatever was typed: a figure
 * would be written over days that are not counted yet, and what was short would be lost.
 */
export function noFigure(ledger: Ledger | null, today: string): boolean {
  const now = status(ledger, today);
  return now === "future" || (!ledger?.corrected && (now === "ask" || now === "gap"));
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

/**
 * The record after the farmer types when they last watered. How much went in then is not known,
 * so what the record had short is still owed; a date further back can only add to it.
 * `claimed` is `startOwed` for the typed date. After days without a card only what the last one
 * left short is kept: the days since are covered by the typed date.
 */
export function corrected(ledger: Ledger, past: PastDay[], today: string, claimed: number, rain_mm: number): Ledger {
  const last = ledger.log.at(-1);
  let left = owed(ledger, past, today);
  if (last && last.date < dayBefore(today)) {
    // After a long absence the weather served no longer reaches the record's first day: a day it
    // counts and we cannot see is taken at the use its card computed, and without rain. A record
    // saved before cards kept it has only the oldest day we have.
    const seen = [...past];
    for (let d = dayBefore(last.date); d >= ledger.log[0]!.date; d = dayBefore(d)) {
      if (!seen.some((p) => p.date === d)) seen.unshift({ date: d, etc_mm: ledger.log.find((e) => e.date === d)?.used_mm ?? past[0]?.etc_mm ?? 0, rain_mm: 0 });
    }
    // A card never answered is not taken as watered here: typing a date skips the question, and the
    // card says that what was short is still counted.
    const went = last.did === null && !last.anyway ? 0 : applied(last);
    left = owed(ledger, seen, last.date) - went - effectiveRain(rain_mm);
  } else if (last?.date === today && last.did) {
    left -= last.said_net_mm * SHARE[last.did];
  }
  left = Math.min(2000, Math.max(0, left));
  const start: Ledger = { owed0_mm: Math.max(claimed, left), log: [] };
  return left > claimed + 0.5 ? { ...start, kept: today } : start;
}

/** The record once it is typed that the last irrigation was `days` ago: a card after that day that was never answered was not watered. */
export function unwatered(ledger: Ledger, today: string, days: number): Ledger {
  let watered = today;
  for (let i = 0; i < days; i++) watered = dayBefore(watered);
  return { ...ledger, log: ledger.log.map((e) => (e.did === null && !e.anyway && e.date > watered && e.date < today ? { ...e, did: "no" } : e)) };
}

/** The farmer felt the soil and it is wet down to the roots: nothing is owed, whatever was. */
export function foundWet(): Ledger {
  return { owed0_mm: 0, log: [] };
}
