// The card as one short message: it travels by SMS or chat where the page would not load.
import { num, t, type Lang } from "./i18n.ts";
import { rangeText, type Irrigation } from "./water.ts";

export function cardText(lang: Lang, night: string, frost: string | null, w: Irrigation | null): string {
  const d = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const lines = [`riegocero ${d(night)}`, frost === null ? t(lang, "smsNoFrost") : t(lang, "smsFrost", { t: frost })];
  if (w) {
    const amount = w.minutes
      ? `${rangeText(w.minutes).replace("–", "-")} min`
      : `${num(lang, w.gross_mm.low)}-${num(lang, w.gross_mm.high)} mm`;
    lines.push(t(lang, "smsWater", { d: d(w.day), v: amount }));
    if (w.missing.length) lines.push(t(lang, "smsAssumed"));
  }
  lines.push(t(lang, "smsNotWarning"));
  return lines.join("\n");
}
