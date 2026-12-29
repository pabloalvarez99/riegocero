// A first figure after two answers: what a day takes out of each square metre, over every stage
// the crop may be in. It is not yet how long to open the water, and says so: that needs the
// drippers. Nothing is assumed about them or about the soil.
import type { WaterRequest } from "./engine.ts";
import { cropName, num, type Lang } from "./i18n.ts";

/** Whom and which day an idea was worked out for: yesterday's is never said to be today's. */
export function ideaKey(lang: Lang, comuna: string, crop: string, date: string): string {
  return [lang, comuna, crop, date].join(":");
}

export const PREVIEW_STAGES = ["initial", "development", "mid", "late"];

/** The request for one stage: a day after watering, without rain, soil and drippers unknown. */
export function previewRequest(day: WaterRequest["day"], crop: string, stage: string): WaterRequest {
  return {
    // Rain that may come does not lower the range: the sentence says «if it does not rain».
    day: { ...day, rain_chance_pct: 0 },
    irrigation: { crop, stage, system: "drip", litres_per_hour: null, emitter_spacing_m: null, line_spacing_m: null, mm_per_hour: null, soil: null, days_since_irrigation: 1, rain_mm: 0 },
  };
}

/** From the least to the most of any stage, or null when the engine gives no figure for one. */
export function previewRange(depths: ({ low: number; high: number } | null)[]): [number, number] | null {
  const known = depths.filter((d) => d !== null);
  if (!known.length || known.length < depths.length) return null;
  return [Math.min(...known.map((d) => d.low)), Math.max(...known.map((d) => d.high))];
}

/** It goes first and in bold: a number read alone in an orchard gets watered with. */
export const NOT_YET = {
  es: "Todavía no es cuánto regar. No abras el riego con este número.",
  en: "This is not yet how much to water. Do not water by this number.",
};

export function previewText(lang: Lang, crop: string, comuna: string, [low, high]: [number, number]): string {
  const [a, b, what] = [num(lang, low), num(lang, high), cropName(lang, crop).toLowerCase()];
  return lang === "es"
    ? `Solo como referencia: hoy en ${comuna}, según el pronóstico de Open-Meteo y si no llueve, un huerto de ${what} repone entre ${a} y ${b} litros por cada metro cuadrado, según su etapa (menos si es joven o ralo, más si es muy denso). Para saber cuántas horas regar, contesta lo que falta.`
    : `For reference only: today in ${comuna}, by the Open-Meteo forecast and without rain, an orchard of ${what} takes back between ${a} and ${b} litres on each square metre, by its stage (less if young or sparse, more if very dense). For how many hours to water, answer the rest.`;
}
