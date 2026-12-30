// The record of one parcel, kept on the phone: what each card said, what the farmer did, and what
// the root zone is left short of when the real weather of those days is known.

export type Did = "yes" | "less" | "no";
export type Anyway = "yes" | "no" | "unknown";

export interface Entry {
  /** The day of the card, YYYY-MM-DD, local to the parcel. */
  date: string;
  /** Net water the card said to put back, mm. 0 when it said to wait. */
  said_net_mm: number;
  /** The answer to «did you irrigate what it said?»; null while unanswered. */
  did: Did | null;
  /** On a card that said to wait: today's water without that rain, mm, for whoever watered all the same. */
  wait_net_mm?: number;
  /** The answer to «did you water all the same?»; absent while unanswered, which counts as not. */
  anyway?: Anyway;
  /** The use the card computed for its day, mm: all that is known of it once its weather is no longer served. */
  used_mm?: number;
}

export interface Ledger {
  /** Short before the first card, mm: the farmer's days without irrigation, less one. */
  owed0_mm: number;
  log: Entry[];
  /** The farmer has just typed another date; applied when the past weather is at hand. */
  corrected?: boolean;
  /** The day a correction left more owed than the typed date gives: that card says so. */
  kept?: string;
}

/** A past day: crop use computed from the weather there was, and the rain that fell. */
export interface PastDay {
  date: string;
  etc_mm: number;
  /** Null when the answer lacks it: none is counted, and the card says so. */
  rain_mm: number | null;
}

/** "Less" counts as half. Unanswered counts as done: the card says so next to the question. */
export const SHARE: Record<Did, number> = { yes: 1, less: 0.5, no: 0 };
/** Past rain is a model's figure, not a gauge: half of it, less what evaporates. */
export const effectiveRain = (mm: number) => Math.max(0, 0.5 * mm - 1);

/** Net water a day's card is taken to have put in, mm. «Not remembered» counts as done, like no answer to a card to water. */
export function applied(e: Entry): number {
  if (e.anyway && e.anyway !== "no") return e.wait_net_mm ?? 0;
  return e.said_net_mm * SHARE[e.did ?? "yes"];
}

/**
 * What the root zone is short of this morning, mm. Every day since the first card adds the use
 * there really was and takes away what went in; a day without a card had no irrigation from us.
 * Water beyond full drains away, so the balance never goes below zero.
 */
export function owed(ledger: Ledger, past: PastDay[], today: string): number {
  const first = ledger.log[0]?.date;
  if (first === undefined) return ledger.owed0_mm;
  let short = ledger.owed0_mm;
  for (const day of past) {
    if (day.date < first || day.date >= today) continue;
    const e = ledger.log.find((x) => x.date === day.date);
    short = Math.max(0, short + day.etc_mm - (e ? applied(e) : 0) - effectiveRain(day.rain_mm ?? 0));
  }
  return short;
}

/** Mean real use of the last three days known, mm per day; null without any. */
export function recentUse(past: PastDay[], today: string): number | null {
  const last = past.filter((d) => d.date < today).sort((a, b) => a.date.localeCompare(b.date)).slice(-3);
  return last.length ? last.reduce((sum, d) => sum + d.etc_mm, 0) / last.length : null;
}

/** Writes down today's card, keeping an answer already given. Old entries are dropped. */
export function record(ledger: Ledger, date: string, said_net_mm: number, wait_net_mm?: number, used_mm?: number): Ledger {
  const before = ledger.log.find((e) => e.date === date);
  const entry: Entry = { date, said_net_mm, did: before?.did ?? null };
  if (wait_net_mm !== undefined) entry.wait_net_mm = wait_net_mm;
  if (before?.anyway) entry.anyway = before.anyway;
  if (used_mm !== undefined) entry.used_mm = used_mm;
  const log = [...ledger.log.filter((e) => e.date !== date), entry];
  return { ...ledger, log: log.sort((a, b) => a.date.localeCompare(b.date)).slice(-60) };
}

export function answer(ledger: Ledger, date: string, did: Did): Ledger {
  return { ...ledger, log: ledger.log.map((e) => (e.date === date ? { ...e, did } : e)) };
}

export function answerAnyway(ledger: Ledger, date: string, anyway: Anyway): Ledger {
  return { ...ledger, log: ledger.log.map((e) => (e.date === date ? { ...e, anyway } : e)) };
}

/**
 * Whether the card may tell the farmer to wait for rain: not on top of a watering
 * nobody has confirmed. When false, the page leaves the rain forecast out.
 */
export function mayWait(ledger: Ledger, today: string): boolean {
  const before = ledger.log.filter((e) => e.date < today);
  // The first card rests on what the farmer has just typed.
  if (before.length === 0) return true;
  if (before[before.length - 1]!.anyway === "unknown") return false;
  const told = before.filter((e) => e.said_net_mm > 0);
  const last = told[told.length - 1];
  return last !== undefined && last.did !== null;
}
