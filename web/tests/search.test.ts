import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { enterChoice, findNames } from "../src/search.ts";

const names = (JSON.parse(readFileSync(new URL("../public/data/comunas.json", import.meta.url), "utf8")) as [string][]).map((c) => c[0]);
const found = (typed: string) => findNames(names, typed).map((i) => names[i]!);

test("three letters are enough, with or without accents and capitals", () => {
  assert.equal(found("OVA")[0], "Ovalle");
  assert.ok(found("nunoa").includes("Ñuñoa"));
  assert.ok(found("vina del").includes("Viña del Mar"));
  // The list itself leaves some accents out; typing them must find the name anyway.
  assert.equal(found("Copiapó")[0], "Copiapo");
});

test("every comuna can be reached by typing its name", () => {
  assert.deepEqual(names.filter((n) => !found(n).includes(n)), []);
});

test("less than three letters, or nothing that matches, offers nothing", () => {
  assert.deepEqual(found("ov"), []);
  assert.deepEqual(found("xyzw"), []);
});

test("the search key chooses only the one match or the name typed whole", () => {
  const chosen = (typed: string) => names[enterChoice(names, typed) ?? -1] ?? null;
  assert.equal(chosen("san"), null);
  assert.equal(chosen("xyzw"), null);
  assert.equal(chosen("ovall"), "Ovalle");
  assert.equal(chosen("pinto"), "Pinto");
  assert.equal(chosen("Ñuñoa"), "Ñuñoa");
});
