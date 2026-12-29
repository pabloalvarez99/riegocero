// The card as one short message: it travels by SMS or chat where the page would not load.
import { num, t, type Lang } from "./i18n.ts";
import { duration, type Irrigation } from "./water.ts";

export function cardText(lang: Lang, night: string, frost: string | null | undefined, w: Irrigation | null): string {
  const d = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  // `undefined`: frost was not computed, so the message says nothing about it either way.
  const lines = [`riegocero ${d(night)}`];
  if (frost !== undefined) lines.push(frost === null ? t(lang, "smsNoFrost") : t(lang, "smsFrost", { t: frost }));
  if (w) {
    let amount: string | null = null;
    if (w.minutes) {
      const run = duration(w.minutes);
      amount = `${run.text.replace("–", "-")} ${run.unit === "hours" ? "h" : "min"}`;
    } else if (w.gross_mm) {
      amount = `${num(lang, w.gross_mm.low)}-${num(lang, w.gross_mm.high)} mm`;
    }
    if (amount) lines.push(t(lang, "smsWater", { d: d(w.day), v: amount }));
    if (w.missing.length) lines.push(t(lang, "smsAssumed"));
  }
  lines.push(t(lang, "smsNotWarning"));
  return lines.join("\n");
}
