// When to start each pulse. A suggestion by the clock, not a calculation: early, spread over the
// day, with an hour between the end of one and the start of the next when the day has room.

const MORNING = 7 * 60;
const SPREAD = 12 * 60;
const GAP = 60;

/** Start times as minutes since the day began. `length` is the longest a pulse may run, minutes,
 * and `day` how long the day really lasts. */
export function startTimes(pulses: number, length: number, day: number = 24 * 60): number[] {
  if (pulses < 1) return [];
  const quarter = (m: number) => Math.ceil(m / 15) * 15;
  if (pulses === 1) return [Math.max(0, Math.min(MORNING, Math.floor((day - length) / 15) * 15))];
  // The wait shrinks, down to none, when the pulses would not otherwise end within the day.
  const gap = Math.max(0, Math.min(GAP, (day - pulses * length) / (pulses - 1)));
  const exact = (day - length) / (pulses - 1);
  const tight = Math.min(quarter(length + gap), Math.floor(exact));
  // Spread as far as a start at seven leaves room for, never closer than packed: falling back to
  // packed all at once moved the second pulse by hours for one minute more.
  const room = Math.floor((day - MORNING - length) / (pulses - 1) / 15) * 15;
  const step = Math.max(tight, Math.min(quarter(SPREAD / (pulses - 1)), room));
  // Pulses that still do not end by midnight are begun earlier.
  const first = Math.max(0, Math.min(MORNING, Math.floor((day - (pulses - 1) * step - length) / 15) * 15));
  return Array.from({ length: pulses }, (_, i) => first + i * step);
}
