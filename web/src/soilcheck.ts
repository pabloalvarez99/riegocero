// Squeeze a handful of soil before trusting any figure. It is on every card, never folded away:
// it is what saves the plant when our figure is wrong. The reading is the feel and appearance
// method of USDA NRCS, cut to two outcomes.
import type { Lang } from "./i18n.ts";

const TEXT = {
  es: {
    title: "Revisa la humedad de la tierra",
    how: "También si la tarjeta dice que no riegues: escarba donde están las raíces, toma un puñado y apriétalo fuerte.",
    dry: "Se desmorona y no queda bola: está seca. La planta puede necesitar agua aunque la cifra diga otra cosa.",
    moist: "Queda la bola y deja humedad en la mano: tiene agua.",
    sand: "En suelo arenoso la bola es débil aun con humedad. Si dudas, pregunta a tu asesor de riego.",
  },
  en: {
    title: "Check how moist the soil is",
    how: "Even when the card says not to water: dig down to the roots, take a handful and squeeze it hard.",
    dry: "It crumbles and makes no ball: it is dry. The plant may need water whatever the figure says.",
    moist: "A ball holds and leaves moisture on your hand: it has water.",
    sand: "In sandy soil the ball is weak even when moist. If in doubt, ask your irrigation adviser.",
  },
};

// An open palm, with loose crumbs or a ball on it.
const PALM = "M8 46q6 12 30 11h16q10-1 22-13q-4-4-10 0l-10 6H38q-4-2-2-4h14q4-2 0-5H32q-10 0-16 6z";
const DRAWINGS = [
  ["dry", `${PALM}M26 40q7-7 14 0zM42 40q8-11 18 0zM34 26h3v3h-3zM48 22h4v4h-4zM56 31h3v3h-3z`],
  ["moist", `${PALM}M43 41a13 12 0 1 1 1 0z`],
] as const;

export function soilCheck(lang: Lang): HTMLElement {
  const words = TEXT[lang];
  const box = document.createElement("section");
  box.className = "soil-check";
  const title = document.createElement("h3");
  title.textContent = words.title;
  const how = document.createElement("p");
  how.textContent = words.how;
  box.append(title, how);
  for (const [state, paths] of DRAWINGS) {
    const figure = document.createElement("figure");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 84 60");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", paths);
    svg.append(path);
    const caption = document.createElement("figcaption");
    caption.textContent = words[state];
    figure.append(svg, caption);
    box.append(figure);
  }
  const sand = document.createElement("p");
  sand.className = "soft";
  sand.textContent = words.sand;
  box.append(sand);
  return box;
}
