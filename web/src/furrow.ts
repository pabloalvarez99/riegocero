// Furrows lose much water, and how much changes a lot from field to field. The figure takes 45 of
// every 100 litres to reach the roots (CNR, DATA.md), so the card says it is a typical value and
// how to see in the ground whether it was short or too much.
import type { Lang } from "./i18n.ts";

const TEXT = {
  es: {
    card: "En surco, esta cifra supone que de cada 100 litros, 45 llegan a las raíces. Es un valor típico y cambia mucho de un campo a otro. Si venías poniendo menos, no subas de golpe: agrega de a poco y mira cada vez hasta dónde moja. El día después de regar, mira la tierra a la hondura de las raíces, al principio y al final del surco, con la prueba de la mano: si sigue seca, faltó agua; si el agua escurrió por el final o quedó apozada, sobró.",
    shared: "Surco: valor tipico. Mira la tierra al dia siguiente.",
  },
  en: {
    card: "For furrows, this figure takes 45 of every 100 litres to reach the roots. It is a typical value and changes a lot from field to field. If you have been putting on less, do not jump: add a little at a time and see each time how deep it wets. The day after watering, check the soil at root depth, at the head and at the tail of the furrow, with the hand test: still dry means too little water; water running off the end or left standing means too much.",
    shared: "Furrows: typical value. Check the soil the next day.",
  },
};

export function furrowNote(lang: Lang, system: string | null | undefined): { card: string; shared: string } | null {
  return system === "furrow" ? TEXT[lang] : null;
}
