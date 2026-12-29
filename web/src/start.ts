// When to start each pulse. A suggestion by the clock, not a calculation: early, spread over the
// day, with an hour between the end of one and the start of the next when the day has room.

const DAY = 24 * 60;
const MORNING = 7 * 60;
const SPREAD = 12 * 60;
const GAP = 60;

/** Start times as minutes after midnight. `length` is the longest a pulse may run, minutes. */
export function startTimes(pulses: number, length: number): number[] {
  if (pulses < 1) return [];
  const quarter = (m: number) => Math.ceil(m / 15) * 15;
  if (pulses === 1) return [Math.max(0, Math.min(MORNING, Math.floor((DAY - length) / 15) * 15))];
  // The wait shrinks, down to none, when the pulses would not otherwise end within the day.
  const gap = Math.max(0, Math.min(GAP, (DAY - pulses * length) / (pulses - 1)));
  const exact = (DAY - length) / (pulses - 1);
  const tight = Math.min(quarter(length + gap), Math.floor(exact));
  let step = Math.max(tight, quarter(SPREAD / (pulses - 1)));
  // A long day of pulses is packed tighter and, if it still does not end by midnight, begun earlier.
  if (MORNING + (pulses - 1) * step + length > DAY) step = tight;
  const first = Math.max(0, Math.min(MORNING, Math.floor((DAY - (pulses - 1) * step - length) / 15) * 15));
  return Array.from({ length: pulses }, (_, i) => first + i * step);
}
