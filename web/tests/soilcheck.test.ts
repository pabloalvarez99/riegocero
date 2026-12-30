// Against the NRCS table: a ball alone never says "it has water", in any soil.
import assert from "node:assert/strict";
import { test } from "node:test";
import { group, soilWords } from "../src/soilcheck.ts";

test("every soil asks for more than a ball before saying it has water", () => {
  for (const soil of ["sand", "loamy_sand", "sandy_loam", "loam", "silt_loam", "clay_loam", "clay", null]) {
    const es = soilWords("es", soil);
    const en = soilWords("en", soil);
    assert.match(es.has, /^Tiene agua solo si/);
    assert.match(en.has, /^It has water only if/);
    assert.match(es.has, /mojad|barro/);
    assert.match(es.water, /toca regar/);
    assert.match(en.water, /time to water/);
    // Wet sand crumbles and still leaves its outline: where the soil may be sand, only a palm with no outline says to water.
    if (group(soil) === "coarse" || group(soil) === "unknown") {
      assert.match(es.water, /^(La bola no deja|No quedó) .*contorno mojado/, String(soil));
      assert.doesNotMatch(es.water, /^Se desarma|^No se forma bola, o/);
      assert.match(en.water, /^(The ball leaves no|No) wet outline/, String(soil));
      assert.doesNotMatch(en.water, /^It falls apart|^No ball forms, or/);
    }
    if (group(soil) === "coarse") {
      // Sand: the ball is weak even when wet (figure 1), so firmness is not asked, the palm is.
      assert.match(es.has, /contorno mojado/);
      assert.equal(es.bounce, null);
    } else {
      assert.match(es.has, /firme/);
      assert.match(es.water, /débil/);
      assert.match(es.bounce!, /1 a 3 saltos/);
      // It may be sand: a weak ball that wets the palm is not called dry in one line and wet in the next.
      if (group(soil) === "unknown") {
        assert.match(es.water, /débil/);
        assert.match(en.water, /weak/);
        assert.ok(es.bounce!.indexOf("contorno mojado") < es.bounce!.indexOf("saltos") && es.bounce!.includes("contorno mojado"));
        assert.ok(en.bounce!.indexOf("wet outline") < en.bounce!.indexOf("bounces") && en.bounce!.includes("wet outline"));
      }
    }
  }
});

test("the groups are the table's", () => {
  assert.deepEqual(
    ["sand", "loamy_sand", "sandy_loam", "loam", "silt_loam", "clay_loam", "clay", null].map(group),
    ["coarse", "coarse", "sandyLoam", "medium", "medium", "fine", "fine", "unknown"],
  );
});
