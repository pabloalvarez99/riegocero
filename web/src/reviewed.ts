// Where the card has been looked at: drip, from Copiapó to Curicó. Anywhere else it says so
// before the figure.
import type { Lang } from "./i18n.ts";

const NORTH = -27.0;
const SOUTH = -35.1;

const TEXT = {
  es: "No la hemos revisado para tu zona o tu sistema de riego: solo para goteo entre Copiapó y Curicó.",
  en: "We have not checked it for your area or irrigation system: only for drip between Copiapó and Curicó.",
};

/** The sentence to put before the figure, or null inside what was reviewed. */
export function notReviewed(lang: Lang, latitude: number, system: string | null | undefined): string | null {
  return latitude <= NORTH && latitude >= SOUTH && system === "drip" ? null : TEXT[lang];
}
