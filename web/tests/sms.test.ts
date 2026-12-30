import assert from "node:assert/strict";
import { test } from "node:test";
import { irrigationFixture } from "../src/dev/fixture.ts";
import { cardText, shareText } from "../src/sms.ts";
import { waitTurn } from "../src/turns.ts";

test("today's card is not called an example", () => {
  const text = cardText("es", "2000-07-01", irrigationFixture(), "today");
  assert.match(text, /hoy 01\/07/);
  assert.doesNotMatch(text, /ejemplo|Helada/);
});

test("the message fits in one SMS and keeps the caveats", () => {
  for (const lang of ["es", "en"] as const) {
    const text = cardText(lang, "2000-07-01", irrigationFixture());
    // One message is 160 characters only while every character is in the GSM 7-bit set.
    assert.match(text, /^[A-Za-z0-9 \n\/:.,()\-ñÑé?+%]*$/, text);
    assert.ok(text.length <= 160, `${text.length}: ${text}`);
    assert.match(text, /22 min/);
    assert.match(text, lang === "es" ? /No es un aviso/ : /Not a warning/);
    // Forwarded, it must still read as an example from a past night.
    assert.match(text, lang === "es" ? /ejemplo, noche del 01\/07/ : /example, night of 01\/07/);
  }
});

test("what is copied or sent ends by asking to look at the soil before watering", () => {
  for (const [lang, line] of [["es", "Antes de regar, revisa la humedad de la tierra."], ["en", "Check the soil moisture before you water."]] as const) {
    const card = cardText(lang, "2000-07-01", irrigationFixture(), "today");
    assert.equal(shareText(lang, card, ["first"]), `first\n${card}\n${line}`);
  }
});

test("no message that can be copied or sent speaks of frost, in any language", () => {
  const w = irrigationFixture();
  const shapes = [w, null, { ...w, fits: false }, { ...w, wait: true, falls_short: true, missing: ["soil"] }];
  for (const lang of ["es", "en"] as const) {
    for (const kind of ["example", "today", "exampleToday"] as const) {
      for (const shape of shapes) {
        for (const plain of [true, false]) assert.doesNotMatch(shareText(lang, cardText(lang, "2000-07-01", shape, kind, plain), []), /helada|frost/i);
      }
    }
  }
});

test("told to wait for rain, whoever may be on a turn is told not to give it up, with the forecast's chance", () => {
  const w = { ...irrigationFixture(), wait: true, rain_chance_pct: 80 };
  assert.equal(waitTurn("es", w, "yes"), "Si hoy es tu turno de agua y no sabes cuándo viene el otro, no lo pierdas por una lluvia pronosticada: probabilidad 80 %, puede no llegar.");
  assert.equal(waitTurn("en", w, null), "If today is your water turn and you do not know when the next one comes, do not give it up for a forecast rain: 80% chance, it may not come.");
  assert.equal(waitTurn("es", w, "no"), null);
  assert.equal(waitTurn("es", { ...w, wait: false }, "yes"), null);
});
