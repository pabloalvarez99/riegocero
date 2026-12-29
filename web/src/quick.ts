// A figure without drawing anything: comuna, crop, and the drippers on each plant.
import type { WaterRequest } from "./engine.ts";
import { cropName, t, type Key, type Lang } from "./i18n.ts";
import { ideaKey } from "./preview.ts";
import { chileDay, zoneAt } from "./freshness.ts";
import { enterChoice, findNames } from "./search.ts";
import { comunaName } from "./comunaname.ts";
import { soilWords } from "./soilcheck.ts";

/** Name, region, latitude, longitude and height of the comuna's seat. */
export type Comuna = [string, string, number, number, number];

export interface Quick {
  comuna: Comuna;
  /** What the farmer answered about each plant. */
  drippers: number;
  litres: number;
  plant_m: number;
  row_m: number;
  /** The day of the last watering, as answered. */
  watered?: string;
  /** The farmer typed the rain since then, so it is not taken from the weather. */
  rainTyped?: boolean;
  irrigation: WaterRequest["irrigation"];
}

export const CROPS = [
  "table_grape", "wine_grape", "avocado", "citrus", "lemon", "olive", "walnut", "almond", "cherry", "peach",
  "plum", "apricot", "apple", "pear", "kiwi", "blueberry", "alfalfa", "tomato", "potato",
];
const STAGES = ["initial", "development", "mid", "late"];

export interface Answers {
  crop: string;
  stage: string;
  drippers: number;
  litres: number;
  plant_m: number;
  row_m: number;
  /** Days since the last watering, asked on the form. */
  since?: number;
}

/**
 * The engine takes drippers along a line: several on a plant are the same water as one every
 * `plant_m / drippers` metres. The soil is unknown, which the card says. Rain since the last
 * watering comes from the weather there was.
 */
export function quickPlot(comuna: Comuna, a: Answers): Quick {
  return {
    comuna,
    drippers: a.drippers,
    litres: a.litres,
    plant_m: a.plant_m,
    row_m: a.row_m,
    irrigation: {
      crop: a.crop,
      stage: a.stage,
      system: "drip",
      litres_per_hour: a.litres,
      emitter_spacing_m: a.plant_m / a.drippers,
      line_spacing_m: a.row_m,
      mm_per_hour: null,
      soil: null,
      days_since_irrigation: a.since ?? 1,
      rain_mm: 0,
    },
  };
}

/** Drippers the engine accepts: 0.05 to 30 m apart, giving 0.05 to 500 mm an hour (crates/water). */
export function usable(q: Quick): boolean {
  const { litres_per_hour, emitter_spacing_m, line_spacing_m } = q.irrigation;
  const along = emitter_spacing_m ?? NaN;
  const across = line_spacing_m ?? NaN;
  const rate = (litres_per_hour ?? NaN) / (along * across);
  return along >= 0.05 && along <= 30 && across >= 0.05 && across <= 30 && rate >= 0.05 && rate <= 500;
}

/** What was saved, or null when it cannot be used. */
export function readQuick(text: string | null): Quick | null {
  try {
    const q = JSON.parse(text ?? "null") as Quick | null;
    const numbers = q && [q.drippers, q.litres, q.plant_m, q.row_m, q.comuna[2], q.comuna[3], q.comuna[4]];
    return numbers?.every((v) => Number.isFinite(v)) && typeof q!.irrigation.crop === "string" && usable(q!) ? q : null;
  } catch {
    return null;
  }
}

const TEXT = {
  es: {
    title: "Tu cifra de hoy",
    lead: "Sin dibujar nada. Tus respuestas quedan en este teléfono; a Open-Meteo solo va la ubicación de tu comuna, redondeada.",
    comuna: "Comuna",
    search: "Escribe 3 letras de tu comuna",
    pickOne: "Toca tu comuna en la lista.",
    since: "¿Cuándo regaste por última vez?",
    today: "Hoy",
    yesterday: "Ayer",
    ago: "Hace {d} días",
    longer: "Más de 7 días",
    dunno: "No sé",
    pickAnswer: "Toca una respuesta.",
    watered: "Si ya regaste hoy, espera a mañana: entra y toca «Ayer». Si hoy regaste poco, haz la prueba de la mano: si la tierra está seca donde están las raíces, termina de regar.",
    handFirst: "Primero la prueba de la mano: sin saber cuándo regaste, o después de más de 7 días, no te damos horas.",
    handThen: "Si la tierra tiene agua: no riegues hoy y vuelve a probar mañana. Si toca regar: riega como acostumbras, al día siguiente escarba y mira que haya mojado hasta las raíces (si no, riega otra vez), y vuelve aquí a decir que regaste ayer: te damos las horas.",
    none: "Ninguna comuna se escribe así. Revisa o elígela en la lista.",
    drippers: "Goteros por planta",
    litres: "Litros por hora de cada gotero",
    plant: "Metros entre plantas",
    row: "Metros entre hileras",
    submit: "Calcular cuánto regar",
    next: "Siguiente",
    back: "Atrás",
    choose: "Elige…",
    asking: "Calculando…",
    impossible: "No pudimos calcular: esos goteros, litros y distancias no son posibles juntos. Revísalos.",
    failed: "No pudimos traer el pronóstico o calcular. Revisa la señal y los números, e intenta de nuevo.",
  },
  en: {
    title: "Your figure for today",
    lead: "Nothing to draw. Your answers stay on this phone; Open-Meteo only gets your comuna's position, rounded.",
    comuna: "Comuna",
    search: "Type 3 letters of your comuna",
    pickOne: "Tap your comuna in the list.",
    since: "When did you last water?",
    today: "Today",
    yesterday: "Yesterday",
    ago: "{d} days ago",
    longer: "More than 7 days",
    dunno: "I do not know",
    pickAnswer: "Tap an answer.",
    watered: "If you have watered today, wait until tomorrow: come back and tap «Yesterday». If you watered only a little today, do the hand test: if the soil is dry where the roots are, finish watering.",
    handFirst: "The hand test first: not knowing when you watered, or after more than 7 days, we give no hours.",
    handThen: "If the soil has water: do not water today and test again tomorrow. If it is time: water as you usually do, the next day dig and see that it wet down to the roots (if not, water again), then come back and say you watered yesterday: we give you the hours.",
    none: "No comuna is spelt like that. Check it or pick it from the list.",
    drippers: "Drippers per plant",
    litres: "Litres per hour of each dripper",
    plant: "Metres between plants",
    row: "Metres between rows",
    submit: "Work out how much to water",
    next: "Next",
    back: "Back",
    choose: "Choose…",
    asking: "Working it out…",
    impossible: "We could not compute: those drippers, litres and distances are not possible together. Check them.",
    failed: "We could not get the forecast or compute. Check your signal and the numbers, and try again.",
  },
};

/** What has been answered and not sent: the page is drawn again when a forecast arrives. */
let unsent: { step: number; values: string[]; typed: string } | null = null;
/** The first idea already worked out, kept across redraws: whom it is for and what it says. */
let idea: { key: string; lines: string[] } | null = null;

/** More days than this since the last watering and there are no hours: the hand test first. */
export const HOURS_UP_TO = 7;
export const tooLongAgo = (days: number): boolean => days > HOURS_UP_TO;

/** Why a card has no hours, and how to go on; the card carries the hand test itself. */
export function handReason(lang: Lang): string[] {
  return [TEXT[lang].handFirst, TEXT[lang].handThen];
}

/** What is said instead of hours: the hand test, and how to go on. */
export function handLines(lang: Lang): string[] {
  const said = soilWords(lang, null);
  return [TEXT[lang].handFirst, said.bounce!, said.water, said.has, TEXT[lang].handThen];
}

/** `done` computes and shows the figure; if it fails the form says so and stays. `glance` gives the lines of a first idea from the comuna and crop alone. */

export function quickForm(lang: Lang, comunas: Comuna[], saved: Quick | null, done: (q: Quick) => Promise<void>, glance?: (comuna: Comuna, crop: string) => Promise<string[]>, longAgo?: (days: number | null) => void): HTMLElement {
  const words = TEXT[lang];
  const f = document.createElement("form");
  f.className = "quick";
  const head = document.createElement("h3");
  head.textContent = words.title;
  const lead = document.createElement("p");
  lead.className = "soft";
  lead.textContent = words.lead;
  f.append(head);

  const field = <C extends HTMLInputElement | HTMLSelectElement>(name: string, label: string, control: C): C => {
    control.id = `quick-${name}`;
    control.required = true;
    const l = document.createElement("label");
    l.htmlFor = control.id;
    l.textContent = label;
    const wrap = document.createElement("div");
    wrap.className = "field";
    wrap.append(l, control);
    f.append(wrap);
    return control;
  };
  const option = (value: string, text: string) => new Option(text, value);

  const comuna = field("comuna", words.comuna, document.createElement("select"));
  comuna.append(option("", words.choose));
  let group: HTMLOptGroupElement | null = null;
  comunas.forEach(([name, region], i) => {
    if (group?.label !== region) {
      group = document.createElement("optgroup");
      group.label = region;
      comuna.append(group);
    }
    group.append(option(String(i), comunaName(name)));
  });
  const select = (name: string, label: string, options: [string, string][]) => {
    const s = field(name, label, document.createElement("select"));
    s.append(option("", words.choose), ...options.map(([v, x]) => option(v, x)));
    return s;
  };
  const crop = select("crop", t(lang, "crop"), CROPS.map((id) => [id, cropName(lang, id)]));
  const since = field("since", words.since, document.createElement("select"));
  const WHEN: [string, string][] = [
    ["0", words.today],
    ["1", words.yesterday],
    ...[2, 3, 4, 5, 6, 7].map((d): [string, string] => [String(d), words.ago.replace("{d}", String(d))]),
    ["more", words.longer],
    ["unknown", words.dunno],
  ];
  since.append(option("", words.choose), ...WHEN.map(([v, x]) => option(v, x)));
  const stage = select("stage", t(lang, "stage"), STAGES.map((id) => [id, t(lang, `stage_${id}` as Key)]));
  const number = (name: string, label: string, min: number, max: number, step: string) => {
    const i = field(name, label, document.createElement("input"));
    Object.assign(i, { type: "number", inputMode: "decimal", min: String(min), max: String(max), step });
    return i;
  };
  const drippers = number("drippers", words.drippers, 1, 40, "1");
  const litres = number("litres", words.litres, 0.5, 100, "any");
  const plant = number("plant", words.plant, 0.1, 15, "any");
  const row = number("row", words.row, 0.3, 15, "any");

  if (saved) {
    comuna.value = String(comunas.findIndex((c) => c[0] === saved.comuna[0] && c[1] === saved.comuna[1]));
    crop.value = saved.irrigation.crop;
    stage.value = saved.irrigation.stage;
    drippers.value = String(saved.drippers);
    litres.value = String(saved.litres);
    plant.value = String(saved.plant_m);
    row.value = String(saved.row_m);
  }

  const button = (type: "submit" | "button", text: string) => {
    const b = document.createElement("button");
    b.type = type;
    b.textContent = text;
    return b;
  };
  const submit = button("submit", words.submit);
  const next = button("button", words.next);
  const back = button("button", words.back);
  const count = document.createElement("p");
  count.className = "soft";
  count.setAttribute("aria-live", "polite");
  const status = document.createElement("p");
  status.setAttribute("role", "status");

  // One question per screen.
  const questions = [...f.querySelectorAll<HTMLElement>(".field")];
  const control = (i: number) => questions[i]!.querySelector<HTMLInputElement | HTMLSelectElement>("input, select")!;
  const SINCE = questions.findIndex((q) => q.contains(since));
  // Big buttons for the same answers; the select only holds the one chosen.
  since.hidden = true;
  const when = document.createElement("div");
  when.className = "when";
  const after = document.createElement("div");
  after.className = "hand";
  after.setAttribute("aria-live", "polite");
  questions[SINCE]!.append(when, after);
  /** Without the days there are no hours: today, too long ago or not known. */
  const noHours = () => ["0", "more", "unknown"].includes(since.value);
  const answered = () => {
    when.replaceChildren(
      ...WHEN.map(([v, x]) => {
        const b = button("button", x);
        b.setAttribute("aria-pressed", String(since.value === v));
        b.addEventListener("click", () => {
          since.value = v;
          status.textContent = "";
          keep();
          // Under a card, its hours go as soon as the answer leads to the hand test.
          if (saved && longAgo && (v === "more" || v === "unknown")) return longAgo(v === "more" ? HOURS_UP_TO + 1 : null);
          if (noHours()) {
            answered();
            show();
          } else forward();
        });
        return b;
      }),
    );
    const line = (text: string) => Object.assign(document.createElement("p"), { textContent: text });
    if (since.value === "0") return after.replaceChildren(line(words.watered));
    if (!noHours()) return after.replaceChildren();
    after.replaceChildren(...handLines(lang).map(line));
  };
  let step = unsent?.step ?? 0;
  unsent?.values.forEach((v, i) => v && (control(i).value = v));
  const keep = () => (unsent = { step, values: questions.map((_, i) => control(i).value), typed: typed.value });
  const show = () => {
    questions.forEach((q, i) => (q.hidden = i !== step));
    count.textContent = `${step + 1} / ${questions.length}`;
    back.hidden = step === 0;
    next.hidden = step === questions.length - 1 || (step === SINCE && noHours());
    submit.hidden = step !== questions.length - 1;
  };
  // Shown from the third question on; a failed one says nothing and the questions go on.
  const first = document.createElement("div");
  first.className = "idea";
  first.setAttribute("aria-live", "polite");
  const look = () => {
    const at = comunas[Number(comuna.value)];
    const keyNow = () => ideaKey(lang, comuna.value, crop.value, chileDay(new Date(), zoneAt(at![2], at![3])));
    const key = at && comuna.value !== "" && crop.value ? keyNow() : "";
    first.hidden = !key || step < 2;
    first.replaceChildren();
    if (!key || !glance) return;
    const write = () => first.replaceChildren(...idea!.lines.map((line) => Object.assign(document.createElement("p"), { textContent: line })));
    if (idea?.key === key) return write();
    if (step < 2) return;
    glance(at!, crop.value).then(
      (lines) => {
        idea = { key, lines };
        if (key === keyNow()) write();
      },
      () => {},
    );
  };
  const go = (to: number) => {
    step = to;
    keep();
    show();
    look();
    control(step).focus();
  };
  /** The comuna's own list is not shown, so the form says what is missing itself. */
  const missingComuna = () => {
    if (step !== 0 || comuna.value !== "") return false;
    status.textContent = words.pickOne;
    typed.focus();
    return true;
  };
  const forward = () => {
    if (step === SINCE && (since.value === "" || noHours())) {
      if (since.value === "") status.textContent = words.pickAnswer;
      return;
    }
    if (missingComuna() || !control(step).reportValidity()) return;
    if (step < questions.length - 1) go(step + 1);
  };
  next.addEventListener("click", forward);
  f.addEventListener("input", keep);
  f.addEventListener("change", keep);
  back.addEventListener("click", () => go(step - 1));
  f.noValidate = true;
  f.querySelector(".field")!.before(count);
  // One way to choose the comuna: type three letters, or tap it in the whole list under them.
  // The select only holds the answer.
  const names = comunas.map((c) => c[0]);
  const typed = document.createElement("input");
  Object.assign(typed, { id: "quick-search", type: "search", autocomplete: "off", enterKeyHint: "search" });
  comuna.hidden = true;
  const searchLabel = questions[0]!.querySelector("label")!;
  searchLabel.htmlFor = typed.id;
  searchLabel.textContent = words.search;
  const matches = document.createElement("div");
  matches.className = "matches";
  matches.setAttribute("aria-live", "polite");
  questions[0]!.append(typed, matches);
  const choice = (i: number) => {
    const b = button("button", `${comunaName(comunas[i]![0])} · ${comunas[i]![1]}`);
    b.setAttribute("aria-pressed", String(comuna.value === String(i)));
    b.addEventListener("click", () => pick(i));
    return b;
  };
  const list = () => {
    if (typed.value.trim().length < 3 || comuna.value !== "") {
      matches.replaceChildren(...comunas.map((_, i) => choice(i)));
      return;
    }
    const found = findNames(names, typed.value);
    matches.replaceChildren(...found.map(choice));
    if (!found.length) matches.textContent = words.none;
  };
  const pick = (i: number) => {
    comuna.value = String(i);
    typed.value = comunaName(comunas[i]![0]);
    status.textContent = "";
    list();
    keep();
    forward();
  };
  // Other letters mean the comuna chosen before may not be the one meant.
  typed.addEventListener("input", () => {
    comuna.value = "";
    list();
    keep();
  });
  typed.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const chosen = enterChoice(names, typed.value);
    if (chosen !== null) pick(chosen);
    else matches.querySelector("button")?.focus();
  });
  typed.value = unsent?.typed || (comuna.value === "" ? "" : comunaName(comunas[Number(comuna.value)]![0]));
  list();
  answered();
  // What happens to the answers goes under the buttons, which have to fit on a small screen.
  f.append(next, submit, back, first, status, lead);
  show();
  look();
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    // The Enter key on an early question moves on to the next one.
    const missing = questions.findIndex((_, i) => !control(i).checkValidity());
    if (noHours()) return go(SINCE);
    if (missing >= 0) {
      if (missing === step) void (missingComuna() || control(step).reportValidity());
      else forward();
      return;
    }
    submit.disabled = true;
    status.textContent = words.asking;
    const q = quickPlot(comunas[Number(comuna.value)]!, {
      crop: crop.value,
      stage: stage.value,
      drippers: drippers.valueAsNumber,
      litres: litres.valueAsNumber,
      plant_m: plant.valueAsNumber,
      row_m: row.valueAsNumber,
      since: Number(since.value),
    });
    q.watered = chileDay(new Date(Date.now() - Number(since.value) * 86_400_000), zoneAt(q.comuna[2], q.comuna[3]));
    // Refused before anything is saved over the parcel that worked.
    if (!usable(q)) {
      status.textContent = words.impossible;
      submit.disabled = false;
      return;
    }
    unsent = null;
    done(q).catch(() => {
      keep();
      status.textContent = words.failed;
      submit.disabled = false;
    });
  });
  return f;
}
