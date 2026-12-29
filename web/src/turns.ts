// How to put today's water on: in how many pulses, and when the system cannot.
// The figures are the engine's; here are only the words.
import type { Lang } from "./i18n.ts";
import { duration, type Irrigation } from "./water.ts";

function span(lang: Lang, w: Irrigation, parts: number): string | null {
  if (!w.minutes) return null;
  const run = duration({ low: w.minutes.low / parts, mid: w.minutes.mid / parts, high: w.minutes.high / parts });
  const text = lang === "es" ? run.text.replace(/\./g, ",") : run.text;
  const unit = run.unit === "hours" ? (lang === "es" ? "horas" : "hours") : lang === "es" ? "minutos" : "minutes";
  return `${text} ${unit}`;
}

/** Instead of a figure, when the pulses do not fit in the hours of a day. */
export function tooSmall(lang: Lang, w: Irrigation): string | null {
  if (w.fits) return null;
  const need = span(lang, w, 1);
  return lang === "es"
    ? `Con este equipo no alcanza: reponer lo que la planta gasta toma ${need} y no caben en un día. La planta va a quedar con sed. Revisa cuántos goteros tiene cada planta o pide apoyo técnico.`
    : `This system cannot keep up: replacing what the crop uses takes ${need}, which does not fit in a day. The crop will go thirsty. Check how many emitters each plant has or ask for technical help.`;
}

/** Sentences for the card; empty when the water can go in at once. */
export function turnsText(lang: Lang, w: Irrigation): string[] {
  const es = lang === "es";
  const out: string[] = [];
  if (w.fits && w.pulses > 1) {
    const each = span(lang, w, w.pulses);
    const of = each ? (es ? ` de ${each} cada uno` : ` of ${each} each`) : "";
    out.push(es
      ? `Ponlo hoy en ${w.pulses} pulsos${of}, repartidos en el día. Todo de una vez se iría hacia abajo.`
      : `Put it on today in ${w.pulses} pulses${of}, spread over the day. All at once it would drain away.`);
  }
  if (w.partial) {
    out.push(es
      ? "Es lo que la planta gasta en un día: repítelo todos los días. El atraso no entra de una vez; revisa que la tierra siga húmeda donde están las raíces."
      : "This is what the crop uses in a day: repeat it every day. The shortfall does not fit at once; check that the soil stays moist where the roots are.");
  } else if (w.capped) {
    out.push(es
      ? "Pasó mucho sin regar: el suelo no puede haber perdido más agua que esta."
      : "It has been long since you watered: the soil cannot have lost more than this.");
  }
  return out;
}

/** The same in the few characters a text message has. */
export function turnsShort(lang: Lang, w: Irrigation): string {
  const es = lang === "es";
  if (!w.fits) return es ? ". No caben en un día: equipo insuficiente" : ". Over a day: system too small";
  const pulses = w.pulses > 1 ? (es ? ` en ${w.pulses} pulsos` : ` in ${w.pulses} pulses`) : "";
  return pulses + (w.partial ? (es ? ". Repetir a diario" : ". Repeat daily") : "");
}
