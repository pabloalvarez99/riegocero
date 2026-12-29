import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import { cardText } from "../src/sms.ts";
import { accountLines } from "../src/account.ts";
import { instruction, tooSmall, turnsText } from "../src/turns.ts";

// The test parcel on 2026-12-28, through the real engine.
const request: WaterRequest = {
  day: { latitude_deg: -30.6052, elevation_m: 281, day_of_year: 363, tmin_c: 14.4, tmax_c: 29.1, dew_c: 14.6, wind_ms: 2.06, wind_height_m: 10, solar_mj_m2: 32.62 },
  irrigation: { crop: "table_grape", stage: "mid", system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 3, soil: null, days_since_irrigation: 3, rain_mm: 0 },
};

async function card(change: Partial<WaterRequest["irrigation"]> = {}) {
  const req = { ...request, irrigation: { ...request.irrigation, ...change } };
  const bytes = readFileSync(new URL("../src/generated/engine.wasm", import.meta.url));
  return irrigation((await load(bytes)).water(waterInput(req), req.irrigation.crop), "2026-12-28", req);
}

test("on sand or unknown soil today covers the day's use, in pulses", async () => {
  for (const soil of [null, "sand"]) {
    for (const days of [1, 3, 30]) {
      const w = await card({ soil, days_since_irrigation: days });
      assert.ok(w.gross_mm!.low >= w.etc_mm / 0.9 - 1e-9, `${soil} ${days}: ${w.gross_mm!.low}`);
      assert.equal(w.pulses, 2);
      const es = turnsText("es", w).join(" ");
      assert.match(es, /Repartidos en el día/);
      assert.doesNotMatch(es, /recuperar/);
      const sms = cardText("es", w.day, undefined, w, "today");
      assert.match(sms, /(en |, )2 pulsos/);
      assert.ok(sms.length <= 160, `${sms.length}: ${sms}`);
    }
  }
});

test("a month behind asks for one day's water, daily", async () => {
  const w = await card({ days_since_irrigation: 30 });
  assert.equal(w.partial, true);
  assert.ok(w.minutes!.high < 8 * 60, `${w.minutes!.high}`);
  assert.match(turnsText("es", w).join(" "), /Todavía falta agua.*Mañana vuelve a mirar la cifra.*sin repetir/);
});

test("a system that cannot keep up is told so instead of given a short figure", async () => {
  const w = await card({ litres_per_hour: 1, emitter_spacing_m: 2, line_spacing_m: 5 });
  assert.equal(w.fits, false);
  assert.match(tooSmall("es", w)!, /no alcanza.*faltan/);
  const sms = cardText("es", w.day, undefined, w, "today");
  assert.match(sms, /: No caben en un dia: equipo insuficiente/);
  assert.doesNotMatch(sms, /\d (h|min)\b/);
});

test("many short pulses that fit in the day are not refused", async () => {
  // Potato on sand, 1 L/h on 1 by 2.7 m: under 24 hours of drip, over it if an hour
  // had to pass between pulses.
  const w = await card({ crop: "potato", soil: "sand", litres_per_hour: 1, emitter_spacing_m: 1, line_spacing_m: 2.7 });
  assert.ok(w.minutes!.mid < 24 * 60 && w.minutes!.mid + (w.pulses - 1) * 60 > 24 * 60, `${w.minutes!.mid} ${w.pulses}`);
  assert.equal(w.fits, true);
  assert.equal(tooSmall("es", w), null);
});

test("water that fits at once says nothing", async () => {
  const w = await card({ system: "sprinkler", mm_per_hour: 5, soil: "loam", days_since_irrigation: 2 });
  assert.deepEqual(turnsText("es", w), []);
  assert.equal(tooSmall("es", w), null);
});

test("the account behind the figure multiplies out", async () => {
  const w = await card();
  assert.ok(Math.abs(w.kc * w.et0_mm - w.etc_mm) < 1e-9);
  assert.ok(Math.abs(w.net_mm / w.efficiency! - w.gross_mm!.mid) < 0.05, `${w.net_mm} ${w.efficiency} ${w.gross_mm!.mid}`);
  const rate = 4 / (1 * 3);
  assert.ok(Math.abs((w.gross_mm!.mid / rate) * 60 - w.minutes!.mid) < 1, `${w.minutes!.mid}`);
  const lines = accountLines("es", w);
  assert.equal(lines.length, 6);
  assert.match(lines.at(-1)![1], /horas/);
});

test("a system that cannot keep up says how many hours are missing and offers no figure", async () => {
  const w = await card({ litres_per_hour: 0.6, emitter_spacing_m: 2, line_spacing_m: 4 });
  assert.equal(w.fits, false);
  const words = tooSmall("es", w)!;
  assert.match(words, /faltan \d+/);
  assert.match(words, /asesor/);
  assert.doesNotMatch(words, /mm/);
  assert.deepEqual(turnsText("es", w), []);
  assert.equal(instruction("es", w), null);
});

test("the card gives one instruction, with no range to choose from", async () => {
  const w = await card();
  const order = instruction("es", w)!;
  assert.equal(order.runs, w.pulses);
  assert.doesNotMatch(order.figure, /–/);
  assert.doesNotMatch(cardText("es", w.day, undefined, w, "today"), /\d-\d/);
});

test("the page never says it froze: that comes from readings we may not publish", () => {
  for (const file of ["i18n.ts", "main.ts", "coldview.ts", "sms.ts"]) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /itFroze|noche que hel[oó]|noche hel[oó] en|heló en la estación|that night it froze|a night that froze/i, file);
  }
});

test("the message carries the margin of its figure and stays one message", async () => {
  for (const change of [{}, { crop: "table_grape", days_since_irrigation: 30 }]) {
    const w = await card(change);
    for (const lang of ["es", "en"] as const) {
      for (const kind of ["today", "exampleToday"] as const) {
        const sms = cardText(lang, w.day, undefined, w, kind);
        assert.ok(sms.includes(`+-${w.error_pct}%`), sms);
        assert.ok(sms.length <= 160, `${sms.length}: ${sms}`);
      }
    }
  }
});

test("a figure for tomorrow says so in the message, which stays one message", async () => {
  for (const change of [{}, { crop: "table_grape", days_since_irrigation: 30 }]) {
    const w = { ...(await card(change)), wait: true };
    for (const lang of ["es", "en"] as const) {
      for (const kind of ["today", "exampleToday"] as const) {
        const sms = cardText(lang, w.day, undefined, w, kind);
        if (!w.fits) continue;
        assert.match(sms, /Espera|Wait/);
        assert.ok(sms.includes("+-30%") && sms.length <= 160, `${sms.length}: ${sms}`);
      }
    }
  }
});

test("with water still missing, the message says to look again tomorrow and never to repeat", async () => {
  const w = await card({ days_since_irrigation: 30 });
  assert.match(cardText("es", w.day, undefined, w, "today"), /Falta agua: mira mañana/);
  for (const lang of ["es", "en"] as const) {
    const said = [...turnsText(lang, w), cardText(lang, w.day, undefined, w, "today")].join(" ");
    assert.doesNotMatch(said, /Repetir a diario|repítelo|Repeat daily|repeat it every day/i);
  }
});
