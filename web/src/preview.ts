// A first figure after two answers: what a day takes out of each square metre, over every stage
// the crop may be in. It is not yet how long to open the water, and says so: that needs the
// drippers. Nothing is assumed about them or about the soil.
import type { WaterRequest } from "./engine.ts";
import { cropName, num, type Lang } from "./i18n.ts";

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

export function previewText(lang: Lang, crop: string, comuna: string, [low, high]: [number, number]): string {
  const [a, b, what] = [num(lang, low), num(lang, high), cropName(lang, crop).toLowerCase()];
  return lang === "es"
    ? `Primera idea, todavía no es cuánto regar: hoy en ${comuna}, si no llueve, un huerto de ${what} repone entre ${a} y ${b} litros por cada metro cuadrado, según su etapa. Si es joven o ralo, menos; si es muy denso, más. Contesta lo que sigue para saber cuántas horas abrir el riego.`
    : `A first idea, not yet how much to water: today in ${comuna}, without rain, an orchard of ${what} takes back between ${a} and ${b} litres on each square metre, by its stage. Less if young or sparse, more if very dense. Answer what follows for how long to open the water.`;
}
