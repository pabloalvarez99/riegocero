// Whose water count was deleted. Its orchard gets no hours that day, because what it was short of is
// not known; an orchard somewhere else must not lose its own.

export interface Place {
  /** Name and region, or null for a plot drawn on the map, which has no comuna. */
  comuna: string | null;
  lat: number;
  lon: number;
}

/** A comuna is told by its seat, and a plot of it can lie far from there. */
const NEAR_KM = 100;

/** Whether both may be the same orchard. What is not known counts as the same: no hours is the safe side. */
export function mayBeSame(a: Place | null | undefined, b: Place | null | undefined): boolean {
  if (!a || !b) return true;
  if (a.comuna && b.comuna) return a.comuna === b.comuna;
  const north = (a.lat - b.lat) * 111;
  const east = (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180);
  // Distance does not tell neighbours from one orchard drawn again: near ones are asked about.
  return !(Math.hypot(north, east) > NEAR_KM);
}
