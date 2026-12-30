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
        assert.match(es.water, /débil y no deja su contorno mojado/);
        assert.match(en.water, /weak and leaves no wet outline/);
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
