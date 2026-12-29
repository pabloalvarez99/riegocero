// "Draw your parcel" in three steps: outline, crop, irrigation.
import { handTest } from "./handfeel.ts";
import { CROPS } from "./quick.ts";
import { shade } from "./draw.ts";
import { cropName, num, t, type Key, type Lang } from "./i18n.ts";
import { areaHa, type Plot, type Point, footprint, latitude, longitude } from "./plot.ts";
import type { Scene } from "./scene.ts";
import { proposeSoil, readTile, SOURCE as SOIL_SOURCE } from "./soilmap.ts";
import { ATTRIBUTION, drawTiles, LICENCE_URL, PROVIDER_URL } from "./tiles.ts";

const STAGES = ["initial", "development", "mid", "late"];
const SYSTEMS = ["drip", "micro", "sprinkler", "furrow"];
const SOILS = ["sand", "loamy_sand", "sandy_loam", "loam", "silt_loam", "clay_loam", "clay"];

/** Kept outside the DOM so that changing language does not lose what was drawn. */
export interface Draft {
  step: 0 | 1 | 2 | 3;
  corners: Point[];
  values: Record<string, string>;
  /** Centre of the view in cells, and how many columns it shows. */
  view: { x: number; y: number; span: number };
  photo: boolean;
}

export function newDraft(scene: Scene): Draft {
  return { step: 0, corners: [], values: {}, view: { x: scene.parcel.col, y: scene.parcel.row, span: 50 }, photo: false };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function button(text: string, act: () => void): HTMLButtonElement {
  const b = el("button", text);
  b.type = "button";
  b.addEventListener("click", act);
  return b;
}

export function wizard(
  lang: Lang,
  scene: Scene,
  dem: Int16Array,
  draft: Draft,
  done: (plot: Plot) => void,
): HTMLElement {
  const tr = (k: Key, v: Record<string, string | number> = {}) => t(lang, k, v);
  const box = el("section", "", "wizard");

  const show = (focus = true) => {
    box.replaceChildren(el("h2", tr("yourPlot")));
    if (draft.step === 0) {
      box.append(el("p", tr("plotInvite")), button(tr("drawPlot"), () => go(1)));
      return;
    }
    const title = el("h3", tr((["", "step1", "step2", "step3"] as const)[draft.step] as Key));
    title.tabIndex = -1;
    box.append(title);
    if (draft.step === 1) outline();
    else form();
    // Screen readers and keyboards land on the new step.
    if (focus) title.focus();
  };
  const go = (step: Draft["step"]) => {
    draft.step = step;
    show();
  };

  const outline = () => {
    const { grid } = scene;
    box.append(el("p", tr("tapCorners"), "soft"));
    const canvas = el("canvas", "", "draw");
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", tr("drawKeys"));
    const status = el("p");
    status.setAttribute("role", "status");
    const next = button(tr("next"), () => go(2));
    const undo = button(tr("undo"), () => {
      draft.corners.pop();
      paint();
    });
    const zoom = (f: number) => () => {
      draft.view.span = Math.max(12, Math.min(grid.nx, draft.view.span * f));
      paint();
    };
    let cross: Point | null = null;
    const credit = el("p", "", "soft");

    const frame = (): [number, number, number, number] => {
      const w = draft.view.span;
      const h = (w * canvas.clientHeight) / canvas.clientWidth;
      const hold = (c: number, size: number, n: number) => (size >= n ? (n - size) / 2 : Math.max(0, Math.min(n - size, c - size / 2)));
      const x = hold(draft.view.x, w, grid.nx);
      const y = hold(draft.view.y, h, grid.ny);
      return [x, y, x + w, y + h];
    };
    const paint = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const g = canvas.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const [x0, y0, x1, y1] = frame();
      const X = (x: number) => ((x - x0) / (x1 - x0)) * w;
      const Y = (y: number) => ((y - y0) / (y1 - y0)) * h;
      g.drawImage(shade(canvas, grid, dem, null, 0), X(0), Y(0), X(grid.nx) - X(0), Y(grid.ny) - Y(0));
      if (draft.photo) drawTiles(g, grid, [x0, y0, x1, y1], w, h, () => canvas.isConnected && paint());
      const css = getComputedStyle(canvas);
      const ink = draft.photo ? "#fff" : css.getPropertyValue("--ink").trim();
      g.strokeStyle = ink;
      g.fillStyle = ink;
      g.lineWidth = 2.5;
      // A dark edge under light lines keeps them visible over the photo.
      g.shadowColor = draft.photo ? "#000" : "transparent";
      g.shadowBlur = 3;
      g.beginPath();
      draft.corners.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
      if (draft.corners.length > 2) g.closePath();
      g.stroke();
      for (const [x, y] of draft.corners) g.fillRect(X(x) - 4, Y(y) - 4, 8, 8);
      // The station, so there is something known to find one's way from.
      if (scene.station) {
        g.strokeRect(X(scene.station.col + 0.5) - 6, Y(scene.station.row + 0.5) - 6, 12, 12);
        g.font = "600 13px system-ui, sans-serif";
        g.fillText(tr("station"), X(scene.station.col + 0.5) + 10, Y(scene.station.row + 0.5) + 4);
      }
      if (cross) {
        const [cx, cy] = [X(cross[0]), Y(cross[1])];
        g.beginPath();
        g.moveTo(cx - 12, cy);
        g.lineTo(cx + 12, cy);
        g.moveTo(cx, cy - 12);
        g.lineTo(cx, cy + 12);
        g.stroke();
      }
      const ha = areaHa(draft.corners, grid.cell_m);
      status.textContent =
        draft.corners.length < 3
          ? tr("corners", { n: draft.corners.length })
          : tr("area", { n: draft.corners.length, a: num(lang, ha, ha < 10 ? 1 : 0) });
      next.disabled = draft.corners.length < 3 || ha === 0;
      undo.disabled = draft.corners.length === 0;
      if (draft.photo) {
        const source = el("a", ATTRIBUTION);
        source.href = PROVIDER_URL;
        const licence = el("a", "CC BY 4.0");
        licence.href = LICENCE_URL;
        credit.replaceChildren(source, ", ", licence);
      } else credit.replaceChildren();
    };
    const add = (p: Point) => {
      draft.corners.push([
        Math.round(Math.max(0, Math.min(grid.nx, p[0])) * 100) / 100,
        Math.round(Math.max(0, Math.min(grid.ny, p[1])) * 100) / 100,
      ]);
      paint();
    };

    // One finger: a short touch adds a corner, a longer movement drags the map.
    let from: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
    canvas.addEventListener("pointerdown", (e) => {
      const [x0, y0, x1, y1] = frame();
      from = { x: e.clientX, y: e.clientY, vx: (x0 + x1) / 2, vy: (y0 + y1) / 2, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!from) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      if (!from.moved && Math.hypot(dx, dy) < 8) return;
      from.moved = true;
      const perPx = draft.view.span / canvas.clientWidth;
      draft.view.x = from.vx - dx * perPx;
      draft.view.y = from.vy - dy * perPx;
      paint();
    });
    canvas.addEventListener("pointerup", (e) => {
      if (from && !from.moved) {
        const r = canvas.getBoundingClientRect();
        const [x0, y0, x1, y1] = frame();
        add([x0 + ((e.clientX - r.left) / r.width) * (x1 - x0), y0 + ((e.clientY - r.top) / r.height) * (y1 - y0)]);
      }
      from = null;
    });
    canvas.addEventListener("pointercancel", () => (from = null));
    canvas.addEventListener("keydown", (e) => {
      const step = draft.view.span / 40;
      const moves: Record<string, Point> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const move = moves[e.key];
      if (move) {
        const [x0, y0, x1, y1] = frame();
        cross ??= [(x0 + x1) / 2, (y0 + y1) / 2];
        cross = [cross[0] + move[0], cross[1] + move[1]];
        [draft.view.x, draft.view.y] = cross;
        paint();
      } else if (e.key === "Enter" || e.key === " ") {
        const [x0, y0, x1, y1] = frame();
        add(cross ?? [(x0 + x1) / 2, (y0 + y1) / 2]);
      } else if (e.key === "Backspace") undo.click();
      else if (e.key === "+") zoom(1 / 1.6)();
      else if (e.key === "-") zoom(1.6)();
      else return;
      e.preventDefault();
    });

    const photo = button(tr(draft.photo ? "noPhoto" : "photo"), () => {
      draft.photo = !draft.photo;
      photo.textContent = tr(draft.photo ? "noPhoto" : "photo");
      paint();
    });
    photo.className = "photo";
    const tools = el("div", "", "buttons");
    tools.append(button(tr("zoomIn"), zoom(1 / 1.6)), button(tr("zoomOut"), zoom(1.6)), undo, photo);
    const nav = el("div", "", "buttons");
    nav.append(button(tr("cancel"), () => go(0)), next);
    box.append(canvas, credit, el("p", tr("photoNote"), "photo-note"), tools, status, nav);
    new ResizeObserver(paint).observe(canvas);
  };

  const form = () => {
    const f = el("form");
    const field = (name: string, label: Key, control: HTMLInputElement | HTMLSelectElement) => {
      control.name = name;
      control.id = `plot-${name}`;
      const l = el("label", tr(label));
      l.htmlFor = control.id;
      const wrap = el("div", "", "field");
      wrap.append(l, control);
      f.append(wrap);
      control.value = draft.values[name] ?? "";
      control.addEventListener("input", () => (draft.values[name] = control.value));
      return wrap;
    };
    // Nothing is preselected: a choice nobody made must not reach the result.
    const select = (name: string, label: Key, options: [string, string][]) => {
      const s = el("select");
      s.required = true;
      for (const [value, text] of [["", tr("choose")], ...options] as [string, string][]) {
        const o = el("option", text);
        o.value = value;
        s.append(o);
      }
      field(name, label, s);
      return s;
    };
    const number = (name: string, label: Key, min: number, max: number) => {
      const i = el("input");
      i.type = "number";
      i.inputMode = "decimal";
      i.step = "any";
      i.min = String(min);
      i.max = String(max);
      i.required = true;
      return { wrap: field(name, label, i), input: i };
    };
    const words = (prefix: string, ids: string[]): [string, string][] => ids.map((id) => [id, tr(`${prefix}_${id}` as Key)]);
    const unknown: [string, string] = ["unknown", tr("dontKnow")];

    if (draft.step === 2) {
      select("crop", "crop", CROPS.map((id) => [id, cropName(lang, id)]));
      select("stage", "stage", words("stage", STAGES));
    } else {
      const system = select("system", "system", [...words("system", SYSTEMS), unknown]);
      const q = number("litres_per_hour", "emitterFlow", 0.1, 1000);
      const e = number("emitter_spacing_m", "emitterSpacing", 0.05, 30);
      const l = number("line_spacing_m", "lineSpacing", 0.05, 30);
      const rate = number("mm_per_hour", "rate", 0.05, 500);
      // A rate nobody knows is left blank: the card then gives millimetres, not minutes.
      rate.input.required = q.input.required = e.input.required = l.input.required = false;
      const fit = () => {
        const emitters = system.value === "drip" || system.value === "micro";
        const spread = system.value === "sprinkler" || system.value === "furrow";
        for (const x of [q, e, l]) x.wrap.hidden = !emitters;
        rate.wrap.hidden = !spread;
      };
      system.addEventListener("change", fit);
      fit();
      f.append(el("p", tr("blankRate"), "soft"));
      const soil = select("soil", "soil", [...words("soil", SOILS), unknown]);
      // Choosing from the drawings fills the list, where it can still be changed.
      const hand = handTest(lang, (found) => {
        soil.value = draft.values["soil"] = found;
      });
      // What the national map says at the drawn plot: proposed, never chosen for the farmer.
      const proposal = el("p", "", "soft");
      let proposed = false;
      const show = () => (hand.hidden = !(soil.value === "unknown" || (proposed && soil.value === "")));
      show();
      soil.addEventListener("input", show);
      const { grid } = scene;
      const at = footprint(draft.corners, dem, grid);
      proposeSoil(latitude(grid, at.row + 0.5), longitude(grid, at.col + 0.5), readTile).then((found) => {
        const name = [...soil.options].find((o) => o.value === found)?.text;
        if (!name) return;
        const source = el("a", "CLSoilMaps");
        source.href = SOIL_SOURCE;
        proposal.replaceChildren(tr("mapSoil", { s: name }), " ", source);
        proposed = true;
        soil.closest(".field")!.after(proposal);
        show();
      });
      f.append(hand);
      number("days_since_irrigation", "days", 0, 60).input.step = "1";
      number("rain_mm", "rain", 0, 2000);
    }
    const submit = el("button", tr(draft.step === 2 ? "next" : "compute"));
    submit.type = "submit";
    const nav = el("div", "", "buttons");
    nav.append(button(tr("back"), () => go((draft.step - 1) as Draft["step"])), submit);
    f.append(nav);
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (draft.step === 2) return go(3);
      const v = draft.values;
      const value = (k: string) => (v[k] && v[k] !== "unknown" ? v[k] : null);
      const n = (k: string) => (v[k] ? Number(v[k]) : null);
      const system = value("system");
      const emitters = system === "drip" || system === "micro";
      const spread = system === "sprinkler" || system === "furrow";
      draft.step = 0;
      done({
        corners: draft.corners,
        irrigation: {
          crop: v["crop"]!,
          stage: v["stage"]!,
          system,
          litres_per_hour: emitters ? n("litres_per_hour") : null,
          emitter_spacing_m: emitters ? n("emitter_spacing_m") : null,
          line_spacing_m: emitters ? n("line_spacing_m") : null,
          mm_per_hour: spread ? n("mm_per_hour") : null,
          soil: value("soil"),
          days_since_irrigation: Number(v["days_since_irrigation"]),
          rain_mm: Number(v["rain_mm"]),
        },
      });
    });
    box.append(f);
  };

  show(false);
  return box;
}
