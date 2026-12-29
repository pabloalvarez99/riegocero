// A figure is for one day. A tab left open must not show yesterday's as today's.

const MAINLAND = "America/Santiago";

/** Chile has three clocks: Easter Island, Magallanes and the rest. */
export function zoneAt(latitude: number, longitude: number): string {
  if (longitude < -100) return "Pacific/Easter";
  return latitude < -49 ? "America/Punta_Arenas" : MAINLAND;
}

/** The date in a Chilean time zone, `2026-12-29`. */
export function chileDay(now: Date, zone: string = MAINLAND): string {
  return now.toLocaleDateString("en-CA", { timeZone: zone });
}

/** Calls `onNewDay` when the date of the parcel on screen changes, checked each minute and on return to the tab. */
export function watchDay(onNewDay: () => void, now: () => Date = () => new Date(), zone: () => string = () => MAINLAND): () => void {
  let day = chileDay(now(), zone());
  const check = () => {
    const today = chileDay(now(), zone());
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
