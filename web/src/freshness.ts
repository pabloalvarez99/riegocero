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

/** The first instant of a civil day. Where the clocks jump at midnight it is one in the morning. */
function dayStart(date: string, zone: string): number {
  let t = Date.parse(`${date}T00:00:00Z`) - 14 * 3_600_000;
  while (chileDay(new Date(t), zone) < date) t += 15 * 60_000;
  return t;
}

/** How long a civil day really lasts, minutes: 23 or 25 hours when the clocks change. */
export function minutesInDay(date: string, zone: string = MAINLAND): number {
  const next = new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return (dayStart(next, zone) - dayStart(date, zone)) / 60_000;
}

/** What the wall clock reads, in minutes after midnight, `elapsed` minutes into the day. */
export function wallMinute(date: string, elapsed: number, zone: string = MAINLAND): number {
  const at = new Date(dayStart(date, zone) + elapsed * 60_000);
  const [h, m] = at.toLocaleTimeString("en-GB", { timeZone: zone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
  return h! * 60 + m!;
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
