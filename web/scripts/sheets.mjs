// The card of today on screen and on paper, over the answers that make it longest: whoever watered
// today is told not to water again, and every case prints on one A4: in letters of 12 points, or 11
// on the card that also asks whether the soil is wet.
// Run `npm run build` first; run with --experimental-strip-types.
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { findBrowser } from "./browser.mjs";
import { finished, launch } from "./cleanup.mjs";
import { dayBefore } from "../src/history.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const chromium = findBrowser();
// Never skip: a check that does not run protects nothing.
if (!chromium) throw new Error("no Chromium found; set CHROME");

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

function forecast() {
  const dates = [new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })];
  while (dates.length < 15) dates.unshift(dayBefore(dates[0]));
  const values = { temperature_2m_min: [14, "°C"], temperature_2m_max: [29, "°C"], dew_point_2m_mean: [12, "°C"], wind_speed_10m_mean: [2, "m/s"], shortwave_radiation_sum: [30, "MJ/m²"], precipitation_sum: [0, "mm"], precipitation_probability_max: [0, "%"] };
  const answer = { daily_units: {}, daily: { time: dates } };
  for (const [name, [v, unit]] of Object.entries(values)) {
    answer.daily[name] = dates.map(() => v);
    answer.daily_units[name] = unit;
  }
  return Buffer.from(JSON.stringify(answer)).toString("base64");
}

const SAID = {
  es: "Ya regaste hoy: esta cifra es para tu próximo riego, no para regar otra vez hoy.",
  en: "You already watered today: this figure is for your next watering, not to water again today.",
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "sheets-"));
const chrome = launch(chromium, ["--headless=new", "--disable-gpu", "--ozone-platform=headless", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], profile, { stdio: "ignore" });
const failures = [];
let checked = 0;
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
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw Object.assign(new Error(`a script failed in the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`), { inPage: true });
    return result.value;
  };
  const until = async (expression, what) => {
    for (let i = 0; i < 600; i++) {
      // While the page loads the question itself may fail: that is "not yet".
      const yes = await run(expression).catch((e) => {
        if (!e.inPage) throw e;
      });
      if (yes) return;
      await wait(25);
    }
    throw new Error(`the page never showed ${what}`);
  };
  await send("Fetch.enable", { patterns: [{ urlPattern: "*api.open-meteo.com*" }, { urlPattern: "*eox.at*" }] });
  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });

  const screen = () => send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
  const open = async () => {
    await run("window.__old = true");
    await send("Page.navigate", { url });
    await until("!window.__old && document.readyState === 'complete' && !!document.querySelector('.today h2')", "today's section");
  };
  /** A new phone that answers the short form. */
  const start = async (lang, turns, crop, since) => {
    await run(`localStorage.clear();localStorage.setItem('lang','${lang}')${turns ? ";localStorage.setItem('turns','yes')" : ""}`);
    await open();
    await until("!!document.querySelector('#quick-comuna')", "the short form");
    await run(`(()=>{const set=(i,v)=>{document.querySelector('#quick-'+i).value=v};const c=document.querySelector('#quick-comuna');set('comuna',[...c.options].find(o=>o.text==='Ovalle').value);set('crop','${crop}');set('stage','mid');set('since','${since}');set('drippers','8');set('litres','4');set('plant','4');set('row','6');document.querySelector('.quick button[type=submit]').click()})()`);
    await until("!!document.querySelector('.today .card .minutes')", `the card (${lang} ${crop} ${since})`);
  };
  /** The date typed under the card. */
  const typed = async (days) => {
    await run(`(()=>{document.querySelector('.today .card').dataset.old='1';document.querySelector('#today-days').value='${days}';document.querySelector('#today-rain').value='0';document.querySelector('#today-days').form.requestSubmit()})()`);
    await until("!!document.querySelector('.today .card:not([data-old]) .minutes')", `the card after typing ${days} days`);
  };
  /** Whether the sentence is seen, and above the figure. */
  const told = (lang) =>
    run(`(()=>{const p=[...document.querySelectorAll('.today .card p')].find((e)=>e.textContent===${JSON.stringify(SAID[lang])});if(!p)return 'absent';const f=document.querySelector('.today .card .minutes');return p.checkVisibility()&&p.getBoundingClientRect().bottom<=f.getBoundingClientRect().top?'above':'misplaced'})()`);
  const expect = async (lang, wanted, when) => {
    const got = await told(lang);
    checked++;
    if (got !== wanted) failures.push(`${lang}, ${when}: «watered today» is ${got}, expected ${wanted}`);
  };
  /** The sentence also travels in what is copied and in what is sent. */
  const sent = async (lang, wanted, when) => {
    const texts = await run("new Promise((done) => { const link = decodeURIComponent(document.querySelector('.today .card .buttons a').href); navigator.clipboard.writeText = async (text) => done([text, link]); document.querySelector('.today .card .buttons button:nth-of-type(2)').click(); })");
    checked++;
    if (texts.some((text) => text.includes(SAID[lang]) !== wanted)) failures.push(`${lang}, ${when}: the copied and sent messages ${wanted ? "lack" : "carry"} «watered today»`);
  };
  const paper = async (name, lang, today) => {
    await send("Emulation.setDeviceMetricsOverride", { width: 733, height: 1024, deviceScaleFactor: 1, mobile: false });
    await send("Emulation.setEmulatedMedia", { media: "print" });
    await run("document.body.classList.add('print-one');document.querySelector('.today .card').classList.add('printing')");
    if (today) await expect(lang, "above", `${name} on paper`);
    const [height, small, longest] = await run(`(()=>{let small=99;const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);for(let n;(n=walk.nextNode());){const e=n.parentElement;if(n.textContent.trim()&&e.checkVisibility()&&!e.closest('script'))small=Math.min(small,parseFloat(getComputedStyle(e).fontSize))}return [Math.ceil(document.body.getBoundingClientRect().height),small,!!document.querySelector('.card.printing .wet')]})()`);
    // A4 is 11.69 inches high. The letters of another computer take a little more, as in safety.mjs.
    const { data } = await send("Page.printToPDF", { paperWidth: 8.27, paperHeight: 11.3 });
    const sheets = (Buffer.from(data, "base64").toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    console.log(`${name}: ${sheets} sheet(s), ${height}px, smallest ${small}px`);
    checked += 2;
    if (sheets !== 1) failures.push(`${name} prints on ${sheets} sheets`);
    // 11 points are 14.67px, 12 are 16px.
    if (small < (longest ? 14.66 : 16)) failures.push(`${name} prints letters of ${small}px`);
    await run("document.body.classList.remove('print-one');document.querySelector('.today .card').classList.remove('printing')");
    await send("Emulation.setEmulatedMedia", { media: "" });
    await screen();
  };

  await screen();
  await open();
  for (const lang of ["es", "en"]) {
    for (const turns of [false, true]) {
      for (const crop of ["citrus", "avocado", "table_grape", "walnut", "olive"]) {
        const name = (since) => `${lang} ${crop} ${since}${turns ? " turns" : ""}`;
        for (const since of ["more", "unknown", "0", "1"]) {
          await start(lang, turns, crop, since);
          await expect(lang, since === "0" ? "above" : "absent", name(since));
          await paper(name(since), lang, since === "0");
        }
        for (const days of [1, 3, 8, 0]) {
          await typed(days);
          await expect(lang, days === 0 ? "above" : "absent", name(`typed ${days}`));
          await paper(name(`typed ${days}`), lang, days === 0);
        }
      }
    }
    // What was answered holds on the day it was answered and no longer.
    await start(lang, false, "citrus", "1");
    await sent(lang, false, "watered yesterday");
    await start(lang, false, "citrus", "0");
    await sent(lang, true, "watered today");
    await run(`(()=>{const q=JSON.parse(localStorage.getItem('quick'));if(q.watered_on)q.watered_on='${dayBefore(new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" }))}';localStorage.setItem('quick',JSON.stringify(q))})()`);
    await open();
    await until("!!document.querySelector('.today .card .minutes')", "the card opened another day");
    await expect(lang, "absent", "answered on an earlier day");
    await sent(lang, false, "answered on an earlier day");
  }
  ws.close();
} finally {
  await finished(chrome);
  server.close();
}
if (failures.length) {
  console.error(`sheets: ${failures.length} of ${checked} checks failed\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`sheets: ${checked} checks passed`);
