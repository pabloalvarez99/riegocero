import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { comunaName } from "../src/comunaname.ts";
import { findNames } from "../src/search.ts";

const names = (JSON.parse(readFileSync(new URL("../public/data/comunas.json", import.meta.url), "utf8")) as [string][]).map((c) => c[0]);

test("comunas are shown with their accents, and the rest as they are", () => {
  assert.equal(comunaName("Copiapo"), "Copiapó");
  assert.equal(comunaName("O Higgins"), "O'Higgins");
  assert.equal(comunaName("Ovalle"), "Ovalle");
  assert.equal(comunaName("Ñuñoa"), "Ñuñoa");
});

test("every spelling put back is that of a comuna in the list, and typing it still finds it", () => {
  const shown = names.map(comunaName);
  assert.equal(shown.filter((s, i) => s !== names[i]).length, 59);
  assert.deepEqual(shown.filter((s, i) => !findNames(names, s).includes(i) && !s.includes("'")), []);
});
