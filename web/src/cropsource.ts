// Where each crop coefficient comes from, to be shown under the figure.
import type { Lang } from "./i18n.ts";

/** Kept within the range of the Comisión Nacional de Riego. */
const CNR = ["table_grape", "wine_grape", "citrus", "lemon", "olive", "walnut", "almond", "cherry", "peach", "plum", "apricot", "apple", "pear", "kiwi", "blueberry", "alfalfa", "tomato", "potato"];

const TEXT = {
  es: {
    inia: "Coeficiente del palto: INIA Chile, huertos adultos.",
    cnr: "Coeficiente del cultivo: FAO-56, dentro del rango que acepta la Comisión Nacional de Riego de Chile.",
    fao: "Coeficiente del cultivo: FAO-56; no encontramos uno chileno.",
    canopy: "Depende de cuánta sombra da tu huerto: si es muy denso puede pedir más; si es joven, menos.",
  },
  en: {
    inia: "Avocado coefficient: INIA Chile, adult orchards.",
    cnr: "Crop coefficient: FAO-56, kept within the range Chile's Comisión Nacional de Riego accepts.",
    fao: "Crop coefficient: FAO-56; we found no Chilean one.",
    canopy: "It depends on how much your orchard shades: a dense one may need more, a young one less.",
  },
};

export function cropSource(lang: Lang, crop: string): string {
  const words = TEXT[lang];
  const from = crop === "avocado" ? words.inia : CNR.includes(crop) ? words.cnr : words.fao;
  return `${from} ${words.canopy}`;
}
