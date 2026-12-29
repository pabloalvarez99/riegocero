// WCAG AA for the two palettes in style.css: 4.5:1 for text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

function palette(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--([a-z]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const light = palette(css.slice(0, css.indexOf("@media")));
const dark = palette(css.slice(css.indexOf("prefers-color-scheme: dark"), css.indexOf("* {")));

for (const [name, p] of Object.entries({ light, dark })) {
  test(`${name} text colours reach 4.5:1 on paper`, () => {
    for (const k of ["ink", "soft", "cold", "frost"]) {
      const [hi, lo] = [luminance(p[k]!), luminance(p["paper"]!)].sort((a, b) => b - a) as [number, number];
      const ratio = (hi + 0.05) / (lo + 0.05);
      assert.ok(ratio >= 4.5, `${k}: ${ratio.toFixed(2)}`);
    }
  });
}
