// The card as one short message: it travels by SMS or chat where the page would not load.
import { cropName, num, t, type Key, type Lang } from "./i18n.ts";
import { turnsShort } from "./turns.ts";
import { duration, type Irrigation } from "./water.ts";

/** What the message is about: the replayed night, or today for the farmer's or the example parcel. */
export type Kind = "example" | "today" | "exampleToday";

const SMS_HEAD = { example: "smsExample", today: "smsToday", exampleToday: "smsExampleToday" } as const;

export function cardText(lang: Lang, night: string, frost: string | null | undefined, w: Irrigation | null, kind: Kind = "example", plain = true): string {
  const d = `${night.slice(8, 10)}/${night.slice(5, 7)}`;
  // A replayed night says so, so that it cannot pass for today's advice.
  const lines = [t(lang, SMS_HEAD[kind], { d })];
  // `undefined`: frost was not computed, so the message says nothing about it either way.
  if (frost !== undefined) lines.push(frost === null ? t(lang, "smsNoFrost") : t(lang, "smsFrost", { t: frost }));
  if (w) {
    let amount: string | null = null;
    // A system that cannot keep up gets no figure to follow.
    if (!w.fits) amount = "";
    else if (w.minutes) {
      const m = w.minutes.mid;
      const run = duration({ low: m, mid: m, high: m });
      const text = lang === "es" ? run.text.replace(/\./g, ",") : run.text;
      amount = `${text.replace("–", "-")} ${run.unit === "hours" ? "h" : "min"}`;
    } else if (w.gross_mm) {
      amount = `${num(lang, w.gross_mm.mid)} mm`;
    }
    if (w.wait && w.fits && amount) {
      // Tomorrow's figure never travels as today's. Short, so that the message stays one.
      lines.push(t(lang, "smsWait", { a: w.pulses > 1 && w.minutes ? `${w.pulses}x ${Math.round(w.minutes.mid / w.pulses)} min` : amount }));
    } else if (amount !== null) {
      const what = [cropName(lang, w.crop), w.system ? t(lang, `system_${w.system}` as Key).toLowerCase() : ""];
      lines.push(`${what.filter(Boolean).join(", ")}: ${amount}${turnsShort(lang, w)}`.replace(": . ", ": "));
    }
    // The margin travels with the figure; "±" is not in the SMS alphabet.
    if (w.fits && w.minutes && w.pulses > 0) lines.push(t(lang, "smsError", { p: w.error_pct }));
    if (w.falls_short) lines.push(t(lang, "smsShort"));
    if (w.missing.length) lines.push(t(lang, "smsAssumed"));
  }
  lines.push(t(lang, "smsNotWarning"));
  // One accented vowel outside the GSM alphabet would cut the message to 70 characters.
  const text = lines.join("\n");
  if (!plain) return text;
  return text.replace(/[áíóúÁÍÓÚ]/g, (c) => c.normalize("NFD")[0]!);
}

/**
 * The card as it leaves the page, copied or sent: the warnings that travel with it, the card and,
 * last, to look at the soil before watering.
 */
export function shareText(lang: Lang, card: string, extra: string[]): string {
  return [...extra, card, t(lang, "shareSoil")].join("\n");
}

/**
 * A link that opens WhatsApp with the card written out; nothing is sent until the person sends
 * it. The text carries no comuna and no position.
 */
export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
