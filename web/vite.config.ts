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

/** The first scene directory under public/data, or "" while none is committed. */
function scene(): string {
  if (!existsSync("public/data")) return "";
  const dirs = readdirSync("public/data", { withFileTypes: true }).filter((e) => e.isDirectory());
  return dirs.map((e) => e.name).sort()[0] ?? "";
}

// Relative paths, so the build works under any GitHub Pages sub-path.
export default defineConfig({ base: "./", plugins: [offline()], define: { __SCENE__: JSON.stringify(scene()) } });
