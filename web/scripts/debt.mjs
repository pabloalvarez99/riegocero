// Invariant 11 through the page itself: short random walks of taps and days in a real browser, so
// that what main.ts does between the buttons and the record is under test too. What is short is
// read from the record the page keeps. Run `npm run build` first; run with
// --experimental-strip-types. DEBT_WALKS sets how many walks (default 6, with a fixed seed).
// DEBT_SCRIPT=0 leaves the walks to chance alone, to see what chance finds by itself.
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { findBrowser } from "./browser.mjs";
import { finished, launch } from "./cleanup.mjs";
import { dayBefore, status } from "../src/history.ts";
import { effectiveRain, owed, SHARE } from "../src/ledger.ts";
import { t } from "../src/i18n.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const chromium = findBrowser();
// Never skip: a check that does not run protects nothing.
if (!chromium) throw new Error("no Chromium found; set CHROME");

const walks = Number(process.env.DEBT_WALKS ?? 6);
const scripted = process.env.DEBT_SCRIPT !== "0";
let seed = process.env.DEBT_SEED ? Number(process.env.DEBT_SEED) : process.env.DEBT_WALKS ? Date.now() % 2 ** 31 : 20261229;
console.log(`debt walks: ${walks}, seed ${seed}`);
/** mulberry32: the same walk again from the same seed. */
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
}
const pick = (list) => list[Math.floor(random() * list.length)];

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
const BASE = "/riegocero/";
const server = createServer((request, response) => {
  const asked = new URL(request.url, "http://x").pathname;
  if (!asked.startsWith(BASE)) return response.writeHead(404).end();
  const path = normalize(asked.slice(BASE.length - 1));
  const file = join(root, "dist", path === "/" ? "index.html" : path);
  if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}${BASE}`;

const DAY_MS = 86_400_000;
/** Days the page's clock is ahead of the real one. */
let ahead = 0;
const today = () => new Date(Date.now() + ahead * DAY_MS).toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
/** Rain is a matter of the date, so that every answer tells the same past; counted from the day the
 * walk starts, so that a seed walks the same way on any date. */
const start = Date.parse(new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" }));
const rainOn = (date) => [0, 0, 0, 0, 0, 0, 12][(((Date.parse(date) - start) / DAY_MS) % 7 + 7) % 7];
function served() {
  const dates = [today()];
  while (dates.length < 15) dates.unshift(dayBefore(dates[0]));
  return dates;
}
function forecast() {
  const dates = served();
  const values = { temperature_2m_min: [14, "°C"], temperature_2m_max: [29, "°C"], dew_point_2m_mean: [12, "°C"], wind_speed_10m_mean: [2, "m/s"], shortwave_radiation_sum: [30, "MJ/m²"], precipitation_probability_max: [0, "%"] };
  const answer = { daily_units: { precipitation_sum: "mm" }, daily: { time: dates, precipitation_sum: dates.map(rainOn) } };
  for (const [name, [v, unit]] of Object.entries(values)) {
    answer.daily[name] = dates.map(() => v);
    answer.daily_units[name] = unit;
  }
  return Buffer.from(JSON.stringify(answer)).toString("base64");
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "debt-"));
const chrome = launch(chromium, ["--headless=new", "--disable-gpu", "--ozone-platform=headless", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], profile, { stdio: "ignore" });
const failures = [];
/** How many times each act was checked with water short, and the fewest a run must reach. */
const LEAST = 3;
/** Asked only by a form that asks when the plot was last watered. */
const SINCE_ACTS = ["change answers over an unanswered card", "change answers, watered days ago"];
let asksSince = false;
const checked = new Map(["open", "answer", "correct", "correct after days away", "wet", "not wet", "change answers", ...SINCE_ACTS, "clock back"].map((a) => [a, 0]));

try {
  let port;
  for (let i = 0; i < 600 && !port; i++) {
    await wait(100);
    try {
      port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
    } catch {}
  }
  if (!port) throw new Error("Chromium did not start within 60 s");
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const ws = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => reject(new Error(`${method} did not answer`)), 60_000).unref();
    });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) pending.get(m.id)?.(m.result);
    else if (m.method === "Fetch.requestPaused" && m.params.request.url.includes("eox.at")) {
      send("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "Failed" });
    } else if (m.method === "Fetch.requestPaused") {
      send("Fetch.fulfillRequest", {
        requestId: m.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: "access-control-allow-origin", value: "*" }, { name: "content-type", value: "application/json" }],
        body: forecast(),
      });
    }
  };
  // A script that fails inside the page fails the walk: `undefined` would read as "nothing there".
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw Object.assign(new Error(`a script failed in the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`), { inPage: true });
    return result.value;
  };
  const until = async (expression, what) => {
    for (let i = 0; i < 300; i++) {
      // While the page loads the question itself may fail: that is "not yet".
      const yes = await run(expression).catch((e) => {
        if (!e.inPage) throw e;
      });
      if (yes) return;
      await wait(100);
    }
    throw new Error(`the page never showed ${what}; it says: ${await run("JSON.stringify({status:[...document.querySelectorAll('.quick [role=status]')].map(e=>e.textContent),bad:[...document.querySelectorAll('.quick input,.quick select')].filter(e=>!e.checkValidity()).map(e=>e.id+'='+e.value),all:[...document.querySelectorAll('.quick input,.quick select')].map(e=>e.id+'='+e.value),ledger:Object.keys(localStorage),card:document.querySelector('.today .card')?.innerText.slice(0,300)})")}`);
  };
  const stored = () => run("localStorage.getItem('ledger:quick')");
  const ledger = async () => JSON.parse((await stored()) ?? "null");
  /** Waits until the record has stopped changing; one that never does is a failure. */
  const settle = async () => {
    let last = await stored();
    for (let i = 0, same = 0; same < 8; i++) {
      if (i === 300) throw new Error("the record never stopped changing");
      await wait(100);
      const now = await stored();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  };

  await send("Fetch.enable", { patterns: [{ urlPattern: "*api.open-meteo.com*" }, { urlPattern: "*eox.at*" }] });
  await send("Network.enable");
  await send("Page.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });
  // The page's clock is the real one moved by the days kept here, across reloads.
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(()=>{const Real=Date;const shift=()=>Number(localStorage.getItem('test:ahead')||0)*${DAY_MS};
      globalThis.Date=class extends Real{constructor(...a){if(a.length)super(...a);else super(Real.now()+shift())}static now(){return Real.now()+shift()}}})()`,
  });

  const open = async () => {
    await run("window.__old = true");
    await send("Page.navigate", { url });
    await until("!window.__old && document.readyState === 'complete' && !!document.querySelector('.today h2')", "today's section");
    await settle();
  };
  /** Presses «today's figure» when the page offers it and today has no card yet. */
  const card = async () => {
    const l = await ledger();
    if (!l || ["ask", "gap", "future"].includes(status(l, today())) || l.log.at(-1)?.date === today()) return;
    const pressed = await run(`(()=>{const b=[...document.querySelectorAll('.today button')].find(b=>b.textContent===${JSON.stringify(t("es", "askToday"))}&&!b.closest('form'));b?.click();return !!b})()`);
    if (!pressed) return;
    await until(`JSON.parse(localStorage.getItem('ledger:quick')).log.at(-1)?.date==='${today()}'`, "today's card");
    await settle();
  };
  /** `since` is the answer to «when did you last water?», where the form asks it. */
  const answers = (drippers, litres, since = "1") =>
    `(()=>{const set=(i,v)=>{const e=document.querySelector('#quick-'+i);if(e)e.value=v};const c=document.querySelector('#quick-comuna');set('comuna',[...c.options].find(o=>o.text==='Ovalle').value);set('crop','citrus');set('stage','mid');set('since','${since}');set('drippers','${drippers}');set('litres','${litres}');set('plant','4');set('row','6');document.querySelector('.quick button[type=submit]').click()})()`;
  const correct = async (days, rain) => {
    const there = await run(`(()=>{const i=document.querySelector('#today-days');if(!i)return false;i.value='${days}';document.querySelector('#today-rain').value='${rain}';i.form.requestSubmit();return true})()`);
    if (there) await settle();
    return there;
  };

  /** The use of one day, read from what three days without water leave short. */
  let use;
  const past = () => served().slice(0, -1).map((date) => ({ date, etc_mm: use, rain_mm: rainOn(date) }));

  for (let walk = 0; walk < walks; walk++) {
    ahead = 0;
    // The first walk starts on about:blank, which has no storage to clear.
    if (walk) await run("localStorage.clear()");
    await send("Page.navigate", { url });
    await until("!!document.querySelector('#quick-comuna')", "the short form");
    await run("localStorage.clear();localStorage.setItem('lang','es')");
    await open();
    asksSince ||= await run("!!document.querySelector('#quick-since')");
    await run(answers(8, 4));
    await until("!!localStorage.getItem('ledger:quick')", "the first card");
    await settle();
    if (!(await correct(3, 0))) throw new Error("no form to correct the date");
    use = (await ledger()).owed0_mm / 2;
    // Three days without water and nothing short is itself a drop, and leaves nothing to compare.
    if (!(use > 1)) {
      failures.push(`walk ${walk}: what is short dropped: three days without water were typed and ${(use * 2).toFixed(1)} mm are kept`);
      continue;
    }

    // What the last card had short, as computed then.
    let shown = 0;
    const short = async () => {
      const l = await ledger();
      return status(l, today()) === "gap" ? shown : owed(l, past(), today());
    };
    const remember = async () => {
      const l = await ledger();
      if (l.log.at(-1)?.date === today()) shown = owed(l, past(), today());
    };
    await remember();
    // Every walk first goes through each act once, in an order where each has something to compare,
    // and then wanders. An act the script asks for and the page does not offer is a failure.
    const script = !scripted ? [] : [
      { days: 1 },
      { act: "answer", did: "no" },
      { act: "correct", days: 1 },
      { act: "not wet" },
      // Yesterday's card unanswered, and the answers changed: last watered three days ago. A form
      // that does not ask that leaves the question standing, and then it is answered.
      { days: 1 },
      { act: "change answers", drippers: 8, litres: 4, since: "3" },
      { act: "answer", did: "no", ifOffered: true },
      // To drippers so slow that the debt below never fits in a day, whatever was drawn before.
      { act: "change answers", drippers: 2, litres: 2, since: "1" },
      // So much short that it does not fit in a day: the card says none, and none is taken as watered.
      { act: "correct", days: 7 },
      { days: 20 },
      { act: "correct", days: 1 },
      { act: "clock back" },
      { act: "wet" },
      { act: "open" },
    ];
    /** The record as it stands if the last watering was `n` days ago: an unanswered card after that day was not watered. */
    const unwatered = (l, n) => ({ ...l, log: l.log.map((e) => (e.did === null && e.date < today() && (Date.parse(today()) - Date.parse(e.date)) / DAY_MS < n ? { ...e, did: "no" } : e)) });
    /** What the rain of the days since then may take off. */
    const rainOf = (n) => (n > 1 ? served().slice(0, -1).slice(-(n - 1)) : []).reduce((sum, date) => sum + effectiveRain(rainOn(date)), 0);
    const trail = [];
    for (let step = 0; step < script.length + (scripted ? 8 : 16); step++) {
      const forced = script[step];
      const l = await ledger();
      const state = status(l, today());
      const yesterday = l.log.find((e) => e.date === dayBefore(today()));
      const last = l.log.at(-1);
      // Days pass between most acts; the clock sometimes goes back.
      const passing = forced ? (forced.act ? 0 : forced.days) : random() < 0.45 ? pick([1, 1, 1, 1, 2, 3, 20]) : 0;
      if (passing) {
        ahead += passing;
        await run(`localStorage.setItem('test:ahead','${ahead}')`);
        trail.push(`${passing} days`);
        await open();
        await card();
        await remember();
        continue;
      }
      const offers = async (selector) => run(`!!document.querySelector(${JSON.stringify(selector)})`);
      const can = ["open", "change answers", "clock back"];
      if (yesterday && yesterday.said_net_mm > 0 && (await offers(".today .did button[aria-pressed]"))) can.push("answer", "answer", "answer", "answer", "answer", "answer");
      if (await offers("#today-days")) can.push("correct", "correct");
      if (await offers(".today .card .did button:not([aria-pressed])")) can.push("wet", "not wet", "not wet", "not wet");
      // Half of the time the act checked least so far, so that none is left to luck.
      const wanting = [...can].sort((x, y) => checked.get(x === "correct" && state === "gap" ? "correct after days away" : x) - checked.get(y === "correct" && state === "gap" ? "correct after days away" : y));
      const act = forced ? forced.act : random() < 0.5 ? wanting[0] : pick(can);
      if (forced?.ifOffered && !can.includes(act)) continue;
      if (!can.includes(act)) {
        failures.push(`walk ${walk}: the page does not offer «${act}» after: ${trail.join("; ")}`);
        break;
      }
      let before = await short();
      let allowed = 0;
      let what = act;
      if (act === "open") {
        await open();
        await card();
        trail.push("open");
      } else if (act === "answer") {
        const i = forced ? ["yes", "less", "no"].indexOf(forced.did) : pick([0, 1, 2, 2, 2]);
        const did = ["yes", "less", "no"][i];
        // Negative when less went in than was taken: that much must be owed again, less the rain.
        allowed = yesterday.said_net_mm * (SHARE[did] - SHARE[yesterday.did ?? "yes"]);
        if (allowed < 0) allowed = Math.min(0, allowed + effectiveRain(rainOn(yesterday.date)));
        await run(`document.querySelectorAll('.today .did button[aria-pressed]')[${i}].click()`);
        await settle();
        await card();
        trail.push(`answer ${did}`);
      } else if (act === "correct") {
        const days = forced ? forced.days : pick([0, 1, 1, 2, 5, 7]);
        const rain = forced ? 0 : pick([0, 0, 0, 15]);
        if (state === "gap") {
          what = "correct after days away";
          before = shown;
          // The last card's water counts if it was not after the watering typed.
          const counted = last.did ?? ((Date.parse(today()) - Date.parse(last.date)) / DAY_MS >= days ? "yes" : "no");
          allowed = effectiveRain(rain) + last.said_net_mm * SHARE[counted];
        }
        await correct(days, rain);
        trail.push(`correct ${days} days, ${rain} mm`);
      } else if (act === "wet") {
        allowed = before;
        await run("document.querySelector('.today .card .did button:not([aria-pressed])').click()");
        await settle();
        trail.push("wet");
      } else if (act === "not wet") {
        await run("document.querySelectorAll('.today .card .did button:not([aria-pressed])')[1].click()");
        await settle();
        trail.push("not wet");
      } else if (act === "change answers") {
        const drippers = forced ? forced.drippers : pick([2, 4, 8, 12]);
        const litres = forced ? forced.litres : pick([2, 4, 8]);
        const asks = await offers("#quick-since");
        const since = !asks ? "1" : forced ? forced.since : pick(["0", "1", "2", "3", "4", "5", "6", "7", "more", "unknown"]);
        const kept = await stored();
        await run(answers(drippers, litres, since));
        await settle();
        trail.push(`change to ${drippers} x ${litres} L, last watered ${since}`);
        if (["0", "more", "unknown"].includes(since)) {
          // No hours and nothing to correct: the record stays as it was.
          if ((await stored()) !== kept) failures.push(`walk ${walk}: «${since}» changed the record after: ${trail.join("; ")}`);
        } else {
          const n = Number(since);
          if (asks && n >= 2) {
            what = state === "ask" ? "change answers over an unanswered card" : "change answers, watered days ago";
            if (state === "gap") {
              before = shown;
              const gone = (Date.parse(today()) - Date.parse(last.date)) / DAY_MS;
              allowed = rainOf(n) + last.said_net_mm * SHARE[last.did ?? (gone >= n ? "yes" : "no")];
            } else {
              before = owed(unwatered(l, n), past(), today());
            }
          } else if (state === "gap") {
            before = shown;
            allowed = rainOf(n) + last.said_net_mm * SHARE[last.did ?? "yes"];
          }
          await card();
        }
      } else {
        // The clock goes back and returns: meanwhile opening the page must not touch the record.
        const kept = await stored();
        ahead -= 2;
        await run(`localStorage.setItem('test:ahead','${ahead}')`);
        if (status(l, today()) === "future") {
          await open();
          if ((await stored()) !== kept) failures.push(`walk ${walk}: with the clock back, opening the page changed the record`);
        }
        ahead += 2;
        await run(`localStorage.setItem('test:ahead','${ahead}')`);
        await open();
        await card();
        trail.push("clock back and forth");
      }
      const after = await short();
      // The use moves a little from one date to another: half a millimetre of it is let pass.
      // Wet soil is the one act that may take everything: it is checked that it does.
      if (act === "wet" ? before > 0.5 : before - allowed > 0.5) checked.set(what, checked.get(what) + 1);
      if (act === "wet" && after > 0.5) failures.push(`walk ${walk}: ${after.toFixed(1)} mm still owed after the soil was found wet, after: ${trail.join("; ")}`);
      if (after < before - allowed - 0.5) {
        failures.push(`walk ${walk}: what is short dropped from ${before.toFixed(1)} to ${after.toFixed(1)} mm (allowed ${allowed.toFixed(1)}) after: ${trail.join("; ")}\n  on ${today()}, ${what}, ${state}; the record was ${JSON.stringify(l)} and is ${await stored()}`);
        break;
      }
      await remember();
    }
  }
} finally {
  await finished(chrome);
  server.close();
}

console.log("checked with water short:", JSON.stringify(Object.fromEntries(checked)));
// An act that is seldom checked proves nothing.
for (const [act, n] of checked) if (scripted && (asksSince || !SINCE_ACTS.includes(act)) && n < LEAST) failures.push(`${act} was checked with water short ${n} times, fewer than ${LEAST}`);
for (const f of failures) console.error(f);
console.log(`walks that failed: ${new Set(failures.map((f) => /^walk (\d+)/.exec(f)?.[1]).filter((w) => w !== undefined)).size} of ${walks}`);
if (failures.length) process.exit(1);
console.log("debt: what is short never dropped");
