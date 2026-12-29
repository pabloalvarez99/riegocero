// Canvas drawing of the valley: the side view and the map from above.
import { coldness } from "./color.ts";
import type { Grid, NightResult, Scene } from "./scene.ts";
import type { Transect } from "./transect.ts";

interface Ink {
  ink: string;
  paper: string;
  cold: string;
  frost: string;
  land: string;
}

function ink(el: Element): Ink {
  const s = getComputedStyle(el);
  const v = (n: string) => s.getPropertyValue(n).trim();
  return { ink: v("--ink"), paper: v("--paper"), cold: v("--cold"), frost: v("--frost"), land: v("--land") };
}

function surface(c: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}

/** Temperatures of one step along the transect, interpolated between steps. */
export function sample(r: NightResult, cell: number, cells: number, pos: number): number {
  const k = Math.floor(pos);
  const k1 = Math.min(k + 1, r.minutes.length - 1);
  const f = pos - k;
  return r.tair[k * cells + cell]! * (1 - f) + r.tair[k1 * cells + cell]! * f;
}

/** Draws the cut and returns how many times heights are stretched. */
export function drawSide(
  c: HTMLCanvasElement,
  scene: Scene,
  tr: Transect,
  r: NightResult | null,
  pos: number,
  labels: { parcel: string },
): number {
  const [g, w, h] = surface(c);
  const col = ink(c);
  const cells = scene.grid.nx * scene.grid.ny;
  const n = tr.cells.length;
  let lo = Infinity;
  let hi = -Infinity;
  for (const z of tr.elev) {
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  const bottom = h - 8;
  const top = h * 0.2;
  const perM = (bottom - top - 24) / Math.max(30, hi - lo);
  const X = (i: number) => (i / (n - 1)) * w;
  const Y = (z: number) => bottom - 16 - (z - lo) * perM;

  // Cold air: one column per sample, taller and darker where the air is colder.
  g.fillStyle = col.cold;
  const bw = w / (n - 1) + 1;
  for (let i = 0; i < n; i++) {
    const cold = r ? coldness(sample(r, tr.cells[i]!, cells, pos)) : 0;
    if (cold <= 0) continue;
    const y = Y(tr.elev[i]!);
    const depth = 6 + 46 * cold * cold;
    for (let s = 0; s < 4; s++) {
      g.globalAlpha = cold * 0.22;
      const d = (depth * (4 - s)) / 4;
      g.fillRect(X(i) - bw / 2, y - d, bw, d);
    }
  }
  g.globalAlpha = 1;

  g.beginPath();
  g.moveTo(0, h);
  for (let i = 0; i < n; i++) g.lineTo(X(i), Y(tr.elev[i]!));
  g.lineTo(w, h);
  g.closePath();
  g.fillStyle = col.land;
  g.fill();
  g.strokeStyle = col.ink;
  g.lineWidth = 1.5;
  g.stroke();

  const px = X(tr.parcel);
  const py = Y(tr.elev[tr.parcel]!);
  const frozen = r !== null && sample(r, tr.cells[tr.parcel]!, cells, pos) <= 0;
  g.strokeStyle = frozen ? col.frost : col.ink;
  g.fillStyle = g.strokeStyle;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(px, py - 56);
  g.stroke();
  g.beginPath();
  g.moveTo(px, py - 56);
  g.lineTo(px + 14, py - 51);
  g.lineTo(px, py - 46);
  g.fill();
  g.font = "600 14px system-ui, sans-serif";
  const flip = px + 18 + g.measureText(labels.parcel).width > w;
  g.textAlign = flip ? "right" : "left";
  g.fillText(labels.parcel, px + (flip ? -6 : 18), py - 50);
  return Math.max(1, Math.round(perM / (w / ((n - 1) * tr.step_m))));
}

/** The terrain from above, one pixel per cell: hillshade, 50 m contours and the cold wash. */
export function shade(el: Element, grid: Grid, dem: Int16Array, r: NightResult | null, pos: number): HTMLCanvasElement {
  const col = ink(el);
  const { nx, ny } = grid;
  const cells = nx * ny;
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const paper = rgb(col.paper);
  const cold = rgb(col.cold);
  const line = rgb(col.ink);
  const img = new ImageData(nx, ny);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      const a = r ? coldness(sample(r, i, cells, pos)) : 0;
      // Contour every 50 m: the cell differs in band from its right or lower neighbour.
      const band = Math.floor(dem[i]! / 50);
      const edge =
        (x + 1 < nx && Math.floor(dem[i + 1]! / 50) !== band) || (y + 1 < ny && Math.floor(dem[i + nx]! / 50) !== band);
      // Hillshade with the light from the north-west: slopes facing it lighten, the others darken.
      const east = dem[y * nx + Math.min(x + 1, nx - 1)]! - dem[y * nx + Math.max(x - 1, 0)]!;
      const south = dem[Math.min(y + 1, ny - 1) * nx + x]! - dem[Math.max(y - 1, 0) * nx + x]!;
      const shade = Math.max(-0.3, Math.min(0.45, ((east + south) / (2 * grid.cell_m)) * 0.9));
      for (let ch = 0; ch < 3; ch++) {
        const base = paper[ch]! * (1 - a) + cold[ch]! * a;
        // Toward black or white, not toward ink, which is light in the dark palette.
        const lit = shade > 0 ? base * (1 - shade) : base - (255 - base) * shade * (paper[0] < 128 ? 0.5 : 1);
        img.data[i * 4 + ch] = edge ? lit * 0.75 + line[ch]! * 0.25 : lit;
      }
      img.data[i * 4 + 3] = 255;
    }
  }
  const off = document.createElement("canvas");
  off.width = nx;
  off.height = ny;
  off.getContext("2d")!.putImageData(img, 0, 0);
  return off;
}

export function drawPlan(c: HTMLCanvasElement, scene: Scene, dem: Int16Array, tr: Transect, r: NightResult | null, pos: number): void {
  const [g, w, h] = surface(c);
  const col = ink(c);
  const { nx, ny } = scene.grid;
  const off = shade(c, scene.grid, dem, r, pos);
  g.drawImage(off, 0, 0, w, h);

  const at = (cell: number): [number, number] => [(((cell % nx) + 0.5) / nx) * w, ((Math.floor(cell / nx) + 0.5) / ny) * h];
  g.strokeStyle = col.ink;
  g.setLineDash([4, 4]);
  g.beginPath();
  g.moveTo(...at(tr.cells[0]!));
  g.lineTo(...at(tr.cells[tr.cells.length - 1]!));
  g.stroke();
  g.setLineDash([]);
  const mark = (cell: number, square: boolean) => {
    const [x, y] = at(cell);
    g.lineWidth = 2.5;
    g.fillStyle = col.paper;
    g.beginPath();
    if (square) g.rect(x - 5, y - 5, 10, 10);
    else g.arc(x, y, 6, 0, 2 * Math.PI);
    g.fill();
    g.stroke();
  };
  mark(scene.parcel.row * nx + scene.parcel.col, false);
  if (scene.station) mark(scene.station.row * nx + scene.station.col, true);
}
