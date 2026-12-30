// For whoever has less water than the card asks: when each crop suffers most for lack of it, and
// where a source found it suffers least. Information, not an instruction. From INIA, Serie La Platina 70,
// "Frutales. Riego deficitario controlado" (Ferreyra, Selles and Burgos, 1998); docs/short-water.md.
import type { Lang } from "./i18n.ts";

export const SOURCE = "https://biblioteca.inia.cl/handle/20.500.14001/32540";

interface Words {
  /** When water must not be lacking. */
  keep: [es: string, en: string];
  /** Where a source says a cut costs least; absent when none was found. */
  less?: [es: string, en: string];
}

const PEACH_AFTER: [string, string] = [
  "Lo estudiado en durazno temprano (después de la cosecha) INIA sugiere que podría servir aquí; no se ha probado en este cultivo.",
  "INIA suggests that what was studied on early peaches (after harvest) might apply; it was not tested on this crop.",
];
const SET_AND_GROWTH: [string, string] = ["Floración y cuaja, y el crecimiento rápido del fruto.", "Bloom and fruit set, and the fast growth of the fruit."];
const NUTS: [string, string] = ["El crecimiento del fruto y el llenado de la semilla.", "Fruit growth and kernel filling."];
const POMES: [string, string] = ["La cuaja y las semanas antes de cosechar.", "Fruit set and the weeks before harvest."];

const CROPS: Record<string, Words> = {
  table_grape: {
    keep: ["De la brotación a la cuaja y mientras crece la baya.", "From budbreak to fruit set and while the berry grows."],
    less: [
      "Entre pinta y cosecha: en dos temporadas con Crimson se regó menos sin perder rendimiento ni calibre. Regar la mitad toda la temporada sí bajó el rendimiento (26 % en un ensayo de California).",
      "Between veraison and harvest: in two seasons on Crimson less water lost neither yield nor berry size. Half the water all season did lower yield (26% in a Californian trial).",
    ],
  },
  wine_grape: {
    keep: ["De la brotación a la cuaja y mientras crece la baya.", "From budbreak to fruit set and while the berry grows."],
    less: [
      "Después de pinta: con 70 % de lo que pide se reportó mejor vino. Recortar más baja mucho el rendimiento.",
      "After veraison: 70% of demand was reported to give better wine. Cutting more lowers yield sharply.",
    ],
  },
  citrus: {
    keep: SET_AND_GROWTH,
    less: [
      "En un ensayo en España con naranjo Salustiana, regar 20 % menos todo el año bajó levemente el rendimiento y mejoró la calidad.",
      "In a Spanish trial on Salustiana oranges, 20% less all year lowered yield slightly and improved quality.",
    ],
  },
  lemon: {
    keep: SET_AND_GROWTH,
    less: [
      "Fuera del crecimiento rápido del fruto: en un ensayo de cuatro años en España (limón Fino) no bajó la producción.",
      "Outside the fast growth of the fruit: a four-year Spanish trial (Fino lemon) lost no yield.",
    ],
  },
  olive: {
    keep: ["Antes o durante la floración y el crecimiento final del fruto.", "Before or during bloom and the final growth of the fruit."],
    less: [
      "Cualquier falta de agua quita algo, pero el olivo es de los que mejor aguantan un riego reducido (ensayos en España).",
      "Any shortage costs something, but the olive bears reduced watering better than most (Spanish trials).",
    ],
  },
  apple: {
    keep: POMES,
    less: [
      "En la etapa media, desde unas 7 semanas después de floración hasta que el brote deja de crecer, un ensayo extranjero en Granny Smith pudo regar menos. La fuente no alcanza para decir cuántos minutos menos.",
      "In the middle stage, from about 7 weeks after bloom until shoot growth ends, a trial abroad on Granny Smith could water less. The source is not enough to say how many minutes less.",
    ],
  },
  pear: {
    keep: POMES,
    less: [
      "Mientras el fruto crece lento, antes de su crecimiento rápido (ensayos en Australia y Francia con Bartlett).",
      "While the fruit grows slowly, before its fast growth (Australian and French trials on Bartlett).",
    ],
  },
  peach: {
    keep: ["El crecimiento rápido del fruto.", "The fast growth of the fruit."],
    less: [
      "Cuando el fruto crece lento y, en variedades tempranas, después de cosechar (menos cuando se forman las flores del año siguiente, hacia febrero y marzo).",
      "While the fruit grows slowly and, on early varieties, after harvest (not while next year's flowers form, around February and March).",
    ],
  },
  plum: { keep: ["El crecimiento rápido del fruto.", "The fast growth of the fruit."], less: PEACH_AFTER },
  apricot: { keep: ["El crecimiento rápido del fruto.", "The fast growth of the fruit."], less: PEACH_AFTER },
  cherry: { keep: ["El crecimiento rápido del fruto y justo antes de cosechar.", "The fast growth of the fruit and just before harvest."], less: PEACH_AFTER },
  walnut: {
    keep: NUTS,
    less: [
      "No hay ensayos que fijen un momento seguro. El tamaño de la nuez se decide en las 5 a 6 semanas después de floración: ahí no.",
      "No trial fixes a safe moment. Nut size is set in the 5 to 6 weeks after bloom: not then.",
    ],
  },
  almond: {
    keep: NUTS,
    less: [
      "En un ensayo en España, regar 20 % desde que paran de crecer los brotes hasta cosecha ahorró 40 % del agua y bajó el rendimiento de 1.982 a 1.531 kg/ha.",
      "In a trial in Spain, watering 20% from the end of shoot growth to harvest saved 40% of the water and lowered yield from 1,982 to 1,531 kg/ha.",
    ],
  },
  kiwi: { keep: ["Desde la cuaja hasta antes de la maduración.", "From fruit set until before ripening."] },
};

const NONE = {
  es: "No encontramos una fuente para este cultivo. Pregunta a tu asesor antes de recortar.",
  en: "We found no source for this crop. Ask your adviser before cutting.",
};
const AVOCADO = {
  es: "En palto no conocemos un momento seguro para recortar: en tres ensayos en el Limarí, regar menos bajó la producción en dos y no en uno, con resultados muy variables (INIA, Boletín 240).",
  en: "For avocado we know no safe moment to cut: in three Limarí trials, less water lowered the crop in two and not in one, with very uneven results (INIA, Boletín 240).",
};
const LABEL = {
  es: { keep: "Que no falte: ", less: "Donde menos duele: ", none: "La fuente no señala un momento seguro para recortar.", note: "Es información de ensayos, no una orden; en tu huerto puede ser distinto." },
  en: { keep: "Do not run short: ", less: "Where it hurts least: ", none: "The source names no safe moment to cut.", note: "This is what trials found, not an instruction; your orchard may differ." },
};

/** The lines to show, in order. */
export function shortWater(lang: Lang, crop: string): string[] {
  const i = lang === "es" ? 0 : 1;
  if (crop === "avocado") return [AVOCADO[lang], LABEL[lang].note];
  const words = CROPS[crop];
  if (!words) return [NONE[lang]];
  return [LABEL[lang].keep + words.keep[i], words.less ? LABEL[lang].less + words.less[i] : LABEL[lang].none, LABEL[lang].note];
}
