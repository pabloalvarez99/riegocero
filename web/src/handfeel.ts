// The hand test for soil texture, for whoever answers "I don't know". It is the usual "texture by
// feel" procedure (Thien, 1979, as used by USDA NRCS) cut down to three outcomes.
import type { Lang } from "./i18n.ts";

const TEXT = {
  es: {
    title: "¿No sabes? Haz la prueba de la mano",
    how: "Saca un puñado de tierra de un palmo de hondo, sin piedras. Mójala de a poco hasta que quede como masa, apriétala en el puño y abre la mano. ¿Cuál se parece más?",
    sand: "Se desarma. Raspa como arena.",
    loam: "Queda la bola, pero se quiebra al estirarla.",
    clay: "Se estira en una cinta larga y pega.",
    chosen: "Anotado.",
  },
  en: {
    title: "Not sure? Do the hand test",
    how: "Take a handful of soil from a hand's depth, without stones. Wet it little by little until it is like dough, squeeze it in your fist and open your hand. Which is closest?",
    sand: "It falls apart. Feels gritty, like sand.",
    loam: "The ball holds, but breaks when stretched.",
    clay: "It stretches into a long ribbon and sticks.",
    chosen: "Noted.",
  },
};

// Each outcome stands for the class of FAO-56 table 19 with the least water among its likely
// ones at that end, so that a doubtful test errs towards watering more often.
const OUTCOMES = [
  // Loose crumbs.
  { soil: "sand", paths: "M14 50q10-9 20 0zM34 50q12-16 26 0zM60 50q9-8 18 0zM24 34h3v3h-3zM46 24h4v4h-4zM62 36h3v3h-3zM38 30h2v2h-2z" },
  // A ball with a crack and a short broken piece.
  { soil: "loam", paths: "M36 50a18 18 0 1 1 1 0zM30 18l6 9-4 7 7 8M58 44q8-4 14 1l-3 6q-6-3-11-1z" },
  // A long ribbon hanging from the hand.
  { soil: "clay", paths: "M10 22q12-12 28-6l4 8q-14-2-24 8zM38 16q28-4 36 14t2 26l-9 1q4-18-4-26t-23-7z" },
] as const;

export type HandSoil = (typeof OUTCOMES)[number]["soil"];

/** The test as three buttons with a drawing each. `choose` gets the soil class. */
export function handTest(lang: Lang, choose: (soil: HandSoil) => void): HTMLElement {
  const words = TEXT[lang];
  const box = document.createElement("fieldset");
  box.className = "hand";
  const legend = document.createElement("legend");
  legend.textContent = words.title;
  const how = document.createElement("p");
  how.textContent = words.how;
  const row = document.createElement("div");
  row.className = "hand-row";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  for (const { soil, paths } of OUTCOMES) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 84 60");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", paths);
    svg.append(path);
    const text = document.createElement("span");
    text.textContent = words[soil];
    b.append(svg, text);
    b.addEventListener("click", () => {
      for (const other of row.children) other.setAttribute("aria-pressed", String(other === b));
      status.textContent = words.chosen;
      choose(soil);
    });
    row.append(b);
  }
  box.append(legend, how, row, status);
  return box;
}
