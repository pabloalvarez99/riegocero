// «Do not jump up»: where the card can ask well above the best published Chilean treatment. It
// is said beside the figure and changes no dose. Texts by datos, CONTRATO.md.
import type { Lang } from "./i18n.ts";

/** INIA, Serie Actas 41, p. 29: root asphyxia and irrigation of avocado. */
export const INIA_AVOCADO = "https://biblioteca.inia.cl/server/api/core/bitstreams/be5e5179-897a-4b71-83e5-587c1b0aa17a/content";

const PLANTS = {
  es: "Si hoy riegas menos y tus plantas están bien, no subas de golpe. Mira la tierra a 30 cm antes de regar más.",
  en: "If you water less than this today and your plants look well, do not jump up. Look at the soil 30 cm down before watering more.",
};
const AVOCADO = {
  es: "Si hoy riegas menos y tus paltos están bien, no subas de golpe. Mira la tierra a unos 20 cm, donde está la mayoría de sus raíces, antes de regar más.",
  en: "If you water less than this today and your avocado trees look well, do not jump up. Look at the soil about 20 cm down, where most of their roots are, before watering more.",
};
const QUOTE = {
  es: "INIA: “es necesario evitar que las plantas estén sometidas a falta de agua o de oxígeno”.",
  en: "INIA: the trees must be kept short of neither water nor oxygen (in Spanish).",
};

export interface Ease {
  text: string;
  /** Said under it, with its source. */
  quote?: string;
}

export function easeUp(lang: Lang, crop: string): Ease | null {
  if (crop === "avocado") return { text: AVOCADO[lang], quote: QUOTE[lang] };
  return crop === "citrus" || crop === "table_grape" ? { text: PLANTS[lang] } : null;
}
