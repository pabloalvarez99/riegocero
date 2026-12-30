// Reproduce irrigation failures through the real form, Worker, WASM and storage.
// Run after building: node scripts/safety.mjs --card-attacks
import assert from "node:assert/strict";

const TODAY = "2026-12-29";
const YESTERDAY = "2026-12-28";
const CLOCK = "2026-12-29T13:00:00Z";
const FIELDS = {
  temperature_2m_min: [14, "°C"],
  temperature_2m_max: [29, "°C"],
  dew_point_2m_mean: [12, "°C"],
  wind_speed_10m_mean: [2, "m/s"],
  shortwave_radiation_sum: [30, "MJ/m²"],
  precipitation_sum: [0, "mm"],
  precipitation_probability_max: [0, "%"],
};

function weather(dates = [YESTERDAY, TODAY], pastRain = 0) {
  const daily = { time: dates };
  const daily_units = {};
  for (const [name, [value, unit]] of Object.entries(FIELDS)) {
    daily[name] = dates.map(() => value);
    daily_units[name] = unit;
  }
  if (dates.length > 1) daily.precipitation_sum[0] = pastRain;
  return { daily, daily_units };
}

const clockScript = (iso) => `
  window.testTime = Date.parse(${JSON.stringify(iso)});
  const NativeDate = Date;
  window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [window.testTime])); }
    static now() { return window.testTime; }
  };
  window.heldDose = null;
  const NativeWorker = Worker;
  window.Worker = class extends NativeWorker {
    postMessage(job) { this.job = job; super.postMessage(job); }
    set onmessage(callback) {
      super.onmessage = (event) => {
        if (this.job?.kind === "water" && window.holdDose) {
          window.holdDose = false;
          window.heldDose = () => callback(event);
        } else callback(event);
      };
    }
  };
`;

export async function runCardAttacks({ send, run, until, open, interceptForecast }) {
  const card = () => run("document.querySelector('.today .card')?.innerText ?? ''");
  const ledger = () => run("JSON.parse(localStorage.getItem('ledger:quick'))");
  const minutes = () => run("document.querySelector('.today .minutes')?.innerText ?? ''");
  let lastForecast;

  async function withPage({ clock = CLOCK, answer = () => weather() } = {}, scenario) {
    interceptForecast((url) => {
      lastForecast = url;
      return answer(url);
    });
    await run("localStorage.clear(); localStorage.setItem('lang', 'es')");
    const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", { source: clockScript(clock) });
    try {
      await open();
      await until("!!document.querySelector('#quick-comuna')", "the form");
      await scenario();
    } finally {
      await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    }
  }

  async function submitQuick(values = {}) {
    const fields = { comuna: "Ovalle", crop: "citrus", stage: "mid", drippers: 8, litres: 4, plant: 4, row: 6, since: 1, ...values };
    assert.equal(await run(`(() => {
      const fields = ${JSON.stringify(fields)};
      const form = document.querySelector(".quick");
      form.closest("details")?.setAttribute("open", "");
      for (const [key, value] of Object.entries(fields)) {
        const input = form.querySelector('#quick-' + key);
        input.value = key === "comuna"
          ? [...input.options].find((o) => o.text === value).value : String(value);
      }
      if (!form.checkValidity()) return false;
      form.querySelector("button[type=submit]").click();
      return true;
    })()`), true, "fixture must pass the form's actual constraints");
  }

  async function quickCard(values) {
    await submitQuick(values);
    await until("!!document.querySelector('.today .minutes') && !!localStorage.getItem('ledger:quick')", "a personal dose saved to the ledger");
  }

  async function datedCard(date, did) {
    await quickCard();
    await run(`(() => {
      const key = 'ledger:quick';
      const book = JSON.parse(localStorage.getItem(key));
      Object.assign(book.log[0], {date: ${JSON.stringify(date)}, did: ${JSON.stringify(did)}});
      localStorage.setItem(key, JSON.stringify(book));
    })()`);
    await open();
    await until("document.querySelector('.today')?.innerText.includes('Ovalle') || !!localStorage.getItem('quick') && !!document.querySelector('.today .quick') || document.querySelector('.today')?.innerText.includes('una fecha que todavía no llega')", "the saved parcel");
  }

  const cases = {
    "contradictory taps: the earlier Yes must not replace the later No": () => withPage({}, async () => {
      await datedCard(YESTERDAY, null);
      await until("document.querySelectorAll('.did button').length === 3", "the three answers");
      await run("window.holdDose = true; document.querySelectorAll('.did button')[0].click()");
      await until("!!window.heldDose", "the first real WASM reply held before rendering");
      await run("document.querySelectorAll('.did button')[2].click()");
      await until("document.querySelectorAll('.did button')[2]?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.today .minutes')", "the newer No and its dose");
      const newest = await ledger();
      const newerMinutes = await minutes();
      await run("window.heldDose()");
      const after = await ledger();
      assert.equal(after.log[0].did, "no", `the earlier Yes overwrote No; dose ${newerMinutes} → ${await minutes()}`);
      assert.deepEqual(after, newest, "the earlier calculation changed the ledger");
    }),

    "phone clock rolled back: a later ledger date must block the older cached card": () => withPage({}, async () => {
      await datedCard("2026-12-30", "yes");
      await until("document.querySelector('.today').textContent.includes('una fecha que todavía no llega')", "the word about the date");
      assert.equal(await minutes(), "", "an older forecast yielded a watering order despite a future ledger entry");
      assert.equal((await ledger()).log.some((entry) => entry.date === TODAY), false, "the older calculation rewrote the ledger");
    }),

    "daylight saving: a 23-hour day cannot fit a 23½-hour watering": () => withPage({
      clock: "2026-09-06T04:00:00Z",
      answer: () => weather(["2026-09-06"]),
    }, async () => {
      // In Santiago, the day begins at 01:00 and ends the next day at 00:00.
      const begins = new Date("2026-09-06T04:00:00Z");
      const ends = new Date("2026-09-07T03:00:00Z");
      const civil = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short", hourCycle: "h23",
      });
      assert.match(civil.format(begins), /09-06.*01:00/);
      assert.match(civil.format(ends), /09-07.*00:00/);
      assert.equal((ends - begins) / 3_600_000, 23);
      await submitQuick({ drippers: 1, litres: 4.1 });
      await until("!!localStorage.getItem('ledger:quick') && document.querySelector('.today .card').innerText.includes('Ovalle')", "the short-day equipment decision");
      const figure = await minutes();
      const start = await run("document.querySelector('.today .start')?.innerText ?? ''");
      assert.ok(!figure || /no alcanza/i.test(await card()),
        `the published instruction ${figure} (${start}) cannot run within the civil day`);
    }),

    "partial forecast: missing observed rain must not be silently billed as a dry day": () => withPage({
      answer: () => weather([YESTERDAY, TODAY], null),
    }, async () => {
      await datedCard(YESTERDAY, "no");
      await until(`!!JSON.parse(localStorage.getItem('ledger:quick')).log.find(e => e.date === "${TODAY}") || document.querySelector('.today .card')?.innerText.includes('No tenemos el clima')`, "the result for a day with missing rain");
      const text = await card();
      assert.ok(!(await minutes()) || /No tenemos el clima|lluvia.*(?:falta|desconocida)/i.test(text),
        `an unqualified watering dose used missing rain as zero: ${await minutes()}`);
    }),

    "impossible emitter combination: rejection must not save invalid equipment": () => withPage({}, async () => {
      await quickCard();
      const previous = await run("localStorage.getItem('quick')");
      await submitQuick({ drippers: 40, litres: 100, plant: 0.1, row: 0.3 });
      await until("document.querySelector('.quick [role=status]')?.innerText.includes('No pudimos')", "a validation error");
      const saved = await run("localStorage.getItem('quick')");
      assert.equal(saved, previous, "individually valid controls described 133,333 mm/h and replaced the last usable parcel");
    }),

    "another comuna: Isla de Pascua must use its own civil date": () => withPage({
      clock: "2026-12-29T04:30:00Z",
      answer: (url) => {
        const query = url.searchParams;
        const tz = query.get("timezone") === "auto"
          ? Number(query.get("longitude")) < -100 ? "Pacific/Easter" : "America/Santiago"
          : query.get("timezone") ?? "UTC";
        const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date("2026-12-29T04:30:00Z"));
        return weather([date]);
      },
    }, async () => {
      await quickCard({ comuna: "Isla de Pascua" });
      assert.equal((await ledger()).log.at(-1).date, YESTERDAY,
        `23:30 on the island belongs to the previous day; request timezone: ${lastForecast.searchParams.get("timezone")}`);
    }),

    "comuna changed during calculation: the old watering must not land on the new parcel": () => withPage({
      answer: (url) => {
        const result = weather();
        if (Number(url.searchParams.get("latitude")) < -50) {
          result.daily.temperature_2m_min = [7, 7];
          result.daily.temperature_2m_max = [19, 19];
          result.daily.dew_point_2m_mean = [5, 5];
          result.daily.shortwave_radiation_sum = [14, 14];
        }
        return result;
      },
    }, async () => {
      await datedCard(YESTERDAY, "yes");
      await until("document.querySelectorAll('.did button').length === 3", "the old parcel's answer buttons");
      await run("window.holdDose = true; document.querySelectorAll('.did button')[2].click()");
      await until("!!window.heldDose", "the old parcel's WASM reply held before rendering");
      await submitQuick({ comuna: "Punta Arenas" });
      await until("document.querySelector('.today .card')?.innerText.includes('Punta Arenas') && !!document.querySelector('.today .minutes')", "the new parcel's watering figure");
      const newLedger = await ledger();
      const newDose = await minutes();
      await run("window.heldDose()");
      assert.equal(await minutes(), newDose, "Ovalle's dose was published under Punta Arenas");
      assert.deepEqual(await ledger(), newLedger, "the old parcel's reply rewrote the new parcel's ledger");
    }),

    "one month away: ask again; aggregate rain cannot locate a watering deficit": () => withPage({}, async () => {
      await datedCard("2026-11-28", null);
      await until("!!document.querySelector('#today-days')", "the return-after-absence question");
      assert.equal(await minutes(), "", "a dose before the grower answers after 31 days away");
      await run(`(() => {
        const days = document.querySelector('#today-days');
        days.value = '31';
        document.querySelector('#today-rain').value = '300';
        days.form.querySelector('button[type=submit]').click();
      })()`);
      await until(`!!JSON.parse(localStorage.getItem('ledger:quick') ?? '{"log":[]}').log.find(e => e.date === "${TODAY}") || !!document.querySelector('.today form [role=status]')?.innerText.includes('No pudimos')`, "the result after entering elapsed days and the aggregate rain");
      // Independently count a 20 mm store and 4 mm/day. The same rain total
      // leaves a full 20 mm deficit when it falls first, or none when it falls last.
      const deficit = (rainDay) => Array.from({ length: 31 }, (_, day) => day)
        .reduce((owed, day) => Math.min(20, Math.max(0, owed + 4 - (day === rainDay ? 300 : 0))), 0);
      assert.equal(deficit(0) - deficit(30), 20);
      const text = await card();
      assert.ok(!(await minutes()) || /No tenemos el clima|lluvia.*(?:fecha|cu[aá]ndo)/i.test(text),
        `a single dose (${await minutes()}) treats 300 mm on day one like 300 mm yesterday, despite drainage and 30 later days of demand`);
    }),
  };

  const failures = [];
  for (const [name, scenario] of Object.entries(cases)) {
    try {
      await scenario();
      console.log(`PASS ${name}`);
    } catch (error) {
      failures.push(`${name}\n${error.message}`);
    }
  }
  return { checked: Object.keys(cases).length, failures };
}
