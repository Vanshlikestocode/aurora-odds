import model from "../../../../public/model.json";
import bl from "../../../../public/blend.json";
import { buildNow, type NowPayload } from "@/lib/now";
import type { ModelJson } from "@/lib/model";
import type { BlendJson } from "@/lib/blend";

export const dynamic = "force-dynamic";

// One upstream fetch per 5 minutes per server instance; the CDN caches the response for the same time.
let cache: { at: number; body: NowPayload } | null = null;

export async function GET() {
  try {
    if (!cache || Date.now() - cache.at > 300_000) cache = { at: Date.now(), body: await buildNow(model as unknown as ModelJson, bl as unknown as BlendJson) };
    return Response.json(cache.body, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" } });
  } catch (e) {
    if (cache) return Response.json({ ...cache.body, stale: true }, { headers: { "Cache-Control": "public, s-maxage=60" } });
    return Response.json({ error: "The NOAA space weather feeds did not answer. Try again in a minute.", detail: String(e).slice(0, 200) }, { status: 503 });
  }
}
