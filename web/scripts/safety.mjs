// The words in safety.json protect people. This opens the built page in Chromium, on a phone and
// on a desktop, in both languages, and fails when one of them is missing, cannot be seen, or sits
// below the thing it warns about. Run `npm run build` first.
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { runCardAttacks } from "./card-attacks.mjs";
import { findBrowser } from "./browser.mjs";
import { note } from "./gate.mjs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { finished, launch } from "./cleanup.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const warnings = JSON.parse(readFileSync(join(root, "safety.json"), "utf8"));
const chromium = findBrowser();
// Never skip: a check that does not run protects nothing.
if (!chromium) throw new Error("no Chromium found; set CHROME");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
// Served as GitHub Pages will: under the repository's name, and kept by the browser for ten
// minutes. Anything asked outside that path is not found.
const BASE = "/riegocero/";
/** Stands for a new publication: it is written into the page and the offline worker. */
let release = 1;
/** The terrain file is not found. */
let noData = false;
const server = createServer((request, response) => {
  const asked = new URL(request.url, "http://x").pathname;
  if (!asked.startsWith(BASE)) return response.writeHead(404).end();
  const path = normalize(asked.slice(BASE.length - 1));
  const file = join(root, "dist", path === "/" ? "index.html" : path);
  if (noData && file.endsWith("dem.bin")) return response.writeHead(404).end();
  if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  let body = readFileSync(file);
  if (file.endsWith("index.html")) body = String(body).replace("<head>", `<head><meta name="release" content="${release}">`);
  if (file.endsWith("sw.js")) body = `${body}\n// release ${release}\n`;
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}${BASE}`;

/** A forecast for today, so that the test needs no network and always has figures. */
function forecast(rain) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
  const values = { temperature_2m_min: [rain ? 8 : 14, "°C"], temperature_2m_max: [rain ? 17 : 29, "°C"], dew_point_2m_mean: [rain ? 6 : 12, "°C"], wind_speed_10m_mean: [2, "m/s"], shortwave_radiation_sum: [30, "MJ/m²"], precipitation_sum: [rain ? 60 : 0, "mm"], precipitation_probability_max: [rain ? 100 : 0, "%"] };
  const answer = { daily_units: {}, daily: { time: [today] } };
  for (const [name, [v, unit]] of Object.entries(values)) {
    answer.daily[name] = [v];
    answer.daily_units[name] = unit;
  }
  return Buffer.from(JSON.stringify(answer)).toString("base64");
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "safety-"));
const chrome = launch(chromium, ["--headless=new", "--disable-gpu", "--ozone-platform=headless", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], profile, { stdio: "ignore" });
const failures = [];
let checked = 0;
let current = "es";
let raining = false;
/** Requests the page made to the photo provider. */
let asked = 0;
let attackForecast;
/** The forecast service answers with an error. */
let down = false;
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
  /** One connection to one tab. */
  const connect = async (address) => {
    const ws = new WebSocket(address);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        pending.set(++id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
        setTimeout(() => reject(new Error(`${method} did not answer: ${String(params.expression ?? params.url ?? "").slice(0, 120)}`)), 60_000).unref();
      });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) pending.get(m.id)?.(m.result);
      else if (m.method === "Fetch.requestPaused" && m.params.request.url.includes("eox.at")) {
        // Counted and refused: the test never reaches the provider.
        asked++;
        send("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "Failed" });
      } else if (m.method === "Fetch.requestPaused") {
        send("Fetch.fulfillRequest", {
          requestId: m.params.requestId,
          responseCode: down ? 503 : 200,
          responseHeaders: [{ name: "access-control-allow-origin", value: "*" }, { name: "content-type", value: "application/json" }],
          body: attackForecast
            ? Buffer.from(JSON.stringify(attackForecast(new URL(m.params.request.url)))).toString("base64")
            : forecast(raining),
        });
      }
    };
    // A script that fails inside the page fails the check: `undefined` would read as "nothing wrong".
    const run = async (expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw Object.assign(new Error(`a script failed in the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`), { inPage: true });
      return result.value;
    };
    const until = async (expression, what) => {
      let last = "";
      for (let i = 0; i < 300; i++) {
        // While the page loads the question itself may fail: that is "not yet".
        const yes = await run(expression).catch((e) => {
          if (!e.inPage) throw e;
          last = `; last error: ${e.message}`;
        });
        if (yes) return;
        await wait(100);
      }
      throw new Error(`the page never showed ${what}; it says: ${await run("document.querySelector('.today')?.innerText.slice(0, 600)")}${last}`);
    };
    return { ws, send, run, until };
  };
  const { ws, send, run, until } = await connect(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
  /** A tab of its own beside the first: same storage, another session. */
  const tab = async () => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank", newWindow: true });
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const other = await connect(list.find((p) => p.id === targetId).webSocketDebuggerUrl);
    await other.send("Fetch.enable", { patterns: [{ urlPattern: "*api.open-meteo.com*" }, { urlPattern: "*eox.at*" }] });
    await other.send("Network.enable");
    await other.send("Network.setBypassServiceWorker", { bypass: true });
    return { ...other, close: () => send("Target.closeTarget", { targetId }) };
  };
  // Page.navigate answers before the new page is there; a marker tells the old one apart.
  const open = async () => {
    await run("window.__old = true");
    await send("Page.navigate", { url });
    await until("!window.__old && document.readyState === 'complete'", "a new page");
  };
  await send("Fetch.enable", { patterns: [{ urlPattern: "*api.open-meteo.com*" }, { urlPattern: "*eox.at*" }] });
  await send("Network.enable");
  await send("Page.enable");
  // Scripts broken on purpose: if one passes, nothing below can be believed.
  for (const broken of ["document.querySelector('#no-such').textContent", "Promise.reject(new Error('on purpose'))"]) {
    if (await run(broken).then(() => true, () => false)) throw new Error(`a script that fails in the page passed: ${broken}`);
  }
  await send("Network.setBypassServiceWorker", { bypass: true });

  const answers = (drippers, litres, comuna = 'Ovalle', crop = 'citrus') =>
    `(()=>{const set=(i,v)=>{document.querySelector('#quick-'+i).value=v};const c=document.querySelector('#quick-comuna');set('comuna',[...c.options].find(o=>o.text==='${comuna}').value);set('crop','${crop}');set('stage','mid');set('drippers','${drippers}');set('litres','${litres}');set('plant','4');set('row','6');set('since','1');document.querySelector('.quick button[type=submit]').click()})()`;
  /** The reader's card to water, left unanswered and made `ago` days old. */
  const dated = async (ago) => {
    await scenes.quick();
    await run(`(()=>{const l=JSON.parse(localStorage.getItem('ledger:quick'));for(const e of l.log)e.date=new Date(Date.parse(e.date)-${ago}*86400000).toISOString().slice(0,10);localStorage.setItem('ledger:quick',JSON.stringify(l));for(const k of Object.keys(localStorage))if(k.startsWith('forecast:'))localStorage.removeItem(k)})()`);
    await open();
  };
  /** Moves the saved days `days` later, as a phone whose clock went back sees them. */
  const shiftRecord = (days) =>
    `(()=>{const l=JSON.parse(localStorage.getItem('ledger:quick'));for(const e of l.log)e.date=new Date(Date.parse(e.date)+(${days})*86400000).toISOString().slice(0,10);localStorage.setItem('ledger:quick',JSON.stringify(l));for(const k of Object.keys(localStorage))if(k.startsWith('forecast:'))localStorage.removeItem(k)})()`;
  const scenes = {
    example: async () => {
      await until("!!document.querySelector('.today .minutes') && !!document.querySelector('.night-side')", "the example figure and night");
    },
    quick: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(8, 4));
      await until("!!document.querySelector('.today .minutes') && !!localStorage.getItem('ledger:quick') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "the reader's figure");
    },
    "too-small": async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(1, 2));
      await until("!!localStorage.getItem('ledger:quick') && !!document.querySelector('.today .card .frost')", "the card with no figure");
    },
    wait: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(8, 4));
      await until("!!document.querySelector('.today .minutes') && !!localStorage.getItem('ledger:quick') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "the figure for tomorrow");
    },
    unanswered: async () => {
      await dated(1);
      await until("document.querySelectorAll('.ask-days button').length === 3", "the three answers");
      if (await run("!!document.querySelector('.today .minutes')")) throw new Error("a figure over an unanswered card");
      if (!(await run("document.querySelector('.ask-days').getBoundingClientRect().bottom < document.querySelector('.soil-check').getBoundingClientRect().top"))) throw new Error("the question is not under its warning");
    },
    gap: async () => {
      await dated(5);
      await until("!!document.querySelector('#today-days')", "the question about the days gone");
      if (await run("!!document.querySelector('.today .minutes')")) throw new Error("a figure over days never told");
    },
    blocked: async () => {
      // Every access to storage throws, as with cookies blocked. The page must do the same things.
      const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", {
        source: "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })",
      });
      try {
        await open();
        await until("!!document.querySelector('#quick-comuna')", "the short form without storage");
        if (!(await run("(()=>{try{localStorage.length;return false}catch{return true}})()"))) throw new Error("storage was not blocked");
        // The browser's language decides; the button still changes it.
        if (!(await run(`document.documentElement.lang.startsWith('${current}')`))) await run("document.querySelector('header button').click()");
        await run(answers(8, 4));
        await until("!!document.querySelector('.today .minutes') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "a figure without storage");
        await run("document.querySelector('header button').click(); document.querySelector('header button').click()");
        await until("document.querySelector('.today .card').textContent.includes('· Ovalle')", "the figure after changing language twice");
      } finally {
        await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
      }
    },
    draw: async () => {
      await until("!!document.querySelector('.wizard button')", "the way into drawing");
      asked = 0;
      await run("document.querySelector('.wizard button').click()");
      await until("!!document.querySelector('.wizard canvas') && !!document.querySelector('.wizard .photo')", "the drawing");
      await wait(800);
      if (asked) throw new Error(`the photo provider was asked ${asked} times before any tap`);
    },
    down: async () => {
      // The last forecast arrived three days ago and the service fails today.
      // Wait for the first forecast of this page, or it would arrive over what is set below.
      await until("!!document.querySelector('.today .minutes')", "the first figure");
      down = true;
      try {
        await run("(()=>{const day=(ago)=>new Date(Date.now()-ago*86400000).toLocaleDateString('en-CA',{timeZone:'America/Santiago'});localStorage.setItem('outage',JSON.stringify({ok:day(3),first:day(2),last:day(1)}));for(const k of Object.keys(localStorage))if(k.startsWith('forecast:'))localStorage.removeItem(k)})()");
        await open();
        await until("/pronóstico nuevo desde|no new forecast since/.test(document.querySelector('.today')?.textContent ?? '')", "since when there is no forecast");
        if (await run("!!document.querySelector('.today .minutes')")) throw new Error("a figure without a forecast");
      } finally {
        down = false;
      }
    },
    turns: async () => {
      await scenes.quick();
      await run("document.querySelector('.today .turns-ask button').click()");
      await until("!!document.querySelector('#turns-days')", "the days between turns");
      await run("(()=>{document.querySelector('#turns-days').value='30';document.querySelector('.turns-every button').click()})()");
      await until("!!document.querySelector('.today .card .minutes') && !!document.querySelector('.today details .turns-every')", "the card of someone on turns");
    },
    corrected: async () => {
      await scenes.quick();
      // The record is 30 mm short; the reader then says they watered yesterday.
      await run("(()=>{const l=JSON.parse(localStorage.getItem('ledger:quick'));l.owed0_mm=30;localStorage.setItem('ledger:quick',JSON.stringify(l))})()");
      await open();
      await until("!!document.querySelector('#today-days')", "the correction");
      await run("(()=>{document.querySelector('#today-days').value='1';document.querySelector('#today-rain').value='0';document.querySelector('#today-days').form.requestSubmit()})()");
      await until("/lo que faltaba|what was missing/.test(document.querySelector('.today .card')?.textContent ?? '') && JSON.parse(localStorage.getItem('ledger:quick')).owed0_mm >= 29", "the card that keeps what was short");
    },
    "corrected-wet": async () => {
      const owed0 = "JSON.parse(localStorage.getItem('ledger:quick')).owed0_mm";
      const said = "JSON.parse(localStorage.getItem('ledger:quick')).log.at(-1).said_net_mm";
      const press = (i) => run(`[...document.querySelectorAll('.today .card .did button')][${i}].click()`);
      await scenes.corrected();
      // Unanswered, and after a reload: nothing is forgiven.
      await open();
      await until(`document.querySelectorAll('.today .card .did button').length === 2 && ${owed0} >= 29`, "the question, still owing");
      const owing = await run(said);
      await press(1);
      if (!(await run(`${owed0} >= 29 && ${said} === ${owing}`))) throw new Error("«no» forgave water");
      await open();
      await until("document.querySelectorAll('.today .card .did button').length === 2", "the question again");
      await press(0);
      await until(`${owed0} === 0 && ${said} < ${owing} && !document.querySelector('.today .card .did') && !!document.querySelector('.today .card .minutes')`, "the day's use once the soil is wet");
    },
    furrow: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      const irrigation = { crop: "citrus", stage: "mid", system: "furrow", litres_per_hour: null, emitter_spacing_m: null, line_spacing_m: null, mm_per_hour: 10, soil: null, days_since_irrigation: 3, rain_mm: 0 };
      await run(`localStorage.setItem('plot:talhuen-2026-06-29', JSON.stringify(${JSON.stringify({ corners: [[60, 60], [70, 60], [70, 70]], irrigation })}))`);
      await open();
      // A saved plot has no forecast until it is asked for again.
      await until("!!document.querySelector('#today-days')", "the form to ask for the plot");
      await run("(()=>{document.querySelector('#today-days').value='3';document.querySelector('#today-rain').value='0';document.querySelector('#today-days').form.requestSubmit()})()");
      await until("!!document.querySelector('.today .card .minutes') && document.querySelector('.today .card').textContent.includes('45')", "the furrow card");
    },
    "clock-back": async () => {
      await scenes.quick();
      // A flat battery: the saved days are now a month ahead of the phone.
      await run(shiftRecord(30));
      await open();
      await until("/(todavía no llega|has not come yet)/i.test(document.querySelector('.today')?.textContent ?? '')", "the word about the date");
      // No figure, and nothing to answer that would write over the saved days.
      if (await run("!!document.querySelector('.today .minutes, #today-days, .today .quick, .today .did')")) throw new Error("a figure or a form with the clock back");
    },
    "clock-year-ahead": async () => {
      await scenes.quick();
      // The card was saved with the date a year ahead; the phone is right now.
      await run(shiftRecord(365));
      await open();
      await until("/(todavía no llega|has not come yet)/i.test(document.querySelector('.today')?.textContent ?? '')", "the word about the date");
      // The list of comunas may not have come: the way out is there all the same.
      const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", { source: "(()=>{const f=window.fetch;window.fetch=(u,...r)=>String(u).includes('comunas.json')?Promise.reject(new Error('no list')):f(u,...r)})()" });
      try {
        await open();
        await until("/(todavía no llega|has not come yet)/i.test(document.querySelector('.today')?.textContent ?? '')", "the word about the date, without the list");
        if (!(await run("(()=>{const t=document.querySelector('.today .card').textContent.match(/«(.*?)»/)?.[1];return [...document.querySelectorAll('.today button')].some((x)=>x.textContent===t)})()"))) throw new Error("without the list of comunas the button the text names is not there");
      } finally {
        await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
      }
      await open();
      await until("/(todavía no llega|has not come yet)/i.test(document.querySelector('.today')?.textContent ?? '')", "the word about the date again");
      // The way out is the button the text names, by its own words.
      const named = await run("(()=>{const t=document.querySelector('.today .card').textContent.match(/«(.*?)»/)?.[1];const b=[...document.querySelectorAll('.today button')].find((x)=>x.textContent===t);b?.click();return !!b})()");
      if (!named) throw new Error("the button the text names is not there");
      await until("!!document.querySelector('#quick-comuna') && !localStorage.getItem('ledger:quick')", "the short form again");
      const lost = "/(cuánta agua faltaba|how much water was missing)/.test(document.querySelector('.today')?.textContent ?? '')";
      // Said at once, with the hand test, before any answer or forecast.
      await until(`${lost} && !!document.querySelector('.today .soil-check')`, "what was lost, as soon as it is deleted");
      // Another comuna is another orchard: its count was not the one deleted.
      await run(answers(8, 4, "Temuco"));
      await until("/· Temuco/.test(document.querySelector('.today .card')?.textContent ?? '') && !!localStorage.getItem('ledger:quick')", "the card of the other orchard");
      if (await run(lost)) throw new Error("the other orchard was told its count was deleted");
      // Back to the first one with no signal: the word comes all the same.
      await until("!!document.querySelector('#quick-comuna')", "the form to change the answers");
      down = true;
      try {
        await run(answers(8, 4));
        await until(`${lost} && !document.querySelector('.today .minutes')`, "what was lost, without signal");
      } finally {
        down = false;
      }
      await open();
      await until("/(cuánta agua faltaba|how much water was missing)/.test(document.querySelector('.today .card')?.textContent ?? '')", "what is not known any more");
      if (await run("!!document.querySelector('.today .minutes, #today-days')")) throw new Error("hours, or a way to them, with what was short unknown");
    },
    "clock-right-again": async () => {
      await scenes.quick();
      const before = await run("localStorage.getItem('ledger:quick')");
      await run(shiftRecord(1));
      await open();
      await until("!!document.querySelector('.today')", "the page a day back");
      await run(shiftRecord(-1));
      await open();
      await until("!!document.querySelector('.today .card .minutes')", "the figure once the date is right");
      const after = await run("localStorage.getItem('ledger:quick')");
      if (after !== before) throw new Error(`the record changed over a clock set back: ${before} -> ${after}`);
    },
    outside: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(8, 4, "Temuco"));
      await until("!!localStorage.getItem('ledger:quick') && !!document.querySelector('.today .card .minutes, .today .card .frost')", "a card outside the reviewed zone");
    },
    avocado: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(20, 4, "Ovalle", "avocado"));
      await until("!!localStorage.getItem('ledger:quick') && document.querySelector('.today .card').textContent.includes('· Ovalle') && !!document.querySelector('.today .minutes')", "the avocado card");
    },
    grape: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(20, 4, "Ovalle", "table_grape"));
      await until("!!localStorage.getItem('ledger:quick') && document.querySelector('.today .card').textContent.includes('· Ovalle') && !!document.querySelector('.today .minutes')", "the table grape card");
    },
    walnut: async () => {
      await until("!!document.querySelector('#quick-comuna')", "the short form");
      await run(answers(20, 4, "Ovalle", "walnut"));
      await until("!!localStorage.getItem('ledger:quick') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "the walnut card");
    },
  };

  if (process.argv.includes("--card-attacks")) {
    // The browser starts on about:blank, which has no storage for the first case to clear.
    await open();
    const result = await runCardAttacks({
      send, run, until, open,
      interceptForecast: (handler) => { attackForecast = handler; },
    });
    checked += result.checked;
    failures.push(...result.failures);
    // Their forecast is dated to a fixed day: left in place, what follows fails on any other date.
    attackForecast = undefined;
  } else for (const lang of ["es", "en"]) {
    current = lang;
    for (const [screen, width, height] of [["phone", 360, 740], ["desktop", 1280, 900]]) {
      for (const [scene, reach] of Object.entries(scenes)) {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
        await send("Page.bringToFront");
        raining = scene.startsWith("wait");
        await open();
        await run(`localStorage.clear(); localStorage.setItem('lang', '${lang}')`);
        await open();
        await until(`document.documentElement.lang.startsWith('${lang}') && !!document.querySelector('.today')`, "today");
        await reach().catch((e) => { throw new Error(`[${lang} ${screen} ${scene}] ${e.message}`) });
        const words = await run("document.querySelector('#app').textContent");
        if (/sin abrir esta página|without opening this page/.test(words)) failures.push(`the page claims it was not opened [${lang}, ${screen}, ${scene}]`);
        for (const w of warnings.filter((w) => w.scenes.includes(scene))) {
          checked++;
          const found = await run(`(()=>{
            const w = ${JSON.stringify(w)};
            const text = w[${JSON.stringify(lang)}];
            const seen = (e) => {
              const r = e.getBoundingClientRect(), s = getComputedStyle(e);
              return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 1 && r.height > 1
                && r.left >= -1 && r.right <= innerWidth + 1 && parseFloat(s.fontSize) >= 11 && s.color !== 'rgba(0, 0, 0, 0)';
            };
            // The smallest elements that hold the whole text.
            const holding = [...document.querySelectorAll('#app *')].filter((e) => e.textContent.includes(text)
              && ![...e.children].some((c) => c.textContent.includes(text)));
            if (!holding.length) return 'is missing';
            let shown = holding.filter(seen);
            if (!shown.length) return 'cannot be seen';
            if (w.href) shown = shown.filter((e) => e.closest('a')?.href.endsWith(w.href) || [...(e.closest('p')?.querySelectorAll('a') ?? [])].some((a) => a.href.endsWith(w.href) && seen(a)));
            if (!shown.length) return 'lacks its link to ' + w.href;
            if (w.before) {
              const target = document.querySelector(w.before);
              if (!target) return 'has nothing to stand before: no ' + w.before;
              const top = target.getBoundingClientRect().top;
              if (!shown.some((e) => e.getBoundingClientRect().top < top)) return 'sits below ' + w.before;
            }
            return '';
          })()`);
          if (found !== "") failures.push(`${w.id}: ${found ?? "could not be checked"} [${lang}, ${screen}, ${scene}]`);
        }
      }
    }
  }
  // Only the tap asks for the photo, and its credit appears with it.
  await open();
  await scenes.draw();
  await run("document.querySelector('.wizard .photo').click()");
  for (let i = 0; i < 50 && !asked; i++) await wait(100);
  checked++;
  if (!asked) failures.push("the photo was not asked for after the tap");
  checked++;
  if (!(await run(`[...document.querySelectorAll('.wizard a')].some((a) => a.href === "https://creativecommons.org/licenses/by/4.0/")`))) failures.push("the photo has no licence beside it");
  // The protocol the card links to is there, with its reasons to stop.
  await send("Page.navigate", { url: url + "prueba-en-campo.html" });
  await until("!!document.querySelector('h1') && document.body.textContent.includes('Cuándo detenerla')", "the field protocol");
  checked++;
  if (!(await run("document.querySelectorAll('li').length > 8 && !!document.querySelector('table') && !document.body.textContent.includes('**')"))) failures.push("the field protocol is not laid out");
  // It is read on a phone in the field: nothing pushes the page sideways on a small one.
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 640, deviceScaleFactor: 1, mobile: false });
  checked++;
  const wide = await run("document.documentElement.scrollWidth - innerWidth");
  if (wide > 0) failures.push(`the field protocol is ${wide} px wider than a 320 px phone`);
  await send("Emulation.clearDeviceMetricsOverride");
  // A drawn plot: the map proposes a soil and chooses nothing.
  await open();
  await run("localStorage.clear()");
  await open();
  await scenes.draw();
  await run(`(()=>{const c=document.querySelector('.wizard canvas');const key=(k,n=1)=>{while(n--)c.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}))};key('Enter');key('ArrowRight',4);key('Enter');key('ArrowDown',4);key('Enter');[...document.querySelectorAll('.wizard button')].at(-1).click()})()`);
  // The second step asks the crop; the soil is on the third.
  await until("!!document.querySelector('#plot-crop')", "the crop step");
  await run(`(()=>{const set=(id,v)=>{const e=document.querySelector(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('#plot-crop','citrus');set('#plot-stage','mid');document.querySelector('.wizard form').requestSubmit()})()`);
  await until("!!document.querySelector('#plot-soil') && /propone|suggests/.test(document.querySelector('.wizard').textContent)", "what the soil map says");
  checked++;
  if ((await run("document.querySelector('#plot-soil').value")) !== "") failures.push("the soil map chose a soil by itself");
  // One question per screen, and «next» does not pass an empty one.
  await open();
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  // With the example's figure already there, nothing draws the page again under the answers.
  await until("!!document.querySelector('.quick .field') && !!document.querySelector('.today .minutes')", "the first question");
  const asked1 = "[...document.querySelectorAll('.today .quick .field')].filter((e) => e.checkVisibility()).map((e) => e.querySelector('select, input').id).join()";
  const press = "[...document.querySelectorAll('.quick button')].find((b) => b.textContent === 'Siguiente').click()";
  checked++;
  await run(press);
  if ((await run(asked1)) !== "quick-comuna") failures.push(`one question per screen: ${await run(asked1)}`);
  await run(`(()=>{const c=document.querySelector('#quick-comuna');c.value=[...c.options].find((o)=>o.text==='Ovalle').value;c.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await run(press);
  if ((await run(asked1)) !== "quick-crop") failures.push(`the second question: ${await run(asked1)}`);
  // The first question has one way to choose, the whole list under it, and its button in sight.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
  await open();
  await until("!!document.querySelector('#quick-search') && !!document.querySelector('.today .minutes')", "the first screen");
  const fold = await run("(()=>{scrollTo(0,0);const b=[...document.querySelectorAll('.quick button')].find((x) => x.textContent === 'Siguiente').getBoundingClientRect();return [Math.round(b.bottom), innerHeight, document.querySelectorAll('.matches button').length, document.querySelector('#quick-comuna').checkVisibility()]})()");
  checked++;
  if (!(fold[0] <= fold[1] && fold[2] > 300 && !fold[3])) failures.push(`the first question (button's bottom, height, comunas, select shown): ${fold}`);
  await send("Emulation.clearDeviceMetricsOverride");
  // Typing three letters offers the comuna, and tapping it goes on to the next question.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await until("!!document.querySelector('#quick-search') && !!document.querySelector('.today .minutes')", "the comuna search");
  // With several matches the keyboard's search key chooses none: it goes to the list.
  await run("(()=>{const s=document.querySelector('#quick-search');s.value='san';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()");
  checked++;
  const after = await run("[document.querySelector('#quick-comuna').value, !!document.activeElement.closest('.matches')]");
  if (after[0] !== "" || !after[1]) failures.push(`the search key with several matches: ${after}`);
  await run("(()=>{const s=document.querySelector('#quick-search');s.value='ova';s.dispatchEvent(new Event('input',{bubbles:true}))})()");
  checked++;
  await run("[...document.querySelectorAll('.matches button')].find((b) => b.textContent.startsWith('Ovalle'))?.click()");
  if ((await run(asked1)) !== "quick-crop") failures.push(`after picking a comuna by typing: ${await run(asked1)}`);
  // With comuna and crop there is already a first idea, which says it is not yet how much to water.
  await run("(()=>{const c=document.querySelector('#quick-crop');c.value='citrus';c.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await run(press);
  await until("/no es cuánto regar/.test(document.querySelector('.idea p:first-child')?.textContent ?? '')", "the first idea after two answers");
  checked++;
  if (!(await run("/entre \\d+(,\\d)? y \\d+(,\\d)? litros/.test(document.querySelector('.idea').textContent)"))) failures.push(`the first idea: ${await run("document.querySelector('.idea').textContent")}`);
  // With the script off the page still says what it is for, the hand test and where frost is told.
  await send("Emulation.setScriptExecutionDisabled", { value: true });
  await send("Page.navigate", { url });
  await wait(1500);
  const bare = await run("document.body.innerText");
  checked++;
  if (!/toca regar/.test(bare) || !/Monitor de Heladas/.test(bare) || /^English$/m.test(bare)) failures.push(`without the script: ${bare.slice(0, 200)}`);
  await send("Emulation.setScriptExecutionDisabled", { value: false });
  await open();
  // The message to WhatsApp carries the figure and no place.
  await scenes.quick();
  const message = await run("decodeURIComponent(document.querySelector('.today .card a.as-button')?.href ?? '')");
  checked++;
  if (!/\nv \d{4}-\d\d-\d\d [0-9a-f]{7}\n/.test(message) || !message.startsWith("https://wa.me/?text=") || !/\d+(,\d+)? (h|min)/.test(message) || !message.includes("revisa la humedad") || /Ovalle|-3\d\.\d|-7\d\.\d/.test(message)) failures.push(`the WhatsApp message: ${message}`);
  // Opened again, the reader's figure is on the screen without looking for it.
  await open();
  await until("!!document.querySelector('.today .minutes') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "the card opened again");
  await wait(300);
  const figure = await run("(()=>{const r=document.querySelector('.today .card .minutes').getBoundingClientRect();return [Math.round(r.top), Math.round(r.bottom), innerHeight]})()");
  checked++;
  if (!(figure[0] >= 0 && figure[1] <= figure[2])) failures.push(`opened again, the figure is off the screen: ${figure}`);
  // What «copy» puts on the clipboard asks to look at the soil too, in both languages.
  for (const [code, line] of [["es", "Antes de regar, revisa la humedad de la tierra."], ["en", "Check the soil moisture before you water."]]) {
    await run(`localStorage.setItem('lang', '${code}')`);
    await open();
    await until("!!document.querySelector('.today .minutes') && document.querySelector('.today .card').textContent.includes('· Ovalle')", `the card to copy (${code})`);
    const copied = await run("new Promise((done) => { navigator.clipboard.writeText = async (text) => done(text); document.querySelector('.today .card .buttons button:nth-of-type(2)').click(); })");
    checked++;
    checked++;
    if (!/\d\d:\d\d/.test(copied ?? "")) failures.push(`the copied message has no start time [${code}]: ${copied}`);
    if (!copied?.endsWith(line) || !/\nv \d{4}-\d\d-\d\d [0-9a-f]{7}\n/.test(copied)) failures.push(`the copied message [${code}]: ${copied}`);
  }
  await run("localStorage.setItem('lang', 'es')");
  // «Print the card» leaves the card on paper, with its figure and what says to water.
  await open();
  await until("!!document.querySelector('.today .minutes') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "the card to print");
  await send("Emulation.setEmulatedMedia", { media: "print" });
  const paper = await run(`(()=>{let seen;window.print=()=>{const box=document.querySelector('.card.printing');const see=(q)=>{const e=box.querySelector(q);return !!e&&e.checkVisibility()};seen=['.minutes','.soil-check figcaption','.print-only'].filter((q)=>!see(q))};document.querySelector('.today .card .buttons button').click();return seen})()`);
  checked++;
  if (!paper || paper.length) failures.push(`the printed card lacks: ${paper}`);
  // Every word on the sheet is 12 points (16px) or more, and the card fits one A4.
  await run("window.print=()=>{};document.body.classList.add('print-one');document.querySelector('.today .card').classList.add('printing')");
  const small = await run(`(()=>{const out=[];const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);for(let n;(n=walk.nextNode());){const e=n.parentElement;if(!n.textContent.trim()||!e.checkVisibility()||e.closest('script'))continue;const px=parseFloat(getComputedStyle(e).fontSize);if(px<16)out.push(px+'px '+n.textContent.trim().slice(0,40))}return out.slice(0,5).join(' | ')})()`);
  checked++;
  if (small) failures.push(`printed under 12 points: ${small}`);
  // A4 is 11.69 inches high. The letters of another computer take a little more: a card that just fits here is two sheets there.
  const { data } = await send("Page.printToPDF", { paperWidth: 8.27, paperHeight: 11.3 });
  const sheets = (Buffer.from(data, "base64").toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  checked++;
  if (sheets !== 1) failures.push(`the printed card takes ${sheets} sheets`);
  await run("document.body.classList.remove('print-one');document.querySelector('.today .card').classList.remove('printing')");
  await send("Emulation.setEmulatedMedia", { media: "" });
  // With the count deleted, the paper says there are no hours and how to check the soil: the whole page, or one card.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await until("!!document.querySelector('.today .minutes')", "the example's minutes");
  const chile = await run("[new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date())][0]");
  await run(`localStorage.setItem('owed-lost', JSON.stringify(['${chile}', null]))`);
  await open();
  await until("!!document.querySelector('.today .minutes') && document.querySelector('.today').textContent.includes('hoy no te damos horas')", "the notice of a deleted count");
  await send("Emulation.setEmulatedMedia", { media: "print" });
  const lost = await run(`(()=>{const missing=()=>{const words=[...document.querySelectorAll('.today p, .today figcaption')].filter((e)=>!e.closest('.card')&&e.checkVisibility()).map((e)=>e.textContent).join(' ');return ['hoy no te damos horas','toca regar','Tiene agua solo si'].filter((w)=>!words.includes(w))};const all=missing();let one;window.print=()=>{one=missing()};document.querySelector('.today .card .buttons button').click();return [...all,...(one??['no print button'])]})()`);
  checked++;
  if (lost.length) failures.push(`printed after deleting the count, the page lacks: ${lost.join(' | ')}`);
  await send("Emulation.setEmulatedMedia", { media: "" });
  // Another orchard near the one whose count was deleted: no hours until the person says it is another.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await scenes.quick();
  await run(`localStorage.setItem('owed-lost', JSON.stringify(['${chile}', null]))`);
  await open();
  await until("document.querySelector('.today').textContent.includes('hoy no te damos horas') && !document.querySelector('.today .minutes')", "the orchard with its hours held back");
  // The word is given in a second tab: the first one may still show the orchard whose count was deleted.
  const second = await tab();
  const heldBack = "document.querySelector('.today')?.textContent.includes('hoy no te damos horas') && !document.querySelector('.today .minutes')";
  const given = "!!document.querySelector('.today .minutes') && !document.querySelector('.today').textContent.includes('hoy no te damos horas')";
  await second.send("Page.navigate", { url });
  await second.until(heldBack, "the second tab with its hours held back");
  await second.run("[...document.querySelectorAll('.today button')].find((b)=>b.textContent==='Este es otro huerto').click()");
  await second.until(given, "the other orchard's hours");
  checked++;
  await run("document.querySelector('header button').click(); document.querySelector('header button').click()");
  checked++;
  if (!(await run(heldBack))) failures.push("another tab's «this is another orchard» gave this one its hours");
  // Neighbours share a comuna and even a map cell: filled in again, it may be the first one, so it is asked again.
  await run(answers(8, 4));
  await until("document.querySelector('.today').textContent.includes('hoy no te damos horas') && !document.querySelector('.today .minutes')", "the hours held back again for an orchard filled in anew");
  checked++;
  // What was filled in there may be the first orchard: the second tab, loaded again, asks again.
  await second.run("window.__old = true");
  await second.send("Page.reload");
  await second.until(`!window.__old && ${heldBack}`, "the second tab asking again after the orchard was filled in anew");
  checked++;
  await second.close();
  // The script may never arrive: the numbers are there without it.
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Network.setBlockedURLs", { urls: ["*/assets/*.js"] });
  await open();
  const noApp = await run("[!document.querySelector('.today'), ...['a[href=\"tel:131\"]','a[href=\"tel:132\"]'].map((q)=>!!document.querySelector(q)?.checkVisibility())]");
  checked++;
  if (noApp.some((ok) => !ok)) failures.push(`without its script the page [no app, 131, 132]: ${noApp}`);
  const unsaid = await run(`${JSON.stringify(["riegocero no avisa de heladas", "riegocero does not issue frost warnings", "revisa hoy y mañana", "check both dates"])}.filter((s)=>!document.body.innerText.includes(s))`);
  checked++;
  if (unsaid.length) failures.push(`without its script the page does not say: ${unsaid}`);
  await send("Network.setBlockedURLs", { urls: [] });
  await send("Network.setCacheDisabled", { cacheDisabled: false });
  // The page's data may not arrive: what protects people stays.
  noData = true;
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await run("localStorage.clear()");
  for (const [code, sorry] of [["es", "No se pudo cargar"], ["en", "Could not load"]]) {
    await run(`localStorage.setItem('lang', '${code}')`);
    await open();
    await until(`document.body.innerText.includes('${sorry}')`, "that it could not load");
    const left = await run("['a[href*=vistaMonitordeHeladas]','a[href=\"tel:131\"]','a[href=\"tel:132\"]'].filter((q)=>!document.querySelector(q)?.checkVisibility())");
    checked++;
    if (left.length) failures.push(`when the data does not load the page loses [${code}]: ${left}`);
    // Asking for the other language keeps saying it, with the same links.
    const turned = await run(`(()=>{[...document.querySelectorAll('button')].find((b)=>/^(English|Español)$/.test(b.textContent)).click();return ['a[href*=vistaMonitordeHeladas]','a[href="tel:131"]','a[href="tel:132"]'].filter((q)=>!document.querySelector(q)?.checkVisibility()).concat(document.body.innerText.includes(${JSON.stringify(code === "es" ? "Could not load" : "No se pudo cargar")})?[]:['that it could not load'])})()`);
    checked++;
    if (turned.length) failures.push(`after changing language with no data the page loses [from ${code}]: ${turned}`);
  }
  noData = false;
  await send("Network.setCacheDisabled", { cacheDisabled: false });
  // Told to wait: what is copied and what is sent carry the word to whoever is on a turn.
  raining = true;
  for (const [said, told] of [[null, true], ["yes", true], ["no", false]]) {
    await run(`localStorage.clear(); localStorage.setItem('lang', 'es')${said ? `; localStorage.setItem('turns', '${said}')` : ""}`);
    await open();
    await scenes.wait();
    const gone = await run("new Promise((done) => { const sent = document.querySelector('.today .card .buttons a').href; navigator.clipboard.writeText = async (text) => done([text, decodeURIComponent(sent)]); document.querySelector('.today .card .buttons button:nth-of-type(2)').click(); })");
    const card = await run("document.querySelector('.today .card').textContent");
    checked++;
    if ([...gone, card].some((text) => text.includes("no lo pierdas por una lluvia pronosticada") !== told)) failures.push(`a turn and a forecast rain, turns=${said}: ${gone[0]}`);
  }
  // Today's figure stands beside that word, and travels with it.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await scenes.wait();
  const both = await run("new Promise((done) => { navigator.clipboard.writeText = async (text) => done([document.querySelector('.today .card').textContent, text]); document.querySelector('.today .card .buttons button:nth-of-type(2)').click(); })");
  checked++;
  if (!both.every((text) => /Si riegas hoy: \d+ riegos? de /.test(text))) failures.push(`no figure for whoever waters today: ${both[1]}`);
  // The next day it is asked whether they watered all the same, with the card already in sight.
  raining = false;
  for (const [i, said] of [[0, "yes"], [1, "no"], [2, "unknown"]]) {
    await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
    raining = true;
    await open();
    await scenes.wait();
    raining = false;
    await run(shiftRecord(-1));
    await open();
    const asked = "[...document.querySelectorAll('.today .did')].find((e) => e.textContent.includes('¿Regaste igual?'))";
    await until(`!!(${asked}) && !!document.querySelector('.today .card .minutes')`, "the card and the question about the day it said to wait");
    await run(`(${asked}).querySelectorAll('button')[${i}].click()`);
    await until(`JSON.parse(localStorage.getItem('ledger:quick')).log[0].anyway === '${said}' && !!document.querySelector('.today .card .minutes')`, `the answer «${said}» kept`);
    checked++;
  }
  // Outside the reviewed area, what is copied says so too.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await scenes.outside();
  const away = await run("new Promise((done) => { navigator.clipboard.writeText = async (text) => done(text); document.querySelector('.today .card .buttons button:nth-of-type(2)').click(); })");
  checked++;
  if (!/no la hemos revisado/i.test(away ?? "")) failures.push(`the copied message outside the area: ${away}`);
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await scenes.quick();
  // The footer says which version this is, and a report starts with it filled in.
  const foot = await run("[document.querySelector('footer .version')?.textContent, document.querySelector('footer .project a[href*=issues]')?.href]");
  checked++;
  if (!/^Versi[oó]n \d{4}-\d\d-\d\d [0-9a-f]{7}$/.test(foot[0] ?? "") || !/template=(01-aviso|02-report)\.yml&version=\d{4}-\d\d-\d\d%20[0-9a-f]{7}$/.test(foot[1] ?? "")) failures.push(`the footer's version and report link: ${foot}`);
  checked++;
  const heights = await run("[...document.querySelectorAll('footer .project a')].map((a) => a.getBoundingClientRect().height)");
  if (!heights.length || heights.some((h) => h < 44)) failures.push(`links at the foot too small to tap: ${heights}`);
  // Without signal the page and today's card are still there.
  await send("Network.setBypassServiceWorker", { bypass: false });
  await open();
  await run("navigator.serviceWorker.ready.then(() => true)");
  await open();
  await until("!!navigator.serviceWorker.controller", "the offline copy in charge");
  checked++;
  const scope = await run("navigator.serviceWorker.ready.then((r) => r.scope)");
  if (scope !== url) failures.push(`the offline worker's scope is ${scope}`);
  // A new publication replaces the stored one on the first visit with signal, with no help.
  await until("document.querySelector('meta[name=release]')?.content === '1'", "the stored version");
  release = 2;
  await open();
  await until("document.querySelector('meta[name=release]')?.content === '2'", "the new version by itself");
  checked++;
  // Once the reader has touched the page it is not taken from under them: it says so instead.
  await until("!!navigator.serviceWorker.controller && !!document.querySelector('.today .card')", "the new page at work");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Shift" });
  release = 3;
  await run("navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => true)");
  await until("!!document.querySelector('.update button')", "the notice of a new version");
  if ((await run("document.querySelector('meta[name=release]').content")) !== "2") failures.push("a page in use was loaded again by itself");
  // Wherever the reader is on the page, the notice is in sight.
  const seen = await run("(()=>{scrollTo(0, document.body.scrollHeight);const r=document.querySelector('.update').getBoundingClientRect();return [scrollY, r.top, r.bottom, innerHeight]})()");
  checked++;
  if (!(seen[0] > 0 && seen[1] >= 0 && seen[2] <= seen[3])) failures.push(`the notice of a new version is out of sight: ${seen}`);
  // Going to another app must not load the page again: answers half given would be lost.
  await run("window.__kept = true; Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))");
  await wait(1500);
  checked++;
  if (!(await run("window.__kept === true"))) failures.push("leaving the page loaded it again and lost what was typed");
  await run("window.__old = true; document.querySelector('.update button').click()");
  await until("!window.__old && document.querySelector('meta[name=release]')?.content === '3'", "the version asked for");
  checked++;
  await until("!!navigator.serviceWorker.controller", "the offline copy in charge");
  down = true;
  server.close();
  server.closeAllConnections();
  await open();
  await until("!!document.querySelector('.today .minutes') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "today's card without signal");
  checked++;
  ws.close();
} finally {
  await finished(chrome);
  server.close();
}
if (failures.length || !checked) {
  console.error(`safety: ${failures.length} of ${checked} checks failed\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`safety: ${checked} checks passed`);
note(process.argv.includes("--card-attacks") ? "card-attacks" : "safety", checked);
