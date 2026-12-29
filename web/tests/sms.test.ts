import assert from "node:assert/strict";
import { test } from "node:test";
import { irrigationFixture } from "../src/dev/fixture.ts";
import { cardText } from "../src/sms.ts";

test("the farmer's own plot is not called an example", () => {
  const text = cardText("es", "2000-07-01", undefined, irrigationFixture(), "own");
  assert.match(text, /mi parcela, noche del 01\/07/);
  assert.doesNotMatch(text, /ejemplo|Helada/);
});

test("the message fits in one SMS and keeps the caveats", () => {
  for (const lang of ["es", "en"] as const) {
    const text = cardText(lang, "2000-07-01", "04:20", irrigationFixture());
    // One message is 160 characters only while every character is in the GSM 7-bit set.
    assert.match(text, /^[A-Za-z0-9 \n\/:.,()\-ñÑé?]*$/, text);
    assert.ok(text.length <= 160, `${text.length}: ${text}`);
    assert.match(text, /04:20/);
    assert.match(text, /18-27 min/);
    assert.match(text, lang === "es" ? /No es un aviso/ : /Not a warning/);
    // Forwarded, it must still read as an example from a past night.
    assert.match(text, lang === "es" ? /ejemplo, noche del 01\/07/ : /example, night of 01\/07/);
  }
});
