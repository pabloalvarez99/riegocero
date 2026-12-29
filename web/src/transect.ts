// A straight cut through the parcel, used to draw the valley from the side.

export interface Transect {
  /** Cell index of each sample. */
  cells: Int32Array;
  elev: Int16Array;
  /** Sample that falls on the parcel. */
  parcel: number;
  step_m: number;
  /** Compass bearing from the first sample to the last, degrees. */
  bearing: number;
}

/**
 * Among 12 bearings through the parcel, pick the one with the most relief, so the
 * picture shows the low ground and the slopes that feed it.
 */
export function bestTransect(
  dem: Int16Array,
  nx: number,
  ny: number,
  cellM: number,
  col: number,
  row: number,
): Transect {
  let best: Transect | null = null;
  let relief = -1;
  for (let k = 0; k < 12; k++) {
    const bearing = k * 15;
    const a = (bearing * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const reach = (sign: number): number => {
      let s = 0;
      for (;;) {
        const x = Math.round(col + sign * (s + 1) * dx);
        const y = Math.round(row + sign * (s + 1) * dy);
        if (x < 0 || y < 0 || x >= nx || y >= ny) return s;
        s++;
      }
    };
    const back = reach(-1);
    const n = back + reach(1) + 1;
    const cells = new Int32Array(n);
    const elev = new Int16Array(n);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = Math.round(col + (i - back) * dx);
      const y = Math.round(row + (i - back) * dy);
      cells[i] = y * nx + x;
      const z = dem[cells[i]!]!;
      elev[i] = z;
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
    if (hi - lo > relief) {
      relief = hi - lo;
      best = { cells, elev, parcel: back, step_m: cellM, bearing };
    }
  }
  return best!;
}
