// Closing what a check opened. Nothing here decides a result: a browser that will not die or a folder
// that will not go is said aloud, and the check keeps the verdict it already had.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";

/** Ends a child process and waits until it is gone: after `ms` it is killed outright, and after twice that, left. */
export async function ended(child, ms = 10000) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  let hard, late;
  const gone = new Promise((ok) => child.once("exit", () => ok(true)));
  const given = new Promise((ok) => (late = setTimeout(ok, 2 * ms, false)));
  child.kill();
  hard = setTimeout(() => child.kill("SIGKILL"), ms);
  const done = await Promise.race([gone, given]);
  clearTimeout(hard);
  clearTimeout(late);
  if (!done) console.warn(`process ${child.pid} did not end`);
  return done;
}

/** Removes a folder, trying again while something still writes there. It never throws. */
export function removed(folder, remove = rmSync) {
  try {
    remove(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    return true;
  } catch (error) {
    console.warn(`could not remove ${folder}: ${error.message}`);
    return false;
  }
}

// Browsers this process started and has not closed, with their profiles.
const running = new Map();
// Windows has no process groups to signal: only the browser itself is killed there.
const grouped = process.platform !== "win32";

/** Kills the whole group `launch` opened for this child, and nothing found by name. */
function kill(child) {
  try {
    if (grouped) process.kill(-child.pid, "SIGKILL");
    else child.kill("SIGKILL");
  } catch {} // Already gone.
}

function sweep() {
  for (const [child, profile] of running) {
    kill(child);
    removed(profile);
  }
  running.clear();
}

let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  // `exit` covers a plain end, process.exit and an uncaught error.
  process.on("exit", sweep);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.once(signal, () => {
      sweep();
      process.kill(process.pid, signal);
    });
  }
}

/**
 * Starts a browser tied to this process: however it ends, the browser and its helpers go with it.
 * SIGKILL of this process cannot be covered: nothing runs, and the browser stays.
 */
export function launch(binary, args, profile, options = {}) {
  hook();
  const child = spawn(binary, args, { ...options, detached: grouped });
  if (child.pid) running.set(child, profile);
  return child;
}

/** The ordinary way out: waits for the browser to end, takes its helpers and removes its profile. */
export async function finished(child) {
  await ended(child);
  kill(child);
  const profile = running.get(child);
  running.delete(child);
  if (profile) removed(profile);
}
