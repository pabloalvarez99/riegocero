// The farmer who never answers «¿Regaste ayer?» and never waters. The page cannot know that; so
// it must not rest on having been obeyed: no «wait», no «nothing today», and it sends them to the
// soil saying why.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { irrigation, load, waterInput, type WaterRequest } from "../src/engine.ts";
import * as ledger from "../src/ledger.ts";
import * as turns from "../src/turns.ts";
import { status } from "../src/history.ts";

/**
 * The sentence the card shows when `days` cards went unanswered, or null when the page has none.
 * Expected as `unconfirmed(lang, days)` in turns.ts; adapt this one function if it is elsewhere.
 */
function unconfirmed(lang: "es" | "en", days: number): string | null {
  const f = (turns as { unconfirmed?: (l: string, n: number) => string | null }).unconfirmed;
  return f ? f(lang, days) : null;
}

const CROPS = ["table_grape", "avocado", "citrus", "walnut", "potato", "tomato", "lettuce"];
const SOILS = ["sand", "loam", "clay", null];
const SYSTEMS = [
  { system: "drip", litres_per_hour: 4, emitter_spacing_m: 1, line_spacing_m: 2 },
  { system: "sprinkler", mm_per_hour: 6 },
] as const;
const RAIN = [
  { name: "no rain announced", mm: 0, chance: 0 },
  { name: "rain announced and never falling", mm: 60, chance: 100 },
];

for (const rain of RAIN) {
  test(`never answers, never waters, ${rain.name}: the card does not reassure`, async () => {
    const engine = await load(readFileSync(new URL("../src/generated/engine.wasm", import.meta.url)));
    const reassured: string[] = [];
    let cards = 0;
    let held = 0;
    for (const crop of CROPS) {
      for (const soil of SOILS) {
        for (const system of SYSTEMS) {
          for (const day_of_year of [15, 105, 196, 288]) {
            let book: ledger.Ledger = { owed0_mm: 0, log: [] };
            const past: ledger.PastDay[] = [];
            for (let d = 1; d <= 14; d++) {
              const date = `2026-01-${String(d).padStart(2, "0")}`;
              // No answer has ever come. After a card to water the page asks the engine nothing: it
              // gives no figure (main.ts, applyForecast), so there is nothing to reassure with.
              const state = status(book.log.length ? book : null, date);
              if (state === "ask" || state === "gap") {
                held++;
                continue;
              }
              assert.ok(book.log.every((e) => e.said_net_mm === 0), "a figure over an unanswered card");
              const req: WaterRequest = {
                day: { latitude_deg: -30.6, elevation_m: 281, day_of_year, tmin_c: 10, tmax_c: 26, dew_c: 8, wind_ms: 2, wind_height_m: 10, rain_forecast_mm: rain.mm, rain_chance_pct: rain.chance },
                irrigation: { crop, stage: "mid", soil, days_since_irrigation: 1, rain_mm: 0, ...system },
              };
              req.irrigation.owed_mm = ledger.owed(book, past, date);
              req.irrigation.recent_etc_mm = ledger.recentUse(past, date);
              const w = irrigation(engine.water(waterInput(req), crop), date, req);
              cards++;
              // From the second morning the page is counting on an answer it never got.
              if (book.log.some((e) => e.said_net_mm > 0) && (w.wait || w.pulses === 0)) reassured.push(`${crop} ${soil} ${system.system} doy ${day_of_year} day ${d}: ${w.wait ? "wait" : "nothing today"}`);
              book = ledger.record(book, date, w.wait || !w.fits ? 0 : w.net_mm);
              past.push({ date, etc_mm: w.etc_mm, rain_mm: 0 });
            }
          }
        }
      }
    }
    assert.ok(held > cards, `held ${held}, computed ${cards}`);
    assert.equal(reassured.length, 0, `${reassured.length} of ${cards} cards: ${reassured.slice(0, 3).join("; ")}`);
  });
}

test("after an unanswered day the card sends the farmer to the soil and says why", () => {
  for (const days of [1, 3, 14]) {
    const es = unconfirmed("es", days);
    const en = unconfirmed("en", days);
    assert.ok(es && en, "the page has no sentence for an unanswered day");
    assert.match(es, /tierra/i);
    assert.match(es, /revisa|escarba/i);
    assert.match(es, /no (nos )?(contest|respond|confirm)|sin (respuesta|confirmar)/i);
    assert.match(en, /soil/i);
    assert.match(en, /not (answer|told|confirm)|no answer|unconfirmed/i);
  }
  assert.equal(unconfirmed("es", 0), null);
});
