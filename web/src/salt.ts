// The card does not account for salt in the water, and says so. docs/saline-water.md.
import type { Lang } from "./i18n.ts";

const TEXT = {
  es: "La cifra no considera la sal del agua. Si riegas con agua de pozo salobre (frecuente en Copiapó y Huasco), puede hacer falta más para lavar las sales: analiza el agua y consulta.",
  en: "The figure does not account for salt in the water. With brackish well water (common around Copiapó and Huasco) you may need more to wash the salts down: have the water tested and ask.",
};

export function saltNote(lang: Lang): string {
  return TEXT[lang];
}
