// When a dose does not fit in the wetted soil, only one part of it is for today. Splitting it
// into several runs hours apart does not help: the soil is full after the first.
import type { Lang } from "./i18n.ts";
import type { Irrigation, Range } from "./water.ts";

export interface Dose {
  minutes: Range | null;
  gross_mm: Range | null;
  /** Only today's part of a larger shortfall; the rest is not made up. */
  partial: boolean;
}

/** What to put on now. */
export function dose(w: Irrigation): Dose {
  const n = w.turns.high;
  if (n <= 1) return { minutes: w.minutes, gross_mm: w.gross_mm, partial: false };
  const part = (r: Range | null) => r && { low: r.low / n, mid: r.mid / n, high: r.high / n };
  return { minutes: part(w.minutes), gross_mm: part(w.gross_mm), partial: true };
}

function every(lang: Lang, days: number): string {
  if (lang === "es") return days > 1 ? `cada ${days} días` : "todos los días";
  return days > 1 ? `every ${days} days` : "every day";
}

/** Sentences for the card; empty when the dose can go in at once. */
export function turnsText(lang: Lang, w: Irrigation): string[] {
  const es = lang === "es";
  if (w.turns.high > 1) {
    return [
      es
        ? `Hoy pon solo eso. El suelo no puede guardar más de una vez: desde mañana riega ${every(lang, w.interval_days)} y no trates de recuperar lo atrasado.`
        : `Today apply only that. The soil cannot hold more at once: from tomorrow water ${every(lang, w.interval_days)} and do not try to make up what was missed.`,
    ];
  }
  if (!w.capped) return [];
  return [
    es
      ? "Pasó mucho sin regar: el suelo no puede haber perdido más agua que esta."
      : "It has been long since you watered: the soil cannot have lost more than this.",
  ];
}

/** The same in the few characters a text message has. */
export function turnsShort(lang: Lang, w: Irrigation): string {
  if (w.turns.high <= 1) return "";
  return lang === "es" ? ` hoy. Desde mañana, ${every(lang, w.interval_days)}` : ` today. Then ${every(lang, w.interval_days)}`;
}
