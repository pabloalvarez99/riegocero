// The picture of the project: at night, cold air runs down the valley and fills the low ground.
import { COARSEN, depthAt, STEP_MIN, type Cold } from "./cold.ts";
import { num, t, type Key, type Lang } from "./i18n.ts";
import { clock, type Scene } from "./scene.ts";
import { bestTransect, type Transect } from "./transect.ts";

// A night panel in both themes: the scene is a night, and light on dark reads in sunlight.
const SKY = "#111a2b";
const LAND = "#2a2620";
const EDGE = "#d9cda8";
const AIR = "111, 192, 255";
const FLAG = "#ffd27a";

function surface(c: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const [w, h] = [c.clientWidth, c.clientHeight];
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [g, w, h];
}

function side(c: HTMLCanvasElement, scene: Scene, tr: Transect, cold: Cold, pos: number, label: string): number {
  const [g, w, h] = surface(c);
  g.fillStyle = SKY;
  g.fillRect(0, 0, w, h);
  const n = tr.cells.length;
  let lo = Infinity;
  let hi = -Infinity;
  for (const z of tr.elev) {
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  // Scaled to the valley floor: the cold layer is tens of metres, and higher hills may leave
  // the picture at the top.
  const perM = (h * 0.66) / Math.max(30, Math.min(160, hi - lo));
  const X = (i: number) => (i / (n - 1)) * w;
  const Y = (z: number) => h - 14 - (z - lo) * perM;
  const depth = Array.from({ length: n }, (_, i) => {
    const cell = tr.cells[i]!;
    return depthAt(cold, cell % scene.grid.nx, Math.floor(cell / scene.grid.nx), pos);
  });

  // The cold layer, at the same vertical scale as the ground, densest near it.
  for (const [share, alpha] of [[1, 0.4], [0.6, 0.3], [0.3, 0.3]] as const) {
    g.beginPath();
    for (let i = 0; i < n; i++) g.lineTo(X(i), Y(tr.elev[i]! + depth[i]! * share));
    for (let i = n - 1; i >= 0; i--) g.lineTo(X(i), Y(tr.elev[i]!));
    g.fillStyle = `rgba(${AIR}, ${alpha})`;
    g.fill();
  }
  g.beginPath();
  for (let i = 0; i < n; i++) g.lineTo(X(i), Y(tr.elev[i]! + depth[i]!));
  g.strokeStyle = `rgba(${AIR}, 0.9)`;
  g.lineWidth = 1;
  g.stroke();

  // Flecks slide downhill inside the layer while the night advances. They show which way the
  // ground drops, not a computed speed.
  g.fillStyle = "#e8f6ff";
  for (let k = 0; k < 70; k++) {
    const start = ((k * 0.6180339887) % 1) * (n - 1);
    const i = Math.round(start);
    const fall = tr.elev[Math.max(0, i - 3)]! - tr.elev[Math.min(n - 1, i + 3)]!;
    if (Math.abs(fall) < 4) continue;
    const phase = (pos * 0.9 + k * 0.37) % 1;
    const at = Math.max(0, Math.min(n - 1, start + Math.sign(fall) * phase * 7));
    const j = Math.round(at);
    if (depth[j]! < 2) continue;
    g.globalAlpha = Math.sin(Math.PI * phase) * 0.9;
    g.fillRect(X(at) - 1.5, Y(tr.elev[j]! + depth[j]! * 0.45) - 1, 3, 2);
  }
  g.globalAlpha = 1;

  g.beginPath();
  g.moveTo(0, h);
  for (let i = 0; i < n; i++) g.lineTo(X(i), Y(tr.elev[i]!));
  g.lineTo(w, h);
  g.closePath();
  g.fillStyle = LAND;
  g.fill();
  g.beginPath();
  for (let i = 0; i < n; i++) g.lineTo(X(i), Y(tr.elev[i]!));
  g.strokeStyle = EDGE;
  g.lineWidth = 1.5;
  g.stroke();

  const [px, py] = [X(tr.parcel), Y(tr.elev[tr.parcel]!)];
  g.strokeStyle = g.fillStyle = FLAG;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(px, py - 54);
  g.stroke();
  g.beginPath();
  g.moveTo(px, py - 54);
  g.lineTo(px + 14, py - 49);
  g.lineTo(px, py - 44);
  g.fill();
  g.font = "600 14px system-ui, sans-serif";
  const flip = px + 18 + g.measureText(label).width > w;
  g.textAlign = flip ? "right" : "left";
  g.fillText(label, px + (flip ? -6 : 18), py - 48);
  return Math.max(1, Math.round(perM / (w / ((n - 1) * tr.step_m))));
}

/** Terrain from above with the light from the north-west, on the cold air's grid, drawn once. */
function relief(scene: Scene, dem: Int16Array, cold: Cold): Float32Array {
  const { nx, ny, cell_m } = scene.grid;
  const out = new Float32Array(cold.nx * cold.ny);
  for (let j = 0; j < cold.ny; j++) {
    for (let i = 0; i < cold.nx; i++) {
      const [x, y] = [i * COARSEN, j * COARSEN];
      const east = dem[y * nx + Math.min(x + COARSEN, nx - 1)]! - dem[y * nx + Math.max(x - COARSEN, 0)]!;
      const south = dem[Math.min(y + COARSEN, ny - 1) * nx + x]! - dem[Math.max(y - COARSEN, 0) * nx + x]!;
      out[j * cold.nx + i] = Math.max(0.55, Math.min(1.9, 1 - ((east + south) / (4 * cell_m)) * 1.8));
    }
  }
  return out;
}

function above(c: HTMLCanvasElement, scene: Scene, light: Float32Array, tr: Transect, cold: Cold, pos: number): void {
  const [g, w, h] = surface(c);
  const { nx, ny } = scene.grid;
  // One pixel per computed cell, stretched by the browser: a phone redraws this every frame.
  const cells = cold.nx * cold.ny;
  const k = Math.min(cold.frames - 1, Math.floor(pos));
  const next = Math.min(cold.frames - 1, k + 1);
  const f = pos - k;
  const img = new ImageData(cold.nx, cold.ny);
  for (let i = 0; i < cells; i++) {
    const d = cold.depth[k * cells + i]! * (1 - f) + cold.depth[next * cells + i]! * f;
    // Opacity grows fast for the first metres and saturates around thirty.
    const a = d < 0.5 ? 0 : Math.min(0.92, Math.sqrt(d / 34));
    const shade = light[i]! * (1 - a);
    img.data[i * 4] = 52 * shade + 111 * a;
    img.data[i * 4 + 1] = 47 * shade + 192 * a;
    img.data[i * 4 + 2] = 38 * shade + 255 * a;
    img.data[i * 4 + 3] = 255;
  }
  const off = document.createElement("canvas");
  off.width = cold.nx;
  off.height = cold.ny;
  off.getContext("2d")!.putImageData(img, 0, 0);
  g.drawImage(off, 0, 0, w, h);
  const at = (col: number, row: number): [number, number] => [((col + 0.5) / nx) * w, ((row + 0.5) / ny) * h];
  const cell = (i: number) => at(i % nx, Math.floor(i / nx));
  g.strokeStyle = EDGE;
  g.lineWidth = 1;
  g.setLineDash([4, 4]);
  g.beginPath();
  g.moveTo(...cell(tr.cells[0]!));
  g.lineTo(...cell(tr.cells[tr.cells.length - 1]!));
  g.stroke();
  g.setLineDash([]);
  g.lineWidth = 2.5;
  g.strokeStyle = FLAG;
  g.beginPath();
  g.arc(...at(scene.parcel.col, scene.parcel.row), 6, 0, 2 * Math.PI);
  g.stroke();
  if (!scene.station) return;
  const [sx, sy] = at(scene.station.col, scene.station.row);
  g.strokeStyle = "#fff";
  g.strokeRect(sx - 5, sy - 5, 10, 10);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

/**
 * The animated night. `night` resolves with the computed pictures; `startMin` is the time of
 * the first one. `stop` ends the animation and its observers.
 */
export function coldView(
  lang: Lang,
  scene: Scene,
  dem: Int16Array,
  night: Promise<Cold>,
  startMin: number,
  parcel: string,
  onParcel: string,
): { element: HTMLElement; stop: () => void } {
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  const element = el("div", "", "coldview");
  const status = el("p", tr("computingNight"));
  status.setAttribute("role", "status");
  element.append(status);
  let stop = () => {};
  let gone = false;

  night.then(
    (cold) => {
      if (gone) return;
      const cut = bestTransect(dem, scene.grid.nx, scene.grid.ny, scene.grid.cell_m, scene.parcel.col, scene.parcel.row);
      const light = relief(scene, dem, cold);
      const sideCanvas = el("canvas", "", "night-side");
      sideCanvas.setAttribute("role", "img");
      const planCanvas = el("canvas", "", "night-plan");
      planCanvas.setAttribute("role", "img");
      planCanvas.setAttribute("aria-label", tr("coldPlan"));
      planCanvas.style.aspectRatio = `${scene.grid.nx} / ${scene.grid.ny}`;
      const now = el("p", "", "night-now");
      const stretch = el("figcaption");
      const controls = el("div", "", "controls");
      const play = el("button", tr("play"));
      play.type = "button";
      const slider = el("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = String(cold.frames - 1);
      slider.step = "any";
      slider.setAttribute("aria-label", tr("hour"));
      controls.append(play, slider);

      // At rest, show the picture with most cold air over the parcel.
      const over = (p: number) => depthAt(cold, scene.parcel.col, scene.parcel.row, p);
      let pos = 0;
      for (let k = 1; k < cold.frames; k++) if (over(k) > over(pos)) pos = k;

      const show = () => {
        const time = clock(startMin + pos * STEP_MIN);
        slider.value = String(pos);
        slider.setAttribute("aria-valuetext", time);
        now.textContent = tr("overParcel", { t: time, p: onParcel, d: num(lang, over(pos), 0) });
        const x = side(sideCanvas, scene, cut, cold, pos, parcel);
        stretch.textContent = `${tr("coldWhat", { m: scene.grid.cell_m * COARSEN })} ${tr("stretched", { x })}`;
        sideCanvas.setAttribute("aria-label", `${now.textContent} ${stretch.textContent}`);
        above(planCanvas, scene, light, cut, cold, pos);
      };
      let frame = 0;
      let timer = 0;
      const halt = () => {
        cancelAnimationFrame(frame);
        clearInterval(timer);
        frame = timer = 0;
        play.textContent = tr("play");
      };
      const run = () => {
        const end = cold.frames - 1;
        play.textContent = tr("pause");
        if (pos >= end - 0.01) pos = 0;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
          // One still picture per hour instead of continuous movement.
          pos = Math.floor(pos);
          show();
          timer = window.setInterval(() => {
            pos = Math.min(end, pos + 2);
            show();
            if (pos >= end) halt();
          }, 1500);
          return;
        }
        let last = performance.now();
        const tick = (ms: number) => {
          // The whole night in twenty seconds.
          pos = Math.min(end, pos + (Math.min(100, ms - last) / 20_000) * end);
          last = ms;
          show();
          if (pos >= end) halt();
          else frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      };
      play.addEventListener("click", () => (frame || timer ? halt() : run()));
      slider.addEventListener("input", () => {
        halt();
        pos = Number(slider.value);
        show();
      });

      const sideFig = el("figure");
      sideFig.append(sideCanvas, stretch);
      const planFig = el("figure");
      planFig.append(planCanvas, el("figcaption", `${tr("madeUp")} ${tr("coldPlan")} ○ ${parcel}${scene.station ? ` · □ ${tr("station")}` : ""}`));
      element.replaceChildren(el("p", tr("coldCaveat"), "soft"), now, sideFig, controls, planFig);

      const resize = new ResizeObserver(show);
      resize.observe(sideCanvas);
      // Play once when it first comes into view, unless movement is unwanted.
      const seen = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          seen.disconnect();
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
            pos = 0;
            run();
          }
        },
        { threshold: 0.6 },
      );
      seen.observe(sideCanvas);
      stop = () => {
        halt();
        resize.disconnect();
        seen.disconnect();
      };
    },
    () => (status.textContent = tr("nightFailed")),
  );

  return {
    element,
    stop: () => {
      gone = true;
      stop();
    },
  };
}
