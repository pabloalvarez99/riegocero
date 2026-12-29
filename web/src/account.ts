// The sum behind the figure, for whoever wants to check it. Central values.
import { num, type Lang } from "./i18n.ts";
import type { Irrigation } from "./water.ts";

const TEXT = {
  es: {
    open: "Ver la cuenta",
    et0: "Evaporación de hoy (referencia)",
    kc: "Tu cultivo gasta {k} veces eso",
    short: "Le falta al suelo desde el último riego",
    net: "Hoy se repone",
    efficiency: "De lo que sale del equipo llega a la raíz el {e} %; hay que poner",
    rate: "Tu equipo entrega {r} mm por hora: en total",
    day: "mm al día",
    hours: "horas",
    note: "Son los valores del medio, redondeados. La tarjeta muestra el rango. Método FAO-56.",
  },
  en: {
    open: "Show the sum",
    et0: "Today's evaporation (reference)",
    kc: "Your crop uses {k} times that",
    short: "The soil is short since the last irrigation",
    net: "Put back today",
    efficiency: "{e} % of what leaves the system reaches the roots, so apply",
    rate: "Your system gives {r} mm per hour: in all",
    day: "mm a day",
    hours: "hours",
    note: "Central values, rounded. The card shows the range. FAO-56 method.",
  },
};

function rate(w: Irrigation): number | null {
  const s = w.setup;
  if (s.mm_per_hour !== null) return s.mm_per_hour;
  if (s.litres_per_hour === null || s.emitter_spacing_m === null || s.line_spacing_m === null) return null;
  return s.litres_per_hour / (s.emitter_spacing_m * s.line_spacing_m);
}

/** The lines of the account, label and value, as far as the data goes. */
export function accountLines(lang: Lang, w: Irrigation): [string, string][] {
  const t = TEXT[lang];
  const mm = (v: number) => `${num(lang, v)} mm`;
  const lines: [string, string][] = [
    [t.et0, `${num(lang, w.et0_mm)} ${t.day}`],
    [t.kc.replace("{k}", num(lang, w.kc, 2)), `${num(lang, w.etc_mm)} ${t.day}`],
    [t.short, mm(w.short_mm)],
    [t.net, mm(w.net_mm)],
  ];
  if (w.efficiency === null || !w.gross_mm) return lines;
  lines.push([t.efficiency.replace("{e}", num(lang, w.efficiency * 100, 0)), mm(w.gross_mm.mid)]);
  const r = rate(w);
  if (r !== null && w.minutes) lines.push([t.rate.replace("{r}", num(lang, r)), `${num(lang, w.minutes.mid / 60)} ${t.hours}`]);
  return lines;
}

export function account(lang: Lang, w: Irrigation): HTMLElement {
  const box = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = TEXT[lang].open;
  const list = document.createElement("dl");
  list.className = "account";
  for (const [label, value] of accountLines(lang, w)) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = value;
    list.append(dt, dd);
  }
  const note = document.createElement("p");
  note.className = "soft";
  note.textContent = TEXT[lang].note;
  box.append(summary, list, note);
  return box;
}
