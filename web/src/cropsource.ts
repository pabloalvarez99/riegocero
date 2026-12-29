// Where each crop coefficient comes from, to be shown under the figure.
import type { Lang } from "./i18n.ts";

/** Kept within the range of the Comisión Nacional de Riego. */
const CNR = ["table_grape", "wine_grape", "citrus", "lemon", "olive", "walnut", "almond", "cherry", "peach", "plum", "apricot", "apple", "pear", "kiwi", "blueberry", "alfalfa", "tomato", "potato"];

/** No coefficient measured in Chile was found: the card says so. */
const UNMEASURED = ["walnut", "olive", "cherry"];

const TEXT = {
  es: {
    inia: "Cuánta agua pide el palto: según INIA Chile, en huertos adultos.",
    cnr: "Cuánta agua pide el cultivo: tabla de la FAO (manual 56), sin salir de lo que acepta la Comisión Nacional de Riego de Chile.",
    fao: "Cuánta agua pide el cultivo: tabla de la FAO (manual 56); no encontramos una medición chilena.",
    unmeasured: "Sin medición chilena: es un valor internacional de la FAO (manual 56), dentro de lo que acepta la Comisión Nacional de Riego.",
    vine: "En uva para vino, esto pide menos agua que la tabla de la FAO.",
    canopy: "Depende de cuánta sombra da tu huerto: si es muy denso puede pedir más; si es joven, menos.",
  },
  en: {
    inia: "How much water avocado takes: INIA Chile, adult orchards.",
    cnr: "How much water the crop takes: the FAO table (paper 56), kept within what Chile's Comisión Nacional de Riego accepts.",
    fao: "How much water the crop takes: the FAO table (paper 56); we found no Chilean measurement.",
    unmeasured: "No Chilean measurement: an international FAO value (paper 56), within what Chile's Comisión Nacional de Riego accepts.",
    vine: "For wine grapes this asks for less water than the FAO table.",
    canopy: "It depends on how much your orchard shades: a dense one may need more, a young one less.",
  },
};

export function cropSource(lang: Lang, crop: string): string {
  const words = TEXT[lang];
  const from = crop === "avocado" ? words.inia : UNMEASURED.includes(crop) ? words.unmeasured : CNR.includes(crop) ? words.cnr : words.fao;
  return `${from} ${crop === "wine_grape" ? `${words.vine} ` : ""}${words.canopy}`;
}
