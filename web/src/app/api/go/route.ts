import { oddsFor, readPlace, trackRecord } from "@/lib/placeOdds";
import { GO, MAYBE } from "@/lib/verdict";

export const dynamic = "force-dynamic";
const CORS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800" };

/** Tonight's go/no-go for a place as JSON, for operators' own sites, chat bots or Zapier. Nothing is stored. */
export async function GET(req: Request) {
  const place = readPlace(new URL(req.url).searchParams);
  if (!place) return Response.json({ error: "Pass lat, lon (and optionally name)." }, { status: 400, headers: CORS });
  try {
    const o = await oddsFor(place);
    const r = (x: number) => Math.round(x * 1000) / 1000;
    return Response.json({
      place, verdict: o.verdict, thresholds: { go: GO, maybe: MAYBE }, timezone: o.tz, issued: new Date(o.issued).toISOString(),
      best: o.best && { time: new Date(o.best.t).toISOString(), local: o.fmt(o.best.t), odds: r(o.best.odds), aurora_if_clear: r(o.best.aurora), clear: o.best.clear == null ? null : r(o.best.clear) },
      hours: o.hours.map((h) => ({ time: new Date(h.t).toISOString(), odds: r(h.odds), aurora_if_clear: r(h.aurora), dark: r(h.dark), clear: h.clear == null ? null : r(h.clear) })),
      kp_needed: o.kpNeeded, track_record: trackRecord(o.kpNeeded),
    }, { headers: CORS });
  } catch {
    return Response.json({ error: "The space-weather feeds are not answering. Try again in a few minutes." }, { status: 503, headers: CORS });
  }
}
