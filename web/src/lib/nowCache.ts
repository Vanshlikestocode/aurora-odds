// One upstream fetch per 5 minutes per server instance, shared by /api/now and the link-preview image.
import model from "../../public/model.json";
import bl from "../../public/blend.json";
import type { BlendJson } from "./blend";
import type { ModelJson } from "./model";
import { buildNow, type NowPayload } from "./now";

let cache: { at: number; body: NowPayload } | null = null;

/** Fresh data if the feeds answer; the last good data (stale: true) if they do not and we have some. */
export async function cachedNow(): Promise<{ body: NowPayload; stale: boolean }> {
  if (cache && Date.now() - cache.at <= 300_000) return { body: cache.body, stale: false };
  try {
    cache = { at: Date.now(), body: await buildNow(model as unknown as ModelJson, bl as unknown as BlendJson) };
    return { body: cache.body, stale: false };
  } catch (e) {
    if (cache) return { body: cache.body, stale: true };
    throw e;
  }
}
