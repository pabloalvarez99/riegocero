// Satellite photo behind the drawing: EOX Sentinel-2 cloudless 2016, CC BY 4.0.
// Asked for only when the farmer presses the button, and it tells EOX which area is looked at.
import { latitude, longitude } from "./plot.ts";
import type { Grid } from "./scene.ts";

// Only the 2016 layer may be used: it is CC BY 4.0, while those from 2018 on are non-commercial.
// The words are the ones EOX requires (cloudless.eox.at/documentation/license).
export const ATTRIBUTION = "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)";
export const PROVIDER_URL = "https://cloudless.eox.at";
export const LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";

const cache = new Map<string, HTMLImageElement>();

/** Web-Mercator tile numbers, fractions included. */
export function tileAt(lat: number, lon: number, z: number): [number, number] {
  const n = 2 ** z;
  const phi = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * n];
}

/**
 * Draws the tiles covering the window `[col0, col1) x [row0, row1)` onto a canvas of
 * `w` by `h`, calling `changed` when one arrives.
 */
export function drawTiles(
  g: CanvasRenderingContext2D,
  grid: Grid,
  [col0, row0, col1, row1]: [number, number, number, number],
  w: number,
  h: number,
  changed: () => void,
): void {
  const mPerPx = ((col1 - col0) * grid.cell_m) / w;
  const lat = latitude(grid, (row0 + row1) / 2);
  const z = Math.max(9, Math.min(14, Math.round(Math.log2((156_543 * Math.cos((lat * Math.PI) / 180)) / mPerPx))));
  const [x0, y0] = tileAt(latitude(grid, row0), longitude(grid, col0), z);
  const [x1, y1] = tileAt(latitude(grid, row1), longitude(grid, col1), z);
  for (let ty = Math.floor(y0); ty <= Math.floor(y1); ty++) {
    for (let tx = Math.floor(x0); tx <= Math.floor(x1); tx++) {
      const url = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${ty}/${tx}.jpg`;
      let img = cache.get(url);
      if (!img) {
        img = new Image();
        img.referrerPolicy = "no-referrer";
        img.onload = changed;
        img.src = url;
        cache.set(url, img);
      }
      if (!img.complete || !img.naturalWidth) continue;
      // Within one tile the difference between the two projections is under a pixel.
      const px = (x: number) => ((x - x0) / (x1 - x0)) * w;
      const py = (y: number) => ((y - y0) / (y1 - y0)) * h;
      g.drawImage(img, px(tx), py(ty), px(tx + 1) - px(tx) + 0.5, py(ty + 1) - py(ty) + 0.5);
    }
  }
}
