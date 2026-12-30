// Squeeze a handful of soil before trusting any figure. It is on every card, never folded away:
// it is what saves the plant when our figure is wrong.
//
// Source: USDA NRCS, "Estimating Soil Moisture by Feel and Appearance", figures 1 to 4 and the note
// on weak balls. In all four texture groups a ball still forms at 25-50 % of the available water,
// when it is already time to irrigate, so a ball alone never says "it has water". "It has water" is
// read from the 75-100 % row, and for sand, where even a wet ball is weak, from the 100 % row.
import type { Lang } from "./i18n.ts";

export const SOURCE = "https://nutrientmanagement.tamu.edu/wp-content/uploads/sites/25/legacy-files/content/tools/estimatingsoilmoisture.pdf";

/** The table's four texture groups, and a farmer who does not know. */
export type Group = "coarse" | "sandyLoam" | "medium" | "fine" | "unknown";

export function group(soil: string | null | undefined): Group {
  switch (soil) {
    case "sand":
    case "loamy_sand":
      return "coarse";
    case "sandy_loam":
      return "sandyLoam";
    case "loam":
    case "silt_loam":
      return "medium";
    case "clay_loam":
    case "clay":
      return "fine";
    default:
      return "unknown";
  }
}

const TEXT = {
  es: {
    title: "Revisa la humedad de la tierra",
    how: "También si la tarjeta dice que no riegues: escarba donde están las raíces, toma un puñado y apriétalo fuerte varias veces en una mano.",
    bounce: "Haz saltar la bola en la palma: si se rompe en 1 a 3 saltos, es débil.",
    bounceUnknown: "Al abrir la mano, mira si la bola dejó su contorno mojado. Después hazla saltar: si se rompe en 1 a 3 saltos, es débil.",
    water: "Se desarma o la bola queda débil: toca regar, diga lo que diga la cifra.",
    waterUnknown: "No se forma bola, o es débil y no dejó su contorno mojado en la palma: toca regar, diga lo que diga la cifra.",
    waterSand: "Se desarma, o la bola no deja su contorno mojado en la palma: toca regar, diga lo que diga la cifra.",
    has: {
      coarse: "Tiene agua solo si al abrir la mano queda en la palma el contorno mojado de la bola. En arena la bola es débil aun mojada.",
      sandyLoam: "Tiene agua solo si la bola queda firme y deja en la mano su contorno mojado.",
      medium: "Tiene agua solo si la bola queda firme, deja en los dedos tierra mojada pegada (más que una mancha leve) y sale una cinta al apretarla entre pulgar e índice.",
      fine: "Tiene agua solo si la bola queda firme, deja los dedos bien untados de barro y saca una cinta con facilidad.",
      unknown: "Tiene agua solo si la bola queda firme y deja la mano mojada. En suelo arenoso la bola nunca queda firme: ahí tiene agua solo si deja su contorno mojado en la palma.",
    },
    doubt: "Si no es así, o si dudas, toca regar.",
    source: "Fuente: USDA NRCS, humedad del suelo al tacto (en inglés)",
  },
  en: {
    title: "Check how moist the soil is",
    how: "Even when the card says not to water: dig down to the roots, take a handful and squeeze it hard several times in one hand.",
    bounce: "Bounce the ball on your palm: if it breaks in 1 to 3 bounces, it is weak.",
    bounceUnknown: "When you open your hand, look for a wet outline of the ball. Then bounce it: if it breaks in 1 to 3 bounces, it is weak.",
    water: "It falls apart or the ball is weak: time to water, whatever the figure says.",
    waterUnknown: "No ball forms, or it is weak and left no wet outline on your palm: time to water, whatever the figure says.",
    waterSand: "It falls apart, or the ball leaves no wet outline on your palm: time to water, whatever the figure says.",
    has: {
      coarse: "It has water only if a wet outline of the ball stays on your palm when you open your hand. In sand the ball is weak even when wet.",
      sandyLoam: "It has water only if the ball is firm and leaves its wet outline on your hand.",
      medium: "It has water only if the ball is firm, wet soil sticks to your fingers (more than a faint stain) and it makes a ribbon when pressed between thumb and forefinger.",
      fine: "It has water only if the ball is firm, leaves your fingers well coated in mud and ribbons easily.",
      unknown: "It has water only if the ball is firm and leaves your hand wet. In sandy soil the ball is never firm: there it has water only if its wet outline stays on your palm.",
    },
    doubt: "Otherwise, or if in doubt, it is time to water.",
    source: "Source: USDA NRCS, soil moisture by feel and appearance",
  },
};

export function soilWords(lang: Lang, soil: string | null | undefined): { water: string; has: string; bounce: string | null } {
  const words = TEXT[lang];
  const g = group(soil);
  // Sand is judged on the palm: bouncing its ball would tell nothing.
  return g === "coarse"
    ? { water: words.waterSand, has: words.has[g], bounce: null }
    : { water: g === "unknown" ? words.waterUnknown : words.water, has: words.has[g], bounce: g === "unknown" ? words.bounceUnknown : words.bounce };
}

// An open palm.
const PALM = "M8 46q6 12 30 11h16q10-1 22-13q-4-4-10 0l-10 6H38q-4-2-2-4h14q4-2 0-5H32q-10 0-16 6z";
/** Loose crumbs: sand that falls apart. */
const CRUMBS = "M26 40q7-7 14 0zM42 40q8-11 18 0zM34 26h3v3h-3zM48 22h4v4h-4zM56 31h3v3h-3z";
/** A ball broken in two with pieces coming off: a weak ball. */
const WEAK = "M41 42a12 12 0 0 1-5-23l5 8-4 6 4 9zM47 42l-3-9 5-6-4-9a12 12 0 0 1 2 24zM28 40h4v4h-4zM56 38h3v3h-3z";
/** A whole ball, and the drops it leaves on the palm. */
const FIRM = "M43 41a13 12 0 1 1 1 0zM24 34q4 6 0 8q-4-2 0-8zM63 32q4 6 0 8q-4-2 0-8zM70 24q3 5 0 6q-3-1 0-6z";

export function soilCheck(lang: Lang, soil: string | null | undefined): HTMLElement {
  const words = TEXT[lang];
  const said = soilWords(lang, soil);
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const box = make("section", "", "soil-check");
  box.append(make("h3", words.title), make("p", words.how));
  if (said.bounce) box.append(make("p", said.bounce));
  for (const [paths, text] of [[group(soil) === "coarse" ? CRUMBS : WEAK, said.water], [FIRM, said.has]] as const) {
    const figure = make("figure");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 84 60");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `${PALM}${paths}`);
    svg.append(path);
    figure.append(svg, make("figcaption", text));
    box.append(figure);
  }
  const source = make("p", "", "soft");
  const link = make("a", words.source);
  link.href = SOURCE;
  source.append(link);
  box.append(make("p", words.doubt), source);
  return box;
}
