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
const server = createServer((request, response) => {
  const asked = new URL(request.url, "http://x").pathname;
  if (!asked.startsWith(BASE)) return response.writeHead(404).end();
  const path = normalize(asked.slice(BASE.length - 1));
  const file = join(root, "dist", path === "/" ? "index.html" : path);
  if (!existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  let body = readFileSync(file);
  if (file.endsWith("index.html")) body = String(body).replace("<head>", `<head><meta name="release" content="${release}">`);
  if (file.endsWith("sw.js")) body = `${body}\n// release ${release}\n`;
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}${BASE}`;

/** A forecast for today, so that the test needs no network and always has figures. */
function forecast(rain, fellBefore) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
  const values = { temperature_2m_min: [rain ? 8 : 14, "°C"], temperature_2m_max: [rain ? 17 : 29, "°C"], dew_point_2m_mean: [rain ? 6 : 12, "°C"], wind_speed_10m_mean: [2, "m/s"], shortwave_radiation_sum: [30, "MJ/m²"], precipitation_sum: [rain ? 60 : 0, "mm"], precipitation_probability_max: [rain ? 100 : 0, "%"] };
  const answer = { daily_units: {}, daily: { time: [today] } };
  for (const [name, [v, unit]] of Object.entries(values)) {
    answer.daily[name] = [v];
    answer.daily_units[name] = unit;
  }
  // Six days before, with 30 mm two days ago, for the test of rain the orchard did not get.
  if (fellBefore) {
    const before = [6, 5, 4, 3, 2, 1].map((n) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10));
    answer.daily.time = [...before, today];
    for (const [name, [v]] of Object.entries(values)) answer.daily[name] = [...before.map((_, i) => (name === "precipitation_sum" ? (i === 4 ? 30 : 0) : v)), v];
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
let fellBefore = false;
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
  const ws = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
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
          : forecast(raining, fellBefore),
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
    `(()=>{const set=(i,v)=>{document.querySelector('#quick-'+i).value=v};const c=document.querySelector('#quick-comuna');set('comuna',[...c.options].find(o=>o.text==='${comuna}').value);set('crop','${crop}');set('since','1');set('stage','mid');set('drippers','${drippers}');set('litres','${litres}');set('plant','4');set('row','6');document.querySelector('.quick button[type=submit]').click()})()`;
  /** The reader's card to water, left unanswered and made `ago` days old. */
  const dated = async (ago) => {
    await scenes.quick();
    await run(`(()=>{const l=JSON.parse(localStorage.getItem('ledger:quick'));for(const e of l.log)e.date=new Date(Date.parse(e.date)-${ago}*86400000).toISOString().slice(0,10);localStorage.setItem('ledger:quick',JSON.stringify(l));for(const k of Object.keys(localStorage))if(k.startsWith('forecast:'))localStorage.removeItem(k)})()`);
    await open();
  };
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
  if (!/toca regar/.test(bare) || !/Monitor de heladas/.test(bare) || /^English$/m.test(bare)) failures.push(`without the script: ${bare.slice(0, 200)}`);
  await send("Emulation.setScriptExecutionDisabled", { value: false });
  await open();
  // Without knowing when it was last watered there are no hours, only the hand test and what next.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await until("!!document.querySelector('#quick-since') && !!document.querySelector('.today .minutes')", "the question of the last watering");
  // On to that question, as a reader gets there.
  const onward = "[...document.querySelectorAll('.quick button')].find((b) => b.textContent === 'Siguiente').click()";
  await run("(()=>{const c=document.querySelector('#quick-comuna');c.value=[...c.options].find((o)=>o.text==='Ovalle').value})()");
  await run(onward);
  await run("(()=>{const c=document.querySelector('#quick-crop');c.value='citrus';c.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await run(onward);
  for (const [label, said] of [["No sé", /toca regar.*regaste ayer/s], ["Más de 7 días", /no te damos horas/], ["Hoy", /espera a mañana.*termina de regar/]]) {
    const got = await run(`(()=>{[...document.querySelectorAll('.when button')].find((b) => b.textContent === '${label}').click();const q=document.querySelector('.quick');return [q.querySelector('.hand').textContent, [...q.querySelectorAll('button')].some((b) => /Siguiente|Calcular/.test(b.textContent) && !b.hidden && b.closest('.field') === null && b.parentElement === q)]})()`);
    checked++;
    if (!said.test(got[0]) || got[1]) failures.push(`last watering «${label}»: ${got}`);
  }
  // Three days without water ask for more than one, and the card says how long it has been.
  const hours = [];
  for (const since of [1, 3]) {
    await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
    await open();
    await until("!!document.querySelector('#quick-since') && !!document.querySelector('.today .minutes')", "the form again");
    await run(answers(8, 4).replace("set('since','1')", `set('since','${since}')`));
    await until("!!localStorage.getItem('ledger:quick') && !!document.querySelector('.today .card .minutes') && document.querySelector('.today .card').textContent.includes('· Ovalle')", `the card ${since} days after`);
    hours.push(await run("(()=>{const m=document.querySelector('.today .card .minutes');return [Number(m.querySelector('.lead').textContent.match(/\\d+/)[0]) * parseFloat(m.querySelector('.big').textContent.replace(',','.')), document.querySelector('.today .card').textContent]})()"));
  }
  checked++;
  if (!(hours[1][0] > hours[0][0]) || !hours[1][1].includes("hace 3 días")) failures.push(`three days without water: ${hours[0][0]} then ${hours[1][0]}`);
  // More than a week, however it is said, leaves no hours on the page and gives the true reason.
  const noHours = async (what) => {
    await wait(500);
    const [figure, text] = await run("[!!document.querySelector('.today .minutes'), document.querySelector('.today .card').textContent]");
    checked++;
    if (figure || !/más de 7 días/.test(text) || /Falta el pronóstico/.test(text)) failures.push(`${what}: ${figure} ${text.slice(0, 300)}`);
  };
  const oneDay = "(()=>{const i=document.querySelector('#today-days');i.value='1';document.querySelector('#today-rain').value='0';i.form.querySelector('button[type=submit]').click()})()";
  await dated(20);
  await until("!!document.querySelector('#today-days')", "asked again after twenty days");
  await run("(()=>{const i=document.querySelector('#today-days');i.value='20';document.querySelector('#today-rain').value='0';i.form.querySelector('button[type=submit]').click()})()");
  await noHours("twenty days, over a record");
  await run(oneDay);
  await until("!!document.querySelector('.today .minutes')", "hours again after a day");
  // Correcting a card with its hours takes them away, also after opening the page again.
  await run("document.querySelector('#today-days').closest('details')?.setAttribute('open','')");
  await run("(()=>{const i=document.querySelector('#today-days');i.value='20';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await noHours("twenty typed, no button pressed");
  await run(oneDay);
  await until("!!document.querySelector('.today .minutes')", "hours back after typing");
  await run("document.querySelector('#today-days').closest('details')?.setAttribute('open','')");
  await run("[...document.querySelectorAll('.today form button')].find((b) => b.textContent === 'No sé cuándo regué').click()");
  await noHours("«No sé cuándo regué»");
  await open();
  await until("!!document.querySelector('.today .card') && !!document.querySelector('#quick-since')", "opened again");
  await noHours("opened again after correcting");
  await run(oneDay);
  await until("!!document.querySelector('.today .minutes')", "hours back");
  await run("[...document.querySelectorAll('.when button')].find((b) => b.textContent === 'Más de 7 días').click()");
  await noHours("answers changed to more than a week");
  // No record and a date gone old: the reason is the date, not a missing forecast.
  await run("(()=>{const q=JSON.parse(localStorage.getItem('quick'));q.watered=new Date(Date.now()-10*86400000).toISOString().slice(0,10);localStorage.setItem('quick',JSON.stringify(q));localStorage.removeItem('ledger:quick')})()");
  await open();
  await until("!!document.querySelector('.today .card') && !!document.querySelector('#quick-since')", "opened with an old date");
  await noHours("an old date and no record");
  // A drawn parcel follows the same rule.
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await scenes.draw();
  await run(`(()=>{const c=document.querySelector('.wizard canvas');const key=(k,n=1)=>{while(n--)c.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}))};key('Enter');key('ArrowRight',4);key('Enter');key('ArrowDown',4);key('Enter');[...document.querySelectorAll('.wizard button')].find((b)=>b.textContent==='Siguiente').click()})()`);
  await until("!!document.querySelector('#plot-crop')", "the crop of a drawn parcel");
  await run(`(()=>{const set=(id,v)=>{const e=document.querySelector(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('#plot-crop','citrus');set('#plot-stage','mid');document.querySelector('.wizard form').requestSubmit()})()`);
  await until("!!document.querySelector('#plot-days_since_irrigation')", "the last step of a drawn parcel");
  await run(`(()=>{const set=(id,v)=>{const e=document.querySelector(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('#plot-system','unknown');set('#plot-soil','unknown');set('#plot-days_since_irrigation','20');set('#plot-rain_mm','0');document.querySelector('.wizard form').requestSubmit()})()`);
  await until("/más de 7 días/.test(document.querySelector('.today .card')?.textContent ?? '')", "a drawn parcel without water for twenty days");
  await noHours("a drawn parcel");
  // Rain the model gave is said, with its day, and can be taken back at once.
  fellBefore = true;
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await until("!!document.querySelector('#quick-since') && !!document.querySelector('.today .minutes')", "the form before rain");
  await run(answers(8, 4).replace("set('since','1')", "set('since','4')"));
  await until("!!document.querySelector('.today .card') && document.querySelector('.today .card').textContent.includes('· Ovalle')", "the card after rain");
  const wet = await run("[document.querySelector('.today .card').textContent, JSON.parse(localStorage.getItem('ledger:quick')).owed0_mm]");
  checked++;
  if (!/dio lluvia para Ovalle[^.]*30 mm el/.test(wet[0]) || /lluvia tampoco/.test(wet[0])) failures.push(`the rain taken off is not said: ${wet[0].slice(0, 500)}`);
  await run("[...document.querySelectorAll('.today .card button')].find((b) => b.textContent === 'En mi huerto no llovió').click()");
  await wait(1500);
  const notHere = await run("[document.querySelector('.today .card').textContent, JSON.parse(localStorage.getItem('ledger:quick')).owed0_mm]");
  checked++;
  if (/dio lluvia/.test(notHere[0]) || !(notHere[1] > wet[1])) failures.push(`no rain on my orchard: ${wet[1]} then ${notHere[1]}`);
  fellBefore = false;
  await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
  await open();
  await until("!!document.querySelector('#quick-since') && !!document.querySelector('.today .minutes')", "the form again after rain");
  await run(answers(8, 4));
  await until("!!localStorage.getItem('ledger:quick') && !!document.querySelector('.today .minutes')", "a card again");
  // Changing the answers on the same crop and comuna forgives nothing that was short.
  await run("(()=>{const l=JSON.parse(localStorage.getItem('ledger:quick'));l.owed0_mm=15;localStorage.setItem('ledger:quick',JSON.stringify(l))})()");
  await open();
  await until("!!document.querySelector('#quick-since') && !!document.querySelector('.today .minutes')", "the form under the card");
  await run(answers(8, 4));
  await wait(1500);
  const still = await run("JSON.parse(localStorage.getItem('ledger:quick')).owed0_mm");
  checked++;
  if (!(still >= 15)) failures.push(`answers changed, the water short was forgiven: ${still}`);
  // A card left unanswered after the date now given was not watered.
  await run("(()=>{const d=new Date(Date.parse(new Date().toLocaleDateString('en-CA',{timeZone:'America/Santiago'})+'T12:00:00Z')-86400000).toISOString().slice(0,10);localStorage.setItem('ledger:quick',JSON.stringify({owed0_mm:30,log:[{date:d,said_net_mm:10,did:null}]}))})()");
  await open();
  await until("!!document.querySelector('#quick-since') && !!document.querySelector('.ask-days')", "the unanswered card and the form");
  await run(answers(8, 4).replace("set('since','1')", "set('since','3')"));
  await wait(1500);
  const unanswered = await run("JSON.parse(localStorage.getItem('ledger:quick')).owed0_mm");
  checked++;
  if (!(unanswered >= 30)) failures.push(`an unanswered card taken as watered: ${unanswered}`);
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
  const { data } = await send("Page.printToPDF", { paperWidth: 8.27, paperHeight: 11.69 });
  const sheets = (Buffer.from(data, "base64").toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  checked++;
  // What fills the sheet, so that a card that runs over says what to look at.
  const filled = () => run("[...document.querySelector('.card.printing').children].filter((e) => e.checkVisibility()).map((e) => Math.round(e.getBoundingClientRect().height) + ' ' + e.textContent.slice(0, 40)).join(' / ')");
  if (sheets !== 1) failures.push(`the printed card takes ${sheets} sheets: ${await filled()}`);
  await run("document.body.classList.remove('print-one');document.querySelector('.today .card').classList.remove('printing')");
  await send("Emulation.setEmulatedMedia", { media: "" });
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
