import "./style.css";
import { dayBefore, missingPast, missingRain, readLedger, rebase, noFigure, startOwed, status, corrected, foundWet, unwatered } from "./history.ts";
import { answer, answerAnyway, mayWait, owed, recentUse, record, type Ledger, type PastDay } from "./ledger.ts";
import { mayBeSame, type Place } from "./lost.ts";
import { thirstyDays } from "./thirst.ts";
import { easeUp, INIA_AVOCADO } from "./ease.ts";
import { furrowNote } from "./furrow.ts";
import { soilCheck, soilWords } from "./soilcheck.ts";
import { cropSource } from "./cropsource.ts";
import { comunaName } from "./comunaname.ts";
import { NOT_YET, PREVIEW_STAGES, previewRange, previewRequest, previewText } from "./preview.ts";
import { saltNote } from "./salt.ts";
import { shortWater, SOURCE as SHORT_SOURCE } from "./shortwater.ts";
import { notReviewed } from "./reviewed.ts";
import { SOURCE as SOIL_SOURCE } from "./soilmap.ts";
import { drawPlan, drawSide, sample } from "./draw.ts";
import { compass, cropName, num, t, type Key, type Lang } from "./i18n.ts";
import { clock, frostFrom, nearestObs, type NightResult, type Scene } from "./scene.ts";
import { cardText, shareText, whatsappLink, type Kind } from "./sms.ts";
import { bestTransect } from "./transect.ts";
import { account } from "./account.ts";
import { startTimes } from "./start.ts";
import { chileDay, minutesInDay, wallMinute, watchDay, zoneAt } from "./freshness.ts";
import { ifToday, instruction, tooSmall, turnsText, unconfirmed, waitTurn } from "./turns.ts";
import { type Irrigation } from "./water.ts";
import { newDraft, wizard, type Draft } from "./wizard.ts";
import { arrived, failed, noForecastSince, readOutage } from "./outage.ts";
import { keepFresh } from "./update.ts";
import { forecastUrl, readForecast, pastWeather, todayDay, type Forecast } from "./today.ts";
import { footprint, latitude, longitude, readPlot, type Plot } from "./plot.ts";
import { coldInput, coldShape, type Cold, type Hourly } from "./cold.ts";
import { coldView } from "./coldview.ts";
import type { Job } from "./worker.ts";
import { irrigation, type WaterRequest } from "./engine.ts";
import { quickForm, readQuick, type Comuna, type Quick } from "./quick.ts";
import { parseDem, parseScene } from "./load.ts";

/** What the record on the phone adds to a card. */
interface Kept {
  /** Days since the last irrigation, as the farmer answered. */
  days: number;
  /** The figure includes what was short on days before. */
  history: boolean;
  noPast: boolean;
  noRain: boolean;
  /** Rain was entered as one total for several days: when it fell is unknown. */
  rainWhen: boolean;
  owedKept: boolean;
}

interface Data {
  scene: Scene;
  dem: Int16Array;
  /** Null until the frost engine can compute it. */
  result: NightResult | null;
  water: Irrigation | null;
  /** The scene asks for an irrigation figure and the engine could not give one. */
  waterFailed?: boolean;
  invented: boolean;
  /** The scene's own parcel and request, kept so the farmer's parcel can be swapped in and out. */
  example?: { parcel: Scene["parcel"]; day: WaterRequest["day"]; irrigation: WaterRequest["irrigation"] };
  /** The replayed night's cold air, computed once. */
  cold?: { night: Promise<Cold>; startMin: number };
  /** The farmer's parcel is on screen. */
  own?: boolean;
  plot?: Plot;
  /** The figure asked without drawing; never together with `plot`. */
  quick?: Quick;
  comunas?: Comuna[];
  /** Irrigation for today, from a forecast asked at `asked`. Replaces the card of the replayed night. */
  today?: { water: Irrigation; now?: Irrigation | undefined; asked: Date; record?: Kept };
  /** A figure was on screen and its day ended. */
  expired?: boolean;
  /** The request for today's forecast is on its way. */
  asking?: boolean;
}

/** Frost probability from which the page names an hour. */
const ALERT = 0.3;

/** Chile's weather office: the official word on frost. */
const OFFICIAL_URL = "https://www.meteochile.gob.cl/";
const REPO_URL = "https://github.com/pabloalvarez99/riegocero";
/** A way to report an error without a GitHub account. None has been chosen; empty shows nothing. */
const CONTACT_URL: string = "";
/** The weather service's own frost forecast, five days ahead. */
const FROST_URL = "https://climatologia.meteochile.gob.cl/application/diarioe/vistaMonitordeHeladas";

const app = document.querySelector<HTMLElement>("#app")!;
const langButton = document.querySelector<HTMLButtonElement>("#lang")!;

function saved(): Lang {
  try {
    const l = localStorage.getItem("lang");
    if (l === "es" || l === "en") return l;
  } catch {
    // Storage can be blocked; the browser language still works.
  }
  return navigator.language.startsWith("es") ? "es" : "en";
}

let lang = saved();
let data: Data | null = null;
/** The page's data did not arrive: that is what it says, in whichever language. */
let notLoaded = false;

async function load(): Promise<Data | null> {
  // Invented data exists only in the development server, never in a build.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("demo")) {
    const f = await import("./dev/fixture.ts");
    return { ...f.fixture(), water: f.irrigationFixture(), invented: true };
  }
  if (!__SCENE__) return null;
  const response = await fetch(`./data/${__SCENE__}/scene.json`);
  if (!response.ok) throw new Error(`scene.json: ${response.status}`);
  const raw = (await response.json()) as WaterRequest;
  const scene = parseScene(raw);
  const terrain = await fetch(`./data/${__SCENE__}/dem.bin`);
  if (!terrain.ok) throw new Error(`dem.bin: ${terrain.status}`);
  const dem = parseDem(await terrain.arrayBuffer(), scene.grid.nx, scene.grid.ny);
  const loaded: Data = { scene, dem, result: null, water: null, invented: false };
  if (raw.day && raw.irrigation) loaded.example = { parcel: scene.parcel, day: raw.day, irrigation: raw.irrigation };
  const night = raw as unknown as { forecast?: { model_elev_m?: number; hourly?: Hourly[] } };
  const { hourly, model_elev_m: elevation } = night.forecast ?? {};
  if (hourly && hourly.length > 1 && elevation !== undefined) {
    const shape = coldShape(scene.grid.nx, scene.grid.ny, hourly.length);
    const job: Job = { kind: "cold", input: coldInput(scene.grid, elevation, hourly, dem), shape };
    const first = hourly[0]!.t;
    loaded.cold = { night: inWorker<Cold>(job), startMin: Number(first.slice(11, 13)) * 60 + Number(first.slice(14, 16)) };
    // The view reports a failure; this keeps it from also being an unhandled one.
    loaded.cold.night.catch(() => {});
  }
  // Without the list the page still works, only without the short way in.
  await fetch("./data/comunas.json")
    .then(async (r) => (r.ok ? (loaded.comunas = (await r.json()) as Comuna[]) : undefined))
    .catch(() => {});
  const saved = readPlot(read(`plot:${scene.id}`), scene.grid);
  const quick = readQuick(read("quick"));
  if (saved) await usePlot(loaded, saved).catch(() => {});
  else if (quick) await useQuick(loaded, quick).catch(() => {});
  else await useExample(loaded).catch(() => {});
  return loaded;
}

/** Storage can be blocked; then what is saved lasts for this visit. */
const visit = new Map<string, string>();

function blocked(): boolean {
  try {
    localStorage.getItem("lang");
    return false;
  } catch {
    return true;
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return visit.get(key) ?? null;
  }
}

function write(key: string, value: string | null): void {
  if (value === null) visit.delete(key);
  else visit.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Same as above.
  }
}

/**
 * The orchards this tab was told are another one, each beside the deleted count it was said of.
 * Kept per tab: another tab may still show the orchard whose count was deleted.
 */
function toldOther(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem("other-orchard") ?? "[]") as string[];
  } catch {
    return JSON.parse(visit.get("other-orchard") ?? "[]") as string[];
  }
}

function tellOther(said: string): void {
  const all = JSON.stringify([...toldOther(), said]);
  visit.set("other-orchard", all);
  try {
    sessionStorage.setItem("other-orchard", all);
  } catch {
    // Same as above.
  }
}

/** Puts the farmer's parcel on the map. It gets no figure until today's forecast is in. */
/**
 * Counts the figures asked. Only the newest may be shown or written: an earlier answer, or one for
 * another parcel, can arrive later.
 */
let asked = 0;

async function usePlot(d: Data, plot: Plot): Promise<void> {
  asked++;
  const at = footprint(plot.corners, d.dem, d.scene.grid);
  d.scene = { ...d.scene, parcel: { ...d.scene.parcel, col: at.col, row: at.row } };
  d.own = true;
  d.plot = plot;
  delete d.quick;
  delete d.today;
  await useKept(d);
}

async function useQuick(d: Data, quick: Quick): Promise<void> {
  asked++;
  d.own = false;
  delete d.plot;
  delete d.today;
  d.quick = quick;
  if (d.example) d.scene = { ...d.scene, parcel: d.example.parcel };
  await useKept(d);
}

async function useExample(d: Data): Promise<void> {
  asked++;
  d.own = false;
  delete d.plot;
  delete d.quick;
  delete d.today;
  if (!d.example) return;
  d.scene = { ...d.scene, parcel: d.example.parcel };
  await useKept(d);
}

/** A forecast asked earlier today still stands, also without signal. */
async function useKept(d: Data): Promise<void> {
  const kept = readForecast(read(forecastKey(d)), new Date(), zoneOf(d));
  if (kept) await applyForecast(d, kept);
}

function forecastKey(d: Data): string {
  if (d.quick) return `forecast:quick:${d.quick.comuna[0]}:${d.quick.comuna[1]}`;
  return d.own ? `forecast:${d.scene.id}` : `forecast:${d.scene.id}:example`;
}

/**
 * Who a figure is asked for: the parcel (its comuna, its corners or the example), the crop and
 * what was said about it, and the date there. An answer asked for someone else is thrown away.
 */
function who(d: Data): string {
  const parcel = d.quick ? d.quick.comuna.slice(0, 2) : (d.plot?.corners ?? "example");
  return JSON.stringify([parcel, (d.quick ?? d.plot ?? d.example)?.irrigation, todayOf(d)]);
}

/** Takes the figure off the screen while another is on its way. */
function blankFigure(): void {
  const box = app.querySelector(".today .card");
  if (box?.querySelector(".minutes")) box.replaceChildren(el("p", t(lang, "needForecast"), "verdict"));
}

/** The clock of the parcel on screen. */
function zoneOf(d: Data): string {
  if (!d.quick && !d.plot) return zoneAt(d.example?.day.latitude_deg ?? -33, -71);
  const g = ground(d);
  return zoneAt(g.lat, g.lon);
}

function todayOf(d: Data): string {
  return chileDay(new Date(), zoneOf(d));
}

/** The terrain under the parcel on screen. */
function ground(d: Data): { lat: number; lon: number; elevation_m: number } {
  const { grid, parcel } = d.scene;
  if (d.quick) return { lat: d.quick.comuna[2], lon: d.quick.comuna[3], elevation_m: d.quick.comuna[4] };
  if (!d.plot) return { lat: d.example!.day.latitude_deg!, lon: longitude(grid, parcel.col + 0.5), elevation_m: d.example!.day.elevation_m! };
  const at = footprint(d.plot.corners, d.dem, grid);
  return { lat: latitude(grid, at.row + 0.5), lon: longitude(grid, at.col + 0.5), elevation_m: at.elevation_m };
}

function withoutRain<R extends { day: object }>(req: R): R {
  return { ...req, day: { ...req.day, rain_chance_pct: 0 } };
}

async function applyForecast(d: Data, f: Forecast): Promise<void> {
  const ticket = ++asked;
  const wanted = who(d);
  const stale = () => ticket !== asked || who(d) !== wanted || f.date !== todayOf(d);
  const g = ground(d);
  const here = { latitude_deg: g.lat, elevation_m: g.elevation_m };
  const day = { ...f.day, ...here };
  const mine = d.plot ?? d.quick;
  if (!mine) {
    const req = { day, irrigation: d.example!.irrigation };
    const water = withinDay(await computeWater(f.date, req), zoneOf(d));
    const now = water.wait ? withinDay(await computeWater(f.date, withoutRain(req)), zoneOf(d)) : undefined;
    if (!stale()) d.today = { water, now, asked: new Date(f.asked) };
    return;
  }
  if (noFigure(ledgerOf(d), f.date)) return;
  if (owedLost(d)) return;
  const answered = mine.irrigation;
  // With a record the engine is told what is owed, not how many days went by.
  const base = { ...answered, days_since_irrigation: 1, rain_mm: 0 };
  const gone = (f.past ?? []).map((p) => ({ date: p.date, rain_mm: p.rain_mm, req: { day: { ...p.day, ...here }, irrigation: base } }));
  const uses = await inWorker<number[]>({ kind: "uses", reqs: gone.map((p) => p.req) });
  const past: PastDay[] = gone.map((p, i) => ({ date: p.date, etc_mm: uses[i]!, rain_mm: p.rain_mm }));
  let ledger = ledgerOf(d);
  if (!ledger || ledger.corrected) {
    const first = await computeWater(f.date, { day, irrigation: base });
    const claimed = startOwed(answered.days_since_irrigation, answered.rain_mm, first.etc_mm);
    ledger = ledger ? corrected(unwatered(ledger, f.date, answered.days_since_irrigation), past, f.date, claimed, answered.rain_mm) : { owed0_mm: claimed, log: [] };
  }
  const noPast = missingPast(ledger, past, f.date);
  ledger = rebase(ledger, past, f.date);
  const irrigation = { ...base, owed_mm: owed(ledger, past, f.date), recent_etc_mm: recentUse(past, f.date) };
  // No waiting for rain on top of a watering nobody confirmed.
  const rain_chance_pct = mayWait(ledger, f.date) ? (day.rain_chance_pct ?? null) : 0;
  const req = { day: { ...day, rain_chance_pct }, irrigation };
  const water = withinDay(await computeWater(f.date, req), zoneOf(d));
  // What today asks if the rain is not counted on: for whoever's turn it is.
  const now = water.wait ? withinDay(await computeWater(f.date, withoutRain(req)), zoneOf(d)) : undefined;
  if (stale()) return;
  const history = ledger.log.some((e) => e.date < f.date);
  const noRain = missingRain(ledger, past, f.date);
  const rainWhen = !history && answered.days_since_irrigation > 2 && answered.rain_mm > 5;
  write(ledgerKey(d), JSON.stringify(record(ledger, f.date, water.wait || !water.fits ? 0 : water.net_mm, now && (now.fits ? now.net_mm : 0), water.etc_mm)));
  d.today = { water, now, asked: new Date(f.asked), record: { days: answered.days_since_irrigation, history, noPast, noRain, rainWhen, owedKept: ledger.kept === f.date } };
}

function ledgerKey(d: Data): string {
  return d.quick ? "ledger:quick" : `ledger:${d.scene.id}`;
}

function ledgerOf(d: Data): Ledger | null {
  return readLedger(read(ledgerKey(d)));
}

/** Where the orchard on screen is, or null for the example. */
function place(d: Data): Place | null {
  if (!d.plot && !d.quick) return null;
  const { lat, lon } = ground(d);
  if (d.quick) return { comuna: d.quick.comuna.slice(0, 2).join(":"), lat, lon };
  return { comuna: null, lat, lon };
}

/** A count was deleted today over a bad date, and nothing says it was another orchard's. */
function owedLost(d: Data): boolean {
  try {
    const lost = read("owed-lost") ?? "[]";
    const [date, where] = JSON.parse(lost) as [string?, (Place | null)?];
    if (date !== todayOf(d)) return false;
    // The person said this one is another orchard: that holds until anyone draws or fills in one again.
    return !toldOther().includes(JSON.stringify([lost, place(d)])) && mayBeSame(where, place(d));
  } catch {
    return false;
  }
}

/** Only the person knows whether two plots are one orchard: the hours come back when they say it is another. */
function otherOrchard(d: Data): HTMLElement {
  const box = el("div", "", "buttons");
  const button = el("button", t(lang, "otherOrchard"));
  button.type = "button";
  button.addEventListener("click", () => {
    tellOther(JSON.stringify([read("owed-lost"), place(d)]));
    render();
    askExample(d);
  });
  box.append(button);
  return box;
}

/** Neighbours share a map cell: whoever draws or fills in an orchard again is asked again which one it is. */
function askWhichAgain(): void {
  const [date, where] = JSON.parse(read("owed-lost") ?? "[]") as unknown[];
  // A new stamp voids what every tab was told.
  if (date) write("owed-lost", JSON.stringify([date, where, Date.now()]));
}

/** A new parcel or crop, or the farmer deleting their data, starts the record again. */
function forgetLedger(d: Data): void {
  askWhichAgain();
  // Deleted with days ahead of the phone: what was short is no longer known, so today has no hours.
  if (status(ledgerOf(d), todayOf(d)) === "future") write("owed-lost", JSON.stringify([todayOf(d), place(d), Date.now()]));
  asked++;
  write("ledger:quick", null);
  write(`ledger:${d.scene.id}`, null);
}

/** Asks today's forecast, keeps it for the day and computes the irrigation on screen. */
async function askToday(d: Data): Promise<void> {
  const g = ground(d);
  const key = forecastKey(d);
  const wanted = who(d);
  let forecast: Forecast;
  try {
    const response = await fetch(forecastUrl(g.lat, g.lon), { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(String(response.status));
    const answer: unknown = await response.json();
    forecast = {
      ...todayDay(answer, g.lat, g.elevation_m, new Date(), zoneAt(g.lat, g.lon)),
      past: pastWeather(answer, g.lat, g.elevation_m, new Date(), zoneAt(g.lat, g.lon)),
      asked: Date.now(),
    };
  } catch (error) {
    write("outage", JSON.stringify(failed(readOutage(read("outage")), todayOf(d))));
    throw error;
  }
  write("outage", JSON.stringify(arrived(todayOf(d))));
  // The parcel, the crop or the day may have changed while the answer was on its way.
  if (who(d) !== wanted) return;
  write(key, JSON.stringify(forecast));
  await applyForecast(d, forecast);
}

/** The scene committed under public/data/, found when the page is built. */
declare const __SCENE__: string;
declare const __BUILD__: string;

function computeWater(day: string, req: WaterRequest): Promise<ReturnType<typeof irrigation>> {
  return inWorker({ kind: "water", day, req });
}

/** The engine counts 24 hours. On the day the clocks jump forward there are 23. */
function withinDay(water: Irrigation, zone: string): Irrigation {
  const minutes = minutesInDay(water.day, zone);
  if (minutes === 24 * 60) return water;
  const fits = water.fits && (water.minutes === null || water.minutes.mid <= minutes + 1e-6);
  return { ...water, fits, day_hours: minutes / 60 };
}

function inWorker<T>(job: Job): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ ok?: T; error?: string }>) => {
      worker.terminate();
      if (e.data.ok) resolve(e.data.ok);
      else reject(new Error(e.data.error));
    };
    worker.onerror = reject;
    worker.postMessage(job);
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

let stop = () => {};
let draft: Draft | null = null;

/** How the card did beside published trials. In the open, never folded. */
function reliability(): HTMLElement {
  const section = el("section", "", "reliability");
  section.append(el("h2", t(lang, "reliability")), el("p", t(lang, "trials")), el("p", t(lang, "trialsMore")), el("p", t(lang, "noSaline")), el("p", t(lang, "frostTest")));
  const how = el("p", `${t(lang, "trialsHow")} `, "soft");
  const inia = el("a", "INIA Boletín 240");
  inia.href = "https://biblioteca.inia.cl/handle/20.500.14001/7513";
  const grape = el("a", "Sellés et al., Agricultura Técnica 63(2), 2003");
  grape.href = "https://oes.chileanjar.cl/files/V63I2A07_es.pdf";
  how.append(inia, "; ", grape, ".");
  section.append(how);
  return section;
}

function render(): void {
  stop();
  document.documentElement.lang = lang === "es" ? "es-CL" : "en";
  langButton.textContent = lang === "es" ? "English" : "Español";
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  app.replaceChildren(el("h1", tr("tagline")));
  if (notLoaded) {
    app.replaceChildren(el("p", tr("loadError")), nothingTonight(), official());
    return;
  }
  if (!data) {
    app.append(el("p", tr("noData")), official());
    return;
  }
  const { scene, dem, result, water } = data;
  // Today comes first; the replayed night is boxed apart so the two are never read as one.
  if (data.example) app.append(todaySection(data));
  app.append(reliability());
  const past = el("section", "", "past");
  past.append(
    el("p", tr(data.invented ? "invented" : "stamp"), data.invented ? "banner" : "stamp"),
    el("h2", tr("frostNight")),
    el("p", `${day(scene.night)} · ${scene.name}. ${tr("replay")}`, "soft"),
  );
  if (!result && scene.forecast) past.append(el("p", tr("usual", { t: num(lang, scene.forecast.tmin_c) })));
  app.append(past);
  let view: ReturnType<typeof coldView> | null = null;
  if (!result && data.cold) {
    view = coldView(lang, scene, dem, data.cold.night, data.cold.startMin, tr(parcelWord()), tr(data.own ? "onOwn" : "onExample"));
    past.append(el("h3", tr("theNight")), nothingTonight(), view.element);
    stop = view.stop;
  }
  // With a computed night (only invented data so far) the card says when it froze.
  if (result) {
    const from = frostFrom(result, ALERT);
    const frost = typeof from === "number" ? clock(from) : null;
    const verdict = el("p", frost ? tr("risk", { t: frost }) : tr("noRisk"), frost ? "verdict frost" : "verdict");
    verdict.prepend(`${tr("madeUp")} `);
    past.append(card(verdict, water, scene.night, "example"));
    if (scene.forecast) past.append(el("p", tr("usual", { t: num(lang, scene.forecast.tmin_c) })));
  } else if (scene.forecast) {
    // Said on the page itself, since there is no card here.
    past.append(el("p", tr("forecastFrom", { s: "Open-Meteo", d: day(scene.forecast.issued) }), "soft"));
  }
  if (view) {
    app.append(...footer(scene), official());
    return;
  }
  if (!result) {
    // The terrain is real even when the night is not computed: show it, with no cold drawn.
    const v = figures(scene, dem);
    past.append(el("h3", tr("theValley")), v.sideFig, v.planFig);
    app.append(...footer(scene), official());
    const show = () => {
      const x = drawSide(v.side, scene, v.cut, null, 0, { parcel: tr(parcelWord()) });
      v.sideText.textContent = tr("terrainSide", { x });
      v.side.setAttribute("aria-label", v.sideText.textContent);
      drawPlan(v.plan, scene, dem, v.cut, null, 0);
    };
    const resize = new ResizeObserver(show);
    resize.observe(v.side);
    const theme = matchMedia("(prefers-color-scheme: dark)");
    theme.addEventListener("change", show);
    stop = () => {
      resize.disconnect();
      theme.removeEventListener("change", show);
    };
    return;
  }
  past.append(el("h3", tr("theNight")));

  const reading = el("div", "", "reading");
  const big = el("p", "", "big");
  const detail = el("div");
  const where = el("p");
  const margin = el("p");
  const chance = el("p");
  const measured = el("p", "", "soft");
  detail.append(where, margin, chance, measured);
  reading.append(big, detail);

  const { side, sideText, sideFig, plan, planFig, cut } = figures(scene, dem);
  const controls = el("div", "", "controls");
  const play = el("button", tr("play"));
  play.type = "button";
  const slider = el("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = String(result.minutes.length - 1);
  slider.step = "any";
  slider.setAttribute("aria-label", tr("hour"));
  const now = el("span", "", "clock");
  controls.append(play, slider, now);

  past.append(reading, sideFig, controls, planFig);

  const how = el("details");
  how.append(el("summary", tr("how")), el("p", tr("howText")));
  past.append(how);
  app.append(...footer(scene), official());

  const parcel = scene.parcel.row * scene.grid.nx + scene.parcel.col;
  const cells = scene.grid.nx * scene.grid.ny;
  const lerp = (a: number[], p: number) => {
    const k = Math.floor(p);
    const k1 = Math.min(k + 1, a.length - 1);
    return a[k]! + (a[k1]! - a[k]!) * (p - k);
  };
  // Open on the coldest moment, which is what the night is about.
  let pos = result.p50.indexOf(Math.min(...result.p50));
  const show = () => {
    const minute = lerp(result.minutes, pos);
    const temp = sample(result, parcel, cells, pos);
    slider.value = String(pos);
    slider.setAttribute("aria-valuetext", clock(minute));
    now.textContent = clock(minute);
    big.textContent = `${num(lang, temp, 0)}°`;
    where.textContent = `${tr("atParcel")}, ${clock(minute)}`;
    margin.textContent = tr("margin", { a: num(lang, lerp(result.p10, pos)), b: num(lang, lerp(result.p90, pos)) });
    chance.textContent = `${tr("madeUp")} ` + tr("chance", { p: Math.round(lerp(result.pFrost, pos) * 100) });
    const obs = nearestObs(scene, minute);
    measured.textContent = obs === null ? tr(scene.obs.length ? "unmeasured" : "unpublished") : tr("measured", { v: num(lang, obs) });
    const x = drawSide(side, scene, cut, result, pos, { parcel: tr(parcelWord()) });
    sideText.textContent = tr("side", { x });
    side.setAttribute("aria-label", sideText.textContent);
    drawPlan(plan, scene, dem, cut, result, pos);
  };

  let frame = 0;
  let timer = 0;
  const halt = () => {
    cancelAnimationFrame(frame);
    clearInterval(timer);
    frame = timer = 0;
    play.textContent = tr("play");
  };
  play.addEventListener("click", () => {
    if (frame || timer) return halt();
    play.textContent = tr("pause");
    const end = Number(slider.max);
    if (pos >= end) pos = 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // One still picture per step instead of continuous movement.
      pos = Math.floor(pos);
      show();
      timer = window.setInterval(() => {
        pos = Math.min(end, pos + 3);
        show();
        if (pos >= end) halt();
      }, 1500);
      return;
    }
    let last = performance.now();
    const tick = (ms: number) => {
      pos = Math.min(end, pos + ((ms - last) / 12000) * end);
      last = ms;
      show();
      if (pos >= end) halt();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  });
  slider.addEventListener("input", () => {
    halt();
    pos = Number(slider.value);
    show();
  });
  const resize = new ResizeObserver(show);
  resize.observe(side);
  const theme = matchMedia("(prefers-color-scheme: dark)");
  theme.addEventListener("change", show);
  stop = () => {
    halt();
    resize.disconnect();
    theme.removeEventListener("change", show);
  };
}

/** The example needs no button: its position is part of the page, not the reader's. */
function askExample(d: Data): void {
  // The farmer's own comes by itself only when the record needs no answer.
  if (d.today || !d.example) return;
  if ((d.own || d.quick) && status(ledgerOf(d), todayOf(d)) !== "ready") return;
  d.asking = true;
  render();
  askToday(d)
    .catch(() => {})
    .then(() => {
      d.asking = false;
      render();
      arrive();
    });
}

/**
 * On opening, whoever has already answered lands on their card: in the orchard the figure, or the
 * question it waits for, has to be on the screen without looking for it. Once, and never after the
 * reader has moved the page.
 */
let arrived_at_card = false;
function arrive(): void {
  if (arrived_at_card || !(data?.quick || data?.own)) return;
  const card = app.querySelector(".today .card:has(.minutes, .ask-days)");
  if (!card) return;
  arrived_at_card = true;
  if (scrollY === 0) card.scrollIntoView();
}

function parcelWord(): Key {
  return data?.own ? "parcel" : "examplePlot";
}

/** The first idea for a comuna and a crop. Nothing of it is kept or counted as watered. */
async function glance(comuna: Comuna, crop: string): Promise<string[]> {
  const [name, , lat, lon, elevation] = comuna;
  const response = await fetch(forecastUrl(lat, lon), { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(String(response.status));
  const { date, day } = todayDay(await response.json(), lat, elevation, new Date(), zoneAt(lat, lon));
  const depths = [];
  for (const stage of PREVIEW_STAGES) depths.push((await computeWater(date, previewRequest(day, crop, stage))).gross_mm);
  const range = previewRange(depths);
  if (!range) throw new Error("no figure");
  const away = notReviewed(lang, lat, "drip");
  return [NOT_YET[lang], ...(away ? [away] : []), previewText(lang, crop, comunaName(name), range), cropSource(lang, crop)];
}

/** What is about today, and only that: the farmer's parcel with today's forecast. */
function todaySection(d: Data): HTMLElement {
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  const { scene, dem } = d;
  const section = el("section", "", "today");
  const date = new Date().toLocaleDateString(lang === "es" ? "es-CL" : "en-GB", { day: "numeric", month: "long", timeZone: zoneOf(d) });
  section.append(el("h2", tr("todayIs", { d: date })));
  const mine = d.own || d.quick !== undefined;
  if (blocked()) section.append(el("p", tr("notKept"), "verdict"));
  const ask = (saved: Quick | null) =>
    quickForm(lang, d.comunas!, saved, async (q) => {
      askWhichAgain();
      if (!saved || saved.irrigation.crop !== q.irrigation.crop || saved.comuna[0] !== q.comuna[0]) forgetLedger(d);
      else if (q.irrigation.days_since_irrigation !== 1) {
        // Watered on another day than yesterday: the record is corrected as from the form under the card.
        const ledger = ledgerOf(d);
        if (ledger) write(ledgerKey(d), JSON.stringify({ ...ledger, corrected: true }));
      }
      q.watered_on = wateredOn(q.irrigation, q.comuna[2], q.comuna[3]);
      write("quick", JSON.stringify(q));
      write(`plot:${scene.id}`, null);
      blankFigure();
      await useQuick(d, q).catch(() => {});
      // With the count lost there are no hours to wait for: the card says so, signal or not.
      await askToday(d).catch((error) => {
        if (!owedLost(d)) throw error;
      });
      render();
      app.querySelector<HTMLElement>(".card")?.scrollIntoView();
    }, glance);
  // Said from the moment it is deleted, before any answer or forecast.
  if (!mine && owedLost(d)) {
    const lost = el("div", "", "lost");
    lost.append(el("p", tr("owedLost"), "verdict frost"), soilCheck(lang, null));
    section.append(lost);
  }
  // The short way comes first: it is what someone standing in the orchard needs.
  if (!mine && d.comunas) section.append(ask(null));
  if (d.example) {
    const verdict = el("p", "", "soft");
    verdict.append(...frostNotice());
    if (d.today) {
      const box = card(verdict, d.today.water, d.today.water.day, mine ? "today" : "exampleToday", d.today.record, d.today.now);
      const at = d.today.asked.toLocaleString(lang === "es" ? "es-CL" : "en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      box.querySelector(".buttons")!.before(el("p", tr("askedAt", { t: at }), "soft"));
      section.append(box);
    } else {
      const box = el("section", "", "card");
      box.append(verdict);
      if (d.expired) box.append(el("p", tr("expired")));
      const state = mine ? status(ledgerOf(d), todayOf(d)) : "new";
      const waiting = mine ? ledgerOf(d)?.log.at(-1) : undefined;
      // Nothing is assumed: a card to water that was never answered is said, gap or not.
      const open = waiting && waiting.said_net_mm > 0 && waiting.did === null && (state === "ask" || state === "gap");
      const silent = open ? unconfirmed(lang, 1) : null;
      if (silent) box.append(el("p", silent, "verdict frost"));
      const since = d.asking ? null : noForecastSince(readOutage(read("outage")), todayOf(d));
      if (since) box.append(el("p", tr("noForecastSince", { d: day(since) }), "verdict frost"));
      if (mine && owedLost(d)) box.append(el("p", tr("owedLost"), "verdict frost"), el("p", tr("otherOrchardAsk"), "soft"), otherOrchard(d));
      else if (state === "gap") box.append(el("p", tr("gap"), "verdict"));
      else if (state === "future") box.append(el("p", tr("clockBack", { b: tr(d.quick ? "forgetAnswers" : "forget") }), "verdict frost"));
      else if (state !== "ask" && !since) box.append(el("p", tr(d.asking ? "askingForecast" : "needForecast"), "verdict"));
      box.append(soilCheck(lang, (d.plot ?? d.quick ?? d.example)!.irrigation.soil));
      if (!mine && !d.asking) {
        const again = el("button", tr("askToday"));
        again.type = "button";
        again.addEventListener("click", () => askExample(d));
        box.append(again);
      }
      section.append(box);
    }
    if (mine) {
      const today = todayOf(d);
      const ledger = ledgerOf(d);
      const state = status(ledger, today);
      const before = ledger?.log.find((e) => e.date === dayBefore(today));
      if (ledger && before && before.said_net_mm > 0 && state !== "gap" && state !== "future") {
        const question = didYouWater(d, ledger, before);
        // With no figure yet, the question sits right under the warning that asks it.
        const check = d.today ? null : section.querySelector(".card .soil-check");
        if (check) check.before(question);
        else section.append(question);
      }
      if (ledger && before && before.wait_net_mm !== undefined && state !== "gap" && state !== "future") {
        const question = didYouWaterAnyway(d, ledger, before);
        // Above the card, which it does not hold back.
        section.querySelector(".card")!.before(question);
      }
      if ((state === "new" || state === "gap") && !owedLost(d)) section.append(todayForm(d));
      else if (state === "ready") {
        const other = el("details");
        other.append(el("summary", tr("correctDays")), todayForm(d));
        if (!d.today) {
          const go = el("button", tr("askToday"));
          go.type = "button";
          go.addEventListener("click", () => refresh(d, go));
          section.append(go);
        }
        section.append(other);
      }
    }
  }
  if (d.quick) {
    const forget = el("button", tr("forgetAnswers"));
    forget.type = "button";
    forget.addEventListener("click", () => {
      forgetLedger(d);
      write("quick", null);
      write("turns", null);
      write("turns-days", null);
      write("outage", null);
      write(forecastKey(d), null);
      useExample(d)
        .catch(() => {})
        .then(() => {
          render();
          askExample(d);
        });
    });
    // New answers would be dated by the wrong clock.
    if (d.comunas && status(ledgerOf(d), todayOf(d)) !== "future") {
      const change = el("details");
      change.append(el("summary", tr("changeAnswers")), ask(d.quick));
      section.append(change);
    }
    // Without the list of comunas too: a wrong date sends the reader to this button.
    section.append(forget);
  }
  draft ??= newDraft(scene);
  const steps = wizard(lang, scene, dem, draft, (plot) => {
    forgetLedger(d);
    const [x, y] = plot.corners[0]!;
    plot.watered_on = wateredOn(plot.irrigation, latitude(scene.grid, y), longitude(scene.grid, x));
    write(`plot:${scene.id}`, JSON.stringify(plot));
    write("quick", null);
    usePlot(d, plot)
      .then(() => askToday(d))
      // Without signal the card says it lacks the forecast, and the form asks again.
      .catch(() => {})
      .then(() => {
        render();
        app.querySelector<HTMLElement>(".today")?.scrollIntoView();
      });
  });
  section.append(steps);
  if (d.own) {
    steps.querySelector("button")!.textContent = tr("redraw");
    steps.querySelector("p")?.remove();
    const forget = el("button", tr("forget"));
    forget.type = "button";
    forget.addEventListener("click", () => {
      forgetLedger(d);
      write(`plot:${scene.id}`, null);
      write(`forecast:${scene.id}`, null);
      write("turns", null);
      write("turns-days", null);
      write("outage", null);
      draft = null;
      useExample(d)
        .catch(() => {})
        .then(() => {
          render();
          askExample(d);
        });
    });
    steps.append(forget);
  }
  return section;
}

function sourceWord(what: string): string {
  const key = `src_${what}` as Key;
  const word = t(lang, key);
  return word === key ? what : word;
}

// Copernicus DEM licence, article 6: these two sentences, in English, as they are.
const DEM_NOTICE = [
  "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
  "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30",
];

function footer(scene: Scene): HTMLElement[] {
  if (!scene.sources.length) return [];
  const list = el("ul");
  for (const s of scene.sources) {
    const li = el("li", `${sourceWord(s.what)}: `);
    const a = el("a", s.name);
    a.href = s.url;
    const licence = s.licence.startsWith("No data licence") ? t(lang, "src_nolicence") : s.licence;
    li.append(a, ` (${licence}, ${s.fetched})`);
    list.append(li);
  }
  if (data?.comunas) {
    const li = el("li", `${t(lang, "comuna")}: `);
    const a = el("a", "GeoNames");
    a.href = "https://www.geonames.org/";
    li.append(a, " (CC BY 4.0, 2026-12-29)");
    list.append(li);
  }
  const soilMap = el("li", `${t(lang, "soilMap")}: `);
  const soils = el("a", "CLSoilMaps (Dinamarca, Galleguillos, Seguel, Faúndez Urbina)");
  soils.href = SOIL_SOURCE;
  soilMap.append(soils, " (CC BY 4.0, 2026-12-29)");
  list.append(soilMap);
  const f = el("footer");
  f.append(el("strong", t(lang, "sources")), list);
  const project = el("p", "", "project");
  const links = [
    [t(lang, "code"), REPO_URL],
    [t(lang, "licences"), `${REPO_URL}/blob/main/THIRD_PARTY.md`],
    [t(lang, "reportError"), `${REPO_URL}/issues/new?template=${lang === "es" ? "01-aviso.yml" : "02-report.yml"}&version=${encodeURIComponent(__BUILD__)}`],
    ...(CONTACT_URL ? [[t(lang, "reportNoAccount"), CONTACT_URL] as const] : []),
  ] as const;
  for (const [text, href] of links) {
    const a = el("a", text);
    a.href = href;
    project.append(a, " ");
  }
  f.append(project, el("p", t(lang, "version", { v: __BUILD__ }), "soft version"));
  if (scene.sources.some((x) => x.name.startsWith("Copernicus DEM"))) {
    for (const sentence of DEM_NOTICE) {
      const p = el("p", sentence, "soft");
      p.lang = "en";
      f.append(p);
    }
  }
  return [f];
}

/** Asks today's forecast for the farmer's parcel; what was done in the field is asked again. */
function todayForm(d: Data): HTMLElement {
  const tr = (k: Key) => t(lang, k);
  const f = el("form");
  f.append(el("h3", tr("todayTitle")), el("p", tr("todayNote"), "soft"));
  const number = (id: string, label: Key, max: number, step: string) => {
    const i = el("input");
    Object.assign(i, { id, type: "number", inputMode: "decimal", min: "0", max: String(max), step, required: true });
    const l = el("label", tr(label));
    l.htmlFor = id;
    const wrap = el("div", "", "field");
    wrap.append(l, i);
    f.append(wrap);
    return i;
  };
  number("today-days", "days", 60, "1");
  number("today-rain", "rain", 2000, "any");
  const ask = el("button", tr("askToday"));
  ask.type = "submit";
  const failed = el("p");
  failed.setAttribute("role", "status");
  f.append(ask, failed);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    ask.disabled = true;
    failed.textContent = tr("asking");
    const plot = (d.plot ?? d.quick)!;
    const value = (id: string) => f.querySelector<HTMLInputElement>(`#${id}`)!.valueAsNumber;
    plot.irrigation = { ...plot.irrigation, days_since_irrigation: value("today-days"), rain_mm: value("today-rain") };
    delete (plot as Quick).unsure;
    plot.watered_on = wateredOn(plot.irrigation, ground(d).lat, ground(d).lon);
    // The typed date replaces the record's, but forgives nothing that was short.
    const ledger = ledgerOf(d);
    asked++;
    if (ledger) write(ledgerKey(d), JSON.stringify({ ...ledger, corrected: true }));
    delete d.today;
    blankFigure();
    write(d.quick ? "quick" : `plot:${d.scene.id}`, JSON.stringify(plot));
    try {
      await askToday(d);
      render();
      app.querySelector<HTMLElement>(".card")?.scrollIntoView();
    } catch {
      failed.textContent = tr("todayFailed");
      ask.disabled = false;
    }
  });
  return f;
}

/**
 * What was short is forgiven only by the hand in the soil. «No», or no answer, keeps it; the
 * answer is about this card and is not remembered for another.
 */
function isItWet(d: Data): HTMLElement {
  const tr = (k: Key) => t(lang, k);
  const box = el("div", "", "did wet");
  const soil = (d.plot ?? d.quick)?.irrigation.soil;
  box.append(el("p", tr("wetAsk"), "ask"), el("p", soilWords(lang, soil).has));
  const answers = el("div", "", "ask-days");
  answers.setAttribute("role", "group");
  answers.setAttribute("aria-label", tr("wetAsk"));
  const wet = el("button", tr("wetYes"));
  wet.type = "button";
  wet.addEventListener("click", () => {
    write(ledgerKey(d), JSON.stringify(foundWet()));
    refresh(d, wet);
  });
  const dry = el("button", tr("wetNo"));
  dry.type = "button";
  dry.addEventListener("click", () => box.replaceChildren(el("p", tr("wetKept"))));
  answers.append(wet, dry);
  box.append(answers);
  return box;
}

/** The day after a card that said to wait: whoever's turn it was may have watered. */
function didYouWaterAnyway(d: Data, ledger: Ledger, before: Ledger["log"][number]): HTMLElement {
  const tr = (k: Key) => t(lang, k);
  const box = el("div", "", "did");
  box.append(el("p", tr("waitedAsk"), "ask"));
  const answers = el("div", "", "ask-days");
  answers.setAttribute("role", "group");
  answers.setAttribute("aria-label", tr("waitedAsk"));
  for (const [anyway, label] of [["yes", "wateredYes"], ["no", "waitedNo"], ["unknown", "waitedUnknown"]] as const) {
    const b = el("button", tr(label));
    b.type = "button";
    b.setAttribute("aria-pressed", String(before.anyway === anyway));
    b.addEventListener("click", () => {
      write(ledgerKey(d), JSON.stringify(answerAnyway(ledgerOf(d) ?? ledger, before.date, anyway)));
      refresh(d, b);
    });
    answers.append(b);
  }
  box.append(answers);
  return box;
}

/** «Did you water yesterday what it said?» One tap answers and asks for today's figure. */
function didYouWater(d: Data, ledger: Ledger, before: Ledger["log"][number]): HTMLElement {
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  const box = el("div", "", "did");
  box.append(el("p", tr("wateredAsk"), "ask"));
  const answers = el("div", "", "ask-days");
  answers.setAttribute("role", "group");
  answers.setAttribute("aria-label", tr("wateredAsk"));
  for (const [did, label] of [["yes", "wateredYes"], ["less", "wateredLess"], ["no", "wateredNo"]] as const) {
    const b = el("button", tr(label));
    b.type = "button";
    b.setAttribute("aria-pressed", String(before.did === did));
    b.addEventListener("click", () => {
      write(ledgerKey(d), JSON.stringify(answer(ledgerOf(d) ?? ledger, before.date, did)));
      refresh(d, b);
    });
    answers.append(b);
  }
  box.append(answers);
  return box;
}

/** Computes today's card again, with the forecast kept or a new one. */
function refresh(d: Data, button: HTMLButtonElement): void {
  button.disabled = true;
  const kept = readForecast(read(forecastKey(d)), new Date(), zoneOf(d));
  delete d.today;
  blankFigure();
  (kept ? applyForecast(d, kept) : askToday(d)).then(
    () => {
      render();
      app.querySelector<HTMLElement>(".card")?.scrollIntoView();
    },
    () => {
      button.disabled = false;
      button.after(el("p", t(lang, "todayFailed")));
    },
  );
}

/** The canvases of the valley and their captions, not yet drawn. */
function figures(scene: Scene, dem: Int16Array) {
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  const side = el("canvas");
  side.id = "side";
  side.setAttribute("role", "img");
  const sideText = el("figcaption");
  const sideFig = el("figure");
  sideFig.append(side, sideText);
  const cut = bestTransect(dem, scene.grid.nx, scene.grid.ny, scene.grid.cell_m, scene.parcel.col, scene.parcel.row);
  const plan = el("canvas");
  plan.id = "plan";
  plan.setAttribute("role", "img");
  plan.style.aspectRatio = `${scene.grid.nx} / ${scene.grid.ny}`;
  const station = scene.station ? ` · □ ${tr("station")}: ${scene.station.name}` : "";
  const key = `○ ${tr(parcelWord())}${station} · - - ${tr("cut", { a: compass(lang, cut.bearing + 180), b: compass(lang, cut.bearing) })}`;
  const caption = `${data?.result ? `${tr("madeUp")} ${tr("plan")}` : tr("terrainPlan")} ${key}`;
  plan.setAttribute("aria-label", caption);
  const planFig = el("figure");
  planFig.append(plan, el("figcaption", caption));
  return { side, sideText, sideFig, plan, planFig, cut };
}

/** The one thing to read, and the one thing that prints: frost hour and watering minutes. */
/**
 * Whether water arrives by turns. The dose does not handle it yet, and whoever says yes is told
 * before the figure. The answer stays on the phone.
 */
function waterTurns(w: Irrigation): HTMLElement[] {
  const tr = (k: Key) => t(lang, k);
  const said = read("turns");
  const ask = el("div", "", "turns-ask");
  ask.setAttribute("role", "group");
  ask.setAttribute("aria-label", tr("turnsAsk"));
  for (const [value, label] of [["yes", "turnsYes"], ["no", "turnsNo"]] as const) {
    const b = el("button", tr(label));
    b.type = "button";
    b.setAttribute("aria-pressed", String(said === value));
    b.addEventListener("click", () => {
      write("turns", value);
      render();
      app.querySelector<HTMLElement>(".today .card")?.scrollIntoView();
    });
    ask.append(b);
  }
  if (said === null) return [el("p", tr("turnsAsk"), "ask"), ask];
  // Once answered it folds away, still there to be changed.
  const change = el("details");
  change.append(el("summary", `${tr("turnsAsk")} ${tr(said === "yes" ? "turnsYes" : "turnsNo")}`), ask);
  if (said !== "yes") return [change];
  // One question more: how long between turns, to say how many days of each round go dry.
  const every = el("form", "", "turns-every");
  const label = el("label", tr("turnsEvery"));
  label.htmlFor = "turns-days";
  const days = el("input");
  days.id = "turns-days";
  Object.assign(days, { type: "number", inputMode: "numeric", min: "1", max: "60", step: "1", required: true, value: read("turns-days") ?? "" });
  const save = el("button", tr("turnsSave"));
  save.type = "submit";
  every.append(label, days, save);
  every.addEventListener("submit", (e) => {
    e.preventDefault();
    write("turns-days", days.value);
    render();
    app.querySelector<HTMLElement>(".today .card")?.scrollIntoView();
  });
  const warning = el("p", turnsWarning(w), "verdict frost");
  if (read("turns-days") === null) return [warning, every, change];
  change.append(every);
  return [warning, change];
}

/** What someone on turns is told: the card does not handle it, and how dry each round gets. */
function turnsWarning(w: Irrigation): string {
  const every = Number(read("turns-days") ?? NaN);
  const days = Number.isInteger(every) && every >= 1 && every <= 60 ? thirstyDays(every, w) : 0;
  const unhandled = t(lang, "turnsUnhandled");
  return days > 0 ? `${unhandled} ${t(lang, days === 1 ? "turnsThirstOne" : "turnsThirst", { x: days, n: every })}` : unhandled;
}

function card(verdict: HTMLElement, w: Irrigation | null, night: string, kind: Kind, kept?: Kept, now?: Irrigation): HTMLElement {
  let startLine: string | null = null;
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  const box = el("section", "", "card");
  box.append(verdict);
  const watered = kind === "today" && (data?.quick ?? data?.plot)?.watered_on === todayOf(data!) ? tr("wateredToday") : null;
  // Beside a calm verdict above all: the replayed night is not tonight.
  if (kind === "example") box.append(nothingTonight());
  if (w) {
    box.append(el("h2", tr("water", { d: day(w.day) })), el("p", `${cropName(lang, w.crop)} · ${kind === "today" ? (data?.quick ? comunaName(data.quick.comuna[0]) : tr("yourExample")) : tr("example")}`, "soft"));
    // Said before the figure: where the card has not been looked at.
    const elsewhere = kind === "example" ? null : notReviewed(lang, ground(data!).lat, w.system);
    if (elsewhere) box.append(el("p", elsewhere, "verdict frost"));
    const unsure = kind === "today" && !kept?.history ? data?.quick?.unsure : undefined;
    if (unsure) box.append(el("p", tr(`unsure_${unsure}`), "verdict frost"));
    if (watered) box.append(el("p", watered, "verdict frost"));
    if (kind === "today") box.append(...waterTurns(w));
    const short = tooSmall(lang, w);
    const order = instruction(lang, w);
    if (short) {
      box.append(el("p", short, "verdict frost"));
    } else if (order) {
      // Waiting: today nothing is done, and the figure below is tomorrow's.
      if (w.wait) {
        const turn = kind === "example" ? null : waitTurn(lang, w, read("turns"));
        const figure = turn && now ? ifToday(lang, now) : null;
        box.append(el("p", tr("waitHead"), "verdict"), ...(turn ? [el("p", turn, "verdict frost")] : []), ...(figure ? [el("p", figure, "verdict")] : []), el("p", tr("waitThen")));
      }
      if (w.falls_short) box.append(el("p", tr("fallsShort"), "verdict frost"));
      const p = el("p", "", "minutes");
      p.append(el("span", tr(order.runs > 1 ? "runs" : "run", { n: order.runs }), "lead"), " ", el("span", order.figure, "big"), " ", el("span", order.unit));
      box.append(p);
      if (!w.wait) {
        const zone = data && kind !== "example" ? zoneOf(data) : zoneAt(-33, -71);
        const times = startTimes(w.pulses, w.minutes!.mid / w.pulses, minutesInDay(w.day, zone)).map((m) => clock(wallMinute(w.day, m, zone)));
        startLine = tr(times.length > 1 ? "startMany" : "startOne", { t: times.join(" · ") });
        box.append(el("p", startLine, "start"));
      }
      const furrow = furrowNote(lang, w.system);
      if (furrow) box.append(el("p", furrow.card, "ease"));
      // Right beside the figure: whoever waters less and sees healthy plants should not jump.
      const ease = easeUp(lang, w.crop);
      if (ease) {
        box.append(el("p", ease.text, "ease"));
        if (ease.quote) {
          const source = el("a", ease.quote);
          source.href = INIA_AVOCADO;
          const line = el("p", "", "soft");
          line.append(source);
          box.append(line);
        }
      }
      // How far off the figure may be, and what that leaves out.
      box.append(el("p", tr("mayErr", { p: w.error_pct }), "margin"));
    } else if (w.pulses === 0) {
      box.append(el("p", tr("nothingToday"), "verdict"));
    } else {
      box.append(el("p", tr("noSystem"), "verdict"));
    }
    box.append(el("p", cropSource(lang, w.crop), "soft"), el("p", saltNote(lang), "soft salt"));
    // For whoever has less water than this: what trials found, for who asks.
    const less = el("details", "", "short-water");
    const from = el("a", tr("shortSource"));
    from.href = w.crop === "avocado" ? "https://biblioteca.inia.cl/handle/20.500.14001/7513" : SHORT_SOURCE;
    const origin = el("p", "", "soft");
    origin.append(from);
    less.append(el("summary", tr("lessWater")), ...shortWater(lang, w.crop).map((line) => el("p", line)), origin);
    box.append(less);
    const trial = el("p");
    const protocol = el("a", tr("tryOneRow"));
    protocol.href = "./prueba-en-campo.html";
    trial.append(protocol);
    box.append(trial);
    box.append(soilCheck(lang, kind === "today" ? (data?.plot ?? data?.quick)?.irrigation.soil : data?.example?.irrigation.soil));
    const s = w.setup;
    const system = w.system ? tr(`system_${w.system}` as Key) : "";
    const q = kind === "today" ? data?.quick : undefined;
    if (q) {
      const v = { n: q.drippers, q: num(lang, q.litres), p: num(lang, q.plant_m), r: num(lang, q.row_m) };
      box.append(el("p", tr("setup_plants", v)), el("p", tr("seatForecast", { c: comunaName(q.comuna[0]) }), "soft"));
    } else if (system && s.mm_per_hour !== null) box.append(el("p", tr("setup_rate", { s: system, r: num(lang, s.mm_per_hour) })));
    else if (system && s.litres_per_hour !== null && s.emitter_spacing_m !== null && s.line_spacing_m !== null) {
      const v = { s: system, q: num(lang, s.litres_per_hour, 0), e: num(lang, s.emitter_spacing_m, 2), l: num(lang, s.line_spacing_m) };
      box.append(el("p", tr("setup_emitters", v)));
    }
    const days = kept?.days ?? s.days_since_irrigation;
    if (kept?.history) box.append(el("p", tr("fromRecord")));
    else if (!unsure) {
      box.append(el("p", days === 1 ? tr("setup_yesterday") : days === 0 ? tr("setup_today") : tr("setup_since", { d: days })));
      if (q && days > 1) box.append(el("p", tr("setup_dry")));
    }
    if (kept?.noPast) box.append(el("p", tr("noPast"), "verdict"));
    if (kept?.noRain) box.append(el("p", tr("noRain"), "verdict"));
    if (kept?.rainWhen) box.append(el("p", tr("rainWhen"), "verdict"));
    if (kept?.owedKept) box.append(el("p", tr("owedKept"), "verdict"), ...(data ? [isItWet(data)] : []));
    if (w.fits && !w.wait && w.gross_mm) box.append(el("p", tr("mm", { v: num(lang, w.gross_mm.mid) })));
    for (const line of turnsText(lang, w)) box.append(el("p", line));
    // Only the farmer's own parcel has a form to ask again with.
    if (kind === "today" && w.fits && !w.wait && w.partial) box.append(el("p", tr("askTomorrow")));
    if (w.missing.length) {
      const names = w.missing.map((m) => tr(`miss_${m}` as Key)).join(", ");
      box.append(el("p", `${tr("assumed")} ${names}.`, "soft"));
    }
  }
  if (w?.fits && !w.wait) box.append(account(lang, w));
  // Printed on paper the card must still say what night it is about.
  box.append(el("p", kind === "example" ? `${tr("night")} ${day(night)}` : day(night), "print-only"));
  const print = el("button", tr("print"));
  print.type = "button";
  print.addEventListener("click", () => {
    // Print this card only; the browser's own print command still prints both.
    document.body.classList.add("print-one");
    box.classList.add("printing");
    window.print();
    document.body.classList.remove("print-one");
    box.classList.remove("printing");
  });
  // The warnings that travel with the card, the same whether it is copied or sent.
  const extra = [
    w ? watered : null,
    kind === "today" && w && read("turns") === "yes" ? turnsWarning(w) : null,
    kind !== "example" && w ? waitTurn(lang, w, read("turns")) : null,
    kind !== "example" && w && now && waitTurn(lang, w, read("turns")) ? ifToday(lang, now) : null,
    kind === "today" && w ? notReviewed(lang, ground(data!).lat, w.system) : null,
    w?.fits ? (easeUp(lang, w.crop)?.text ?? null) : null,
    w?.fits ? (furrowNote(lang, w.system)?.shared ?? null) : null,
  ];
  // When to open the water goes with how long.
  const leaving = (text: string) => (startLine ? `${text}\n${startLine}` : text);
  const travels = () => extra.filter((line): line is string => line !== null);
  const copy = el("button", tr("copy"));
  copy.type = "button";
  copy.addEventListener("click", () => {
    // The version travels with the text, for whoever pastes it into a report; the soil check stays last.
    const text = shareText(lang, `${leaving(cardText(lang, night, w, kind))}\nv ${__BUILD__}`, travels());
    // Where the clipboard is refused, the text is shown to be copied by hand.
    navigator.clipboard.writeText(text).then(
      () => (copy.textContent = tr("copied")),
      () => copy.replaceWith(el("pre", text)),
    );
  });
  const buttons = el("div", "", "buttons");
  buttons.append(print);
  // The replayed example is for looking at: nothing of it can be passed on.
  if (kind !== "example") {
    buttons.append(copy);
    const send = el("a", tr("whatsapp"), "as-button");
    send.href = whatsappLink(shareText(lang, `${leaving(cardText(lang, night, w, kind, false))}\nv ${__BUILD__}`, travels()));
    send.target = "_blank";
    send.rel = "noopener noreferrer";
    buttons.append(send);
  }
  box.append(buttons);
  return box;
}

function day(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === "es" ? "es-CL" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function nothingTonight(): HTMLElement {
  const p = el("p", `${t(lang, "saysNothing")} `, "verdict frost");
  p.append(...frostNotice());
  return p;
}

function frostNotice(): (Node | string)[] {
  const office = el("a", t(lang, "frostOfficial"));
  office.href = FROST_URL;
  return [el("strong", t(lang, "frostNone")), ` ${t(lang, "frostLook")} `, office, "."];
}

function official(): HTMLElement {
  const box = el("div", "", "soft emergency");
  // A person in danger is never sent to the weather office.
  for (const [title, text] of [["fireTitle", "fire"], ["medicalTitle", "medical"]] as const) {
    // The first time a number is named it is a link to call it.
    const [before, number, ...after] = t(lang, text).split(/(13\d)/);
    const call = el("a", number!);
    call.href = `tel:${number}`;
    const p = el("p");
    p.append(el("strong", t(lang, title)), ` ${before}`, call, after.join(""));
    box.append(p);
  }
  const office = el("p");
  const a = el("a", t(lang, "official"));
  a.href = OFFICIAL_URL;
  office.append(a);
  box.append(office);
  return box;
}

/** The day this was answered, when the answer is that it was watered that day. */
function wateredOn(irrigation: Plot["irrigation"], lat: number, lon: number): string | undefined {
  return irrigation.days_since_irrigation === 0 ? chileDay(new Date(), zoneAt(lat, lon)) : undefined;
}

langButton.addEventListener("click", () => {
  lang = lang === "es" ? "en" : "es";
  try {
    localStorage.setItem("lang", lang);
  } catch {
    // The choice just lasts for this visit.
  }
  render();
});

load().then(
  (d) => {
    data = d;
    render();
    arrive();
    if (d) askExample(d);
    // A tab left open overnight must not pass yesterday's figure off as today's.
    watchDay(() => {
      if (!data) return;
      data.expired = data.today !== undefined;
      delete data.today;
      render();
      askExample(data);
    }, undefined, () => (data ? zoneOf(data) : zoneAt(-33, -71)));
  },
  () => {
    notLoaded = true;
    render();
  },
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  keepFresh((reload) => {
    const notice = el("p", "", "verdict frost update");
    notice.setAttribute("role", "alert");
    const button = el("button", t(lang, "updateNow"));
    button.type = "button";
    button.addEventListener("click", reload);
    notice.append(t(lang, "newVersion"), " ", button);
    app.before(notice);
  });
}
