// Which browser the checks drive: CHROME when set, else one found by name.
import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

const NAMES = ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome"];
const MAC = ["Google Chrome.app/Contents/MacOS/Google Chrome", "Chromium.app/Contents/MacOS/Chromium"];
const WINDOWS = ["Google\\Chrome\\Application\\chrome.exe", "Chromium\\Application\\chrome.exe"];

export function findBrowser(env = process.env, platform = process.platform, exists = existsSync) {
  if (env.CHROME) return env.CHROME;
  const { join, delimiter } = platform === "win32" ? win32 : posix;
  const found = [];
  if (platform === "darwin") {
    for (const root of ["/Applications", env.HOME && join(env.HOME, "Applications")]) if (root) found.push(...MAC.map((app) => join(root, app)));
  }
  if (platform === "win32") {
    for (const root of [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA]) if (root) found.push(...WINDOWS.map((exe) => join(root, exe)));
  }
  for (const dir of (env.PATH ?? env.Path ?? "").split(delimiter).filter(Boolean)) {
    found.push(...NAMES.map((name) => join(dir, platform === "win32" ? `${name}.exe` : name)));
  }
  return found.find((path) => exists(path));
}
