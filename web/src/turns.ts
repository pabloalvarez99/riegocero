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

/** Instead of a figure, when today's water does not fit in the hours of a day. */
export function tooSmall(lang: Lang, w: Irrigation): string | null {
  if (w.fits || !w.minutes) return null;
  const need = Math.ceil(w.minutes.high / 60);
  const lack = need - 24;
  return lang === "es"
    ? `Con este equipo no alcanza. Reponer lo que la planta gasta hoy puede tomar ${need} horas y el día tiene 24: faltan hasta ${lack}. La planta puede quedar con sed. Qué puedes hacer: poner más goteros o más caudal por planta, o preguntar a tu asesor de riego.`
    : `This system cannot keep up. Replacing what the crop uses today may take ${need} hours and a day has 24: up to ${lack} short. The crop may go thirsty. What you can do: add emitters or flow per plant, or ask your irrigation adviser.`;
}

/** Where to start within the range, with how far the high end is from the middle. */
export function rangeAdvice(lang: Lang, w: Irrigation): string | null {
  const m = w.minutes;
  if (!w.fits || !m || m.mid <= 0) return null;
  const more = Math.round((m.high / m.mid - 1) * 20) * 5;
  const mid = span(lang, { ...w, minutes: { low: m.mid, mid: m.mid, high: m.mid } }, 1);
  const high = span(lang, { ...w, minutes: { low: m.high, mid: m.high, high: m.high } }, 1);
  if (more < 5 || mid === high) return null;
  return lang === "es"
    ? `Parte por el valor del medio: ${mid}. El extremo alto, ${high}, es cerca de un ${more} % más, por si tu equipo reparte peor o la planta gasta más.`
    : `Start with the middle value: ${mid}. The high end, ${high}, is about ${more} % more, in case your system spreads worse or the crop uses more.`;
}

/** Sentences for the card; empty when the water can go in at once. */
export function turnsText(lang: Lang, w: Irrigation): string[] {
  const es = lang === "es";
  const out: string[] = [];
  // Advice on following a figure makes no sense when there is none to follow.
  if (!w.fits) return out;
  if (w.pulses > 1) {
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
