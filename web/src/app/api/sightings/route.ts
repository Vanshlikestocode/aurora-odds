import { createHash } from "node:crypto";
import grid from "../../../../public/geomag.json";
import vis from "../../../../public/visibility.json";
import type { Grid } from "@/lib/geomag";
import { cachedNow } from "@/lib/nowCache";
import { hourlyOdds, type Theta } from "@/lib/odds";
import { cloudForecast } from "@/lib/places";
import { key, redis, redisEnabled } from "@/lib/redis";
import { brier, calibrate, parseReport, type Report } from "@/lib/sightings";

export const dynamic = "force-dynamic";
const MAX_PER_HOUR = 6;
const KEEP = 10_000;

/** The tally of reports and how our odds have done against them. */
export async function GET() {
  if (!redisEnabled()) return Response.json({ enabled: false });
  try {
    const [raw] = await redis(["LRANGE", key("sightings"), 0, KEEP - 1]);
    const reports = (raw as string[]).map((s) => JSON.parse(s) as Report);
    return Response.json(
      { enabled: true, n: reports.length, seen: reports.filter((r) => r.seen).length, brier: brier(reports), bins: calibrate(reports),
        recent: reports.slice(0, 12).map(({ t, lat, lon, seen, odds }) => ({ t, lat, lon, seen, odds })) },
      { headers: { "Cache-Control": "public, s-maxage=60" } },
    );
  } catch {
    return Response.json({ enabled: true, error: "Reports are not loading right now." }, { status: 503 });
  }
}

/**
 * A report from someone outside. The odds stored with it are computed here, from the same forecast the page
 * showed, so they cannot be typed in. Nothing identifying is kept: location is rounded to ~10 km, and the IP is
 * only hashed into a one-hour rate-limit counter.
 */
export async function POST(req: Request) {
  if (!redisEnabled()) return Response.json({ error: "Reports are not switched on." }, { status: 503 });
  const body = parseReport(await req.json().catch(() => null));
  if (!body) return Response.json({ error: "Send lat, lon and seen (true or false)." }, { status: 400 });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const hour = Math.floor(Date.now() / 3600_000);
  const rl = `rl:${createHash("sha256").update(`${ip}:${hour}`).digest("hex").slice(0, 24)}`;
  try {
    const [count] = await redis(["INCR", rl], ["EXPIRE", rl, 3600]);
    if (Number(count) > MAX_PER_HOUR) return Response.json({ error: "Thanks, that is enough reports from here for this hour." }, { status: 429 });
    const [{ body: now }, wx] = await Promise.all([cachedNow(), cloudForecast(body.lat, body.lon).catch(() => null)]);
    const hrs = hourlyOdds({ th: (vis as { theta: Theta }).theta, grid: grid as Grid, lat: body.lat, lon: body.lon, issue: now.issue,
      dists: now.heads.map((x) => x.dist), cloud: wx?.cloud }).hours;
    const h = hrs.find((x) => x.t <= Date.now() && Date.now() < x.t + 3600_000) ?? hrs[0];
    // people only report under a clear sky, so the odds scored are "if clear", times darkness
    const report: Report = { t: Date.now(), ...body, odds: Math.round(h.aurora * h.dark * 1e4) / 1e4, aurora: h.aurora, dark: h.dark, clear: h.clear };
    await redis(["LPUSH", key("sightings"), JSON.stringify(report)], ["LTRIM", key("sightings"), 0, KEEP - 1]);
    return Response.json({ ok: true, odds: report.odds });
  } catch {
    return Response.json({ error: "Could not save the report. Try again in a minute." }, { status: 503 });
  }
}
