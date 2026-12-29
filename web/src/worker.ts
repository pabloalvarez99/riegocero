// The engines run here, away from the drawing thread.
import url from "./generated/engine.wasm?url";
import type { Cold } from "./cold.ts";
import { irrigation, load, waterInput, type WaterRequest } from "./engine.ts";

export type Job =
  | { kind: "water"; day: string; req: WaterRequest }
  | { kind: "uses"; reqs: WaterRequest[] }
  | { kind: "cold"; input: Float64Array; shape: [number, number, number] };

self.onmessage = async (e: MessageEvent<Job>) => {
  try {
    const engine = await load(await (await fetch(url)).arrayBuffer());
    const job = e.data;
    if (job.kind === "water") {
      self.postMessage({ ok: irrigation(engine.water(waterInput(job.req), job.req.irrigation.crop), job.day, job.req) });
    } else if (job.kind === "uses") {
      // The crop's use on each day gone, from the weather there was.
      self.postMessage({ ok: job.reqs.map((r) => irrigation(engine.water(waterInput(r), r.irrigation.crop), "", r).etc_mm) });
    } else {
      const [nx, ny, frames] = job.shape;
      const cold: Cold = { nx, ny, frames, depth: engine.cold(job.input, nx * ny * frames) };
      self.postMessage({ ok: cold });
    }
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
