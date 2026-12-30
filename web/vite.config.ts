import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig, type Plugin } from "vite";

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** Writes sw.js with the list of every built and public file, versioned by their contents. */
function offline(): Plugin {
  return {
    name: "offline",
    apply: "build",
    generateBundle(_, bundle) {
      const hash = createHash("sha256");
      const files = new Set(["./"]);
      const trial = trialPage();
      this.emitFile({ type: "asset", fileName: TRIAL, source: trial });
      files.add(TRIAL);
      hash.update(TRIAL).update(trial);
      for (const name of Object.keys(bundle).sort()) {
        const item = bundle[name]!;
        files.add(name);
        hash.update(name).update(item.type === "chunk" ? item.code : item.source);
      }
      for (const path of walk("public").sort()) {
        const name = relative("public", path);
        // Soil map tiles are fetched one at a time, only for the point asked.
        if (name.startsWith("soil/")) continue;
        files.add(name);
        hash.update(name).update(readFileSync(path));
      }
      const source = readFileSync("sw.js", "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify([...files]));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

/** The few marks docs/prueba-en-campo.md uses, as HTML. */
function markdown(text: string): string {
  const inline = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return text.trim().split(/\n{2,}/).map((block) => {
    const heading = /^(#{1,3}) (.*)/.exec(block);
    if (heading) return `<h${heading[1]!.length}>${inline(heading[2]!)}</h${heading[1]!.length}>`;
    if (block.startsWith("|")) {
      const rows = block.split("\n").filter((r) => !/^\|[ |]*-[-| ]*\|$/.test(r)).map((r) => r.slice(1, -1).split("|"));
      const cells = (row: string[], tag: string) => `<tr>${row.map((c) => `<${tag}>${inline(c.trim())}</${tag}>`).join("")}</tr>`;
      return `<table>${cells(rows[0]!, "th")}${rows.slice(1).map((r) => cells(r, "td")).join("")}</table>`;
    }
    const list = /^(- |\d+\. )/.exec(block);
    if (list) {
      // A line that does not open a new item continues the one above.
      const items = block.split(/\n(?=- |\d+\. )/).map((i) => `<li>${inline(i.replace(/^(- |\d+\. )/, ""))}</li>`);
      const tag = list[1] === "- " ? "ul" : "ol";
      return `<${tag}>${items.join("")}</${tag}>`;
    }
    return `<p>${inline(block)}</p>`;
  }).join("\n");
}

const TRIAL = "prueba-en-campo.html";

/** The field protocol as a page of the site, from the one copy in docs/. */
function trialPage(): string {
  return `<!doctype html><html lang="es-CL"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>riegocero: prueba en una hilera</title>
<link rel="icon" href="data:,">
<style>:root{color-scheme:light dark}body{font:1rem/1.5 system-ui,sans-serif;max-width:40rem;margin:auto;padding:1rem}table{border-collapse:collapse}td,th{border:1px solid;padding:.4rem;vertical-align:top;text-align:left}@media screen{table{display:block;overflow-x:auto}}@media print{@page{size:A4;margin:9mm}body{font-size:8.4pt;line-height:1.26;max-width:none;padding:0}body>p:first-of-type{display:none}h1{font-size:14pt;margin:0 0 .3em}h2{font-size:10.5pt;margin:.55em 0 .2em}p,ul,ol{margin:.25em 0}table{width:100%;font-size:7.5pt}td,th{padding:.15rem .25rem;height:1.05em}}</style>
<p><a href="./">← riegocero</a></p>
${markdown(readFileSync("../docs/prueba-en-campo.md", "utf8"))}
`;
}

/** The first scene directory under public/data, or "" while none is committed. */
function scene(): string {
  if (!existsSync("public/data")) return "";
  const dirs = readdirSync("public/data", { withFileTypes: true }).filter((e) => e.isDirectory());
  return dirs.map((e) => e.name).sort()[0] ?? "";
}

/** The date and short name of the commit the page is built from, for the footer and reports. */
function build(): string {
  try {
    return execFileSync("git", ["log", "-1", "--abbrev=7", "--format=%cs %h"], { encoding: "utf8" }).trim();
  } catch {
    return "?";
  }
}

// Relative paths, so the build works under any GitHub Pages sub-path.
export default defineConfig({ base: "./", plugins: [offline()], define: { __SCENE__: JSON.stringify(scene()), __BUILD__: JSON.stringify(build()) } });
