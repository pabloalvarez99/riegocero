// A figure is for one day. A tab left open must not show yesterday's as today's.

/** The date in Chile, `2026-12-29`. */
export function chileDay(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
}

/** Calls `onNewDay` when the date in Chile changes, checked each minute and on return to the tab. */
export function watchDay(onNewDay: () => void, now: () => Date = () => new Date()): () => void {
  let day = chileDay(now());
  const check = () => {
    const today = chileDay(now());
    if (today === day) return;
    day = today;
    onNewDay();
  };
  const timer = setInterval(check, 60_000);
  const visible = () => {
    if (document.visibilityState === "visible") check();
  };
  globalThis.document?.addEventListener("visibilitychange", visible);
  return () => {
    clearInterval(timer);
    globalThis.document?.removeEventListener("visibilitychange", visible);
  };
}
