// Where each crop coefficient comes from, to be shown under the figure.
import type { Lang } from "./i18n.ts";

/** Kept within the range of the Comisión Nacional de Riego. */
const CNR = ["table_grape", "wine_grape", "citrus", "lemon", "olive", "walnut", "almond", "cherry", "peach", "plum", "apricot", "apple", "pear", "kiwi", "blueberry", "alfalfa", "tomato", "potato"];

/** No coefficient measured in Chile was found: the card says so. */
const UNMEASURED = ["walnut", "olive", "cherry"];

const TEXT = {
  es: {
    inia: "Coeficiente del palto: INIA Chile, huertos adultos.",
    cnr: "Coeficiente del cultivo: FAO-56, dentro del rango que acepta la Comisión Nacional de Riego de Chile.",
    fao: "Coeficiente del cultivo: FAO-56; no encontramos uno chileno.",
    unmeasured: "Sin medición chilena; valor internacional (FAO-56, en el rango que acepta la CNR).",
    vine: "En vid vinífera esto pide menos agua que la tabla de FAO-56.",
    canopy: "Depende de cuánta sombra da tu huerto: si es muy denso puede pedir más; si es joven, menos.",
  },
  en: {
    inia: "Avocado coefficient: INIA Chile, adult orchards.",
    cnr: "Crop coefficient: FAO-56, kept within the range Chile's Comisión Nacional de Riego accepts.",
    fao: "Crop coefficient: FAO-56; we found no Chilean one.",
    unmeasured: "No Chilean measurement; international value (FAO-56, within the CNR range).",
    vine: "For wine grapes this asks for less water than the FAO-56 table.",
    canopy: "It depends on how much your orchard shades: a dense one may need more, a young one less.",
  },
};

export function cropSource(lang: Lang, crop: string): string {
  const words = TEXT[lang];
  const from = crop === "avocado" ? words.inia : UNMEASURED.includes(crop) ? words.unmeasured : CNR.includes(crop) ? words.cnr : words.fao;
  return `${from} ${crop === "wine_grape" ? `${words.vine} ` : ""}${words.canopy}`;
}
