// How to put today's water on: in how many pulses, and when the system cannot.
// The figures are the engine's; here are only the words.
import type { Lang } from "./i18n.ts";
import { duration, type Irrigation } from "./water.ts";

function amount(lang: Lang, w: Irrigation, parts: number): { figure: string; unit: string } | null {
  if (!w.minutes) return null;
  // One figure to follow, the middle one; how far off it may be is said apart.
  const m = w.minutes.mid / parts;
  const run = duration({ low: m, mid: m, high: m });
  const text = lang === "es" ? run.text.replace(/\./g, ",") : run.text;
  const unit = run.unit === "hours" ? (lang === "es" ? "horas" : "hours") : lang === "es" ? "minutos" : "minutes";
  return { figure: text, unit };
}

/** Instead of a figure, when today's water does not fit in the hours of a day. */
export function tooSmall(lang: Lang, w: Irrigation): string | null {
  if (w.fits || !w.minutes) return null;
  const need = Math.ceil(w.minutes.mid / 60);
  const day = w.day_hours ?? 24;
  const lack = Math.max(1, need - day);
  return lang === "es"
    ? `Con este equipo no alcanza. Reponer lo que la planta gasta hoy toma ${need} horas y el día tiene ${day}: faltan ${lack}. La planta puede quedar con sed. Qué puedes hacer: poner más goteros o más caudal por planta, o preguntar a tu asesor de riego.`
    : `This system cannot keep up. Replacing what the crop uses today takes ${need} hours and the day has ${day}: ${lack} short. The crop may go thirsty. What you can do: add emitters or flow per plant, or ask your irrigation adviser.`;
}

/** The one instruction: how many runs today and how long each. */
export function instruction(lang: Lang, w: Irrigation): { runs: number; figure: string; unit: string } | null {
  if (!w.fits || !w.minutes || w.pulses < 1) return null;
  return { runs: w.pulses, ...amount(lang, w, w.pulses)! };
}

/** Sentences for the card; empty when the water can go in at once. */
export function turnsText(lang: Lang, w: Irrigation): string[] {
  const es = lang === "es";
  const out: string[] = [];
  // Advice on following a figure makes no sense when there is none to follow.
  if (!w.fits) return out;
  if (w.pulses > 1) {
    out.push(es ? "Repartidos en el día: todo de una vez se iría hacia abajo." : "Spread over the day: all at once it would drain away.");
  }
  if (w.partial) {
    out.push(es
      ? "Todavía falta agua: hoy no entra toda. Mañana vuelve a mirar la cifra y riega lo que diga, sin repetir la de hoy. Revisa la tierra donde están las raíces."
      : "Water is still missing: not all of it goes in today. Look at the figure again tomorrow and water what it says, without repeating today's. Check the soil where the roots are.");
  } else if (w.capped) {
    out.push(es
      ? "Pasó mucho sin regar: el suelo no puede haber perdido más agua que esta."
      : "It has been long since you watered: the soil cannot have lost more than this.");
  }
  return out;
}

/** Told to wait for rain: a turn given up does not come back, and the rain may not either. */
export function waitTurn(lang: Lang, w: Irrigation, turns: string | null): string | null {
  if (!w.wait || !w.fits || turns === "no" || w.rain_chance_pct == null) return null;
  const p = Math.round(w.rain_chance_pct);
  return lang === "es"
    ? `Si hoy es tu turno de agua y no sabes cuándo viene el otro, no lo pierdas por una lluvia pronosticada: probabilidad ${p} %, puede no llegar.`
    : `If today is your water turn and you do not know when the next one comes, do not give it up for a forecast rain: ${p}% chance, it may not come.`;
}

/** The same day's water without the forecast rain, for whoever cannot let the turn go. */
export function ifToday(lang: Lang, w: Irrigation): string | null {
  const now = instruction(lang, w);
  if (!now) return null;
  return lang === "es"
    ? `Si riegas hoy: ${now.runs} ${now.runs > 1 ? "riegos" : "riego"} de ${now.figure} ${now.unit}.`
    : `If you water today: ${now.runs} ${now.runs > 1 ? "runs" : "run"} of ${now.figure} ${now.unit}.`;
}

/** What the page says instead of a figure when `days` cards to water went unanswered. */
export function unconfirmed(lang: Lang, days: number): string | null {
  if (days < 1) return null;
  return lang === "es"
    ? "No contestaste si regaste lo que decía la tarjeta, así que no damos una cifra sin saberlo. Si no regaste, revisa la tierra hoy."
    : "You have not answered whether you watered what the card said, so we give no figure without knowing. If you did not water, check the soil today.";
}

/** The same in the few characters a text message has. */
export function turnsShort(lang: Lang, w: Irrigation): string {
  const es = lang === "es";
  if (!w.fits) return es ? ". No caben en un día: equipo insuficiente" : ". Over a day: system too small";
  // With water still missing the message says so and what to do; the pulses give up two
  // characters so that it stays one message.
  const pulses = w.pulses > 1
    ? (w.partial ? `, ${w.pulses} ${es ? "pulsos" : "pulses"}` : es ? ` en ${w.pulses} pulsos` : ` in ${w.pulses} pulses`)
    : "";
  return pulses + (w.partial ? (es ? ". Falta agua: mira mañana" : ". Still short: look tomorrow") : "");
}
