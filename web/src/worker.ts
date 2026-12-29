// The engines run here, away from the drawing thread.
import url from "./generated/engine.wasm?url";
import { irrigation, load, waterInput, type WaterRequest } from "./engine.ts";

self.onmessage = async (e: MessageEvent<{ day: string; req: WaterRequest }>) => {
  try {
    const { day, req } = e.data;
    const engine = await load(await (await fetch(url)).arrayBuffer());
    self.postMessage({ ok: irrigation(engine.water(waterInput(req), req.irrigation.crop), day, req) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
