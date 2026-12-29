// Closing what a check opened. Nothing here decides a result: a browser that will not die or a folder
// that will not go is said aloud, and the check keeps the verdict it already had.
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
