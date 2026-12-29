// The words for a dose that does not fit in the root zone at once.
import type { Lang } from "./i18n.ts";
import { duration, type Irrigation } from "./water.ts";

/** One part of the run, when it is divided into the safest number of irrigations. */
function part(lang: Lang, w: Irrigation): string | null {
  if (!w.minutes) return null;
  const n = w.turns.high;
  const run = duration({ low: w.minutes.low / n, mid: w.minutes.mid / n, high: w.minutes.high / n });
  const text = lang === "es" ? run.text.replace(/\./g, ",") : run.text;
  const unit = run.unit === "hours" ? (lang === "es" ? "horas" : "hours") : lang === "es" ? "minutos" : "minutes";
  return `${text} ${unit}`;
}

/** Sentences for the card; empty when the dose can go in at once. */
export function turnsText(lang: Lang, w: Irrigation): string[] {
  const out: string[] = [];
  const { low, high } = w.turns;
  const es = lang === "es";
  if (w.capped) {
    out.push(es
      ? "Pasó mucho sin regar: el suelo no puede haber perdido más agua que esta."
      : "It has been long since you watered: the soil cannot have lost more than this.");
  }
  if (high <= 1) return out;
  const each = part(lang, w);
  const of = each ? (es ? ` de ${each} cada uno` : ` of ${each} each`) : "";
  if (low === high) {
    out.push(es
      ? `No la pongas de una vez: ${high} riegos${of}, separados por unas horas. Lo que la raíz no alcanza a guardar se va hacia abajo.`
      : `Do not apply it at once: ${high} irrigations${of}, a few hours apart. What the roots cannot hold drains away.`);
  } else {
    out.push(es
      ? `No la pongas de una vez. Según tu suelo, bastan ${low} a ${high} riegos; si no sabes cuál es, haz ${high}${of}, separados por unas horas. Lo que la raíz no alcanza a guardar se va hacia abajo.`
      : `Do not apply it at once. Depending on your soil, ${low} to ${high} irrigations; if you do not know it, do ${high}${of}, a few hours apart. What the roots cannot hold drains away.`);
  }
  const k = w.interval_days;
  out.push(es
    ? `Desde ahora riega ${k === 1 ? "todos los días" : `cada ${k} días o antes`}, con menos agua cada vez.`
    : `From now on water ${k === 1 ? "every day" : `every ${k} days or sooner`}, with less each time.`);
  return out;
}

/** The same in the few characters a text message has. */
export function turnsShort(lang: Lang, w: Irrigation): string {
  if (w.turns.high <= 1) return "";
  return lang === "es" ? ` en ${w.turns.high} riegos` : ` in ${w.turns.high} parts`;
}
