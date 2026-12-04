import { ImageResponse } from "next/og";
import grid from "../../../public/geomag.json";
import vis from "../../../public/visibility.json";
import type { Grid } from "@/lib/geomag";
import { cachedNow } from "@/lib/nowCache";
import { hourlyOdds, type Theta } from "@/lib/odds";
import { cloudForecast } from "@/lib/places";

export const dynamic = "force-dynamic";

const C = { bg: "#05080f", surface: "#0b111c", raised: "#131b29", fg: "#e8eef4", muted: "#a6b3c4", aurora: "#7df09b", you: "#f6b35e" };

/** Link preview: tonight's odds for the shared place (1200x630). Falls back to the plain title card. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
  const name = (q.get("name") ?? "").slice(0, 48);
  let body: { name: string; best: number; at: string; bars: number[] } | null = null;
  if (q.has("lat") && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    try {
      const [{ body: now }, wx] = await Promise.all([cachedNow(), cloudForecast(lat, lon).catch(() => null)]);
      const { hours } = hourlyOdds({ th: (vis as { theta: Theta }).theta, grid: grid as Grid, lat, lon, issue: now.issue, dists: now.heads.map((h) => h.dist), cloud: wx?.cloud });
      const b = hours.reduce((m, h) => (h.odds > m.odds ? h : m), hours[0]);
      const at = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: wx?.timezone ?? "UTC" }).format(b.t) + (wx ? " local" : " UTC");
      body = { name: name || `${lat.toFixed(1)}, ${lon.toFixed(1)}`, best: Math.round(b.odds * 100), at, bars: hours.map((h) => h.odds) };
    } catch {
      body = null;
    }
  }
  const top = Math.max(0.05, ...(body?.bars ?? [0]));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, padding: 64, color: C.fg }}>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 700 }}>Aurora Odds</div>
        {body ? (
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 36, color: C.muted }}>{body.name}</div>
              <div style={{ display: "flex", fontSize: 168, color: C.aurora, lineHeight: 1 }}>{`${body.best}%`}</div>
              <div style={{ display: "flex", fontSize: 34 }}>{`best chance tonight, around ${body.at}`}</div>
            </div>
            <div style={{ display: "flex", alignItems: "flex-end", height: 240, gap: 10 }}>
              {body.bars.map((v, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-end", width: 26, height: 240, borderRadius: 13, background: C.raised, padding: 3 }}>
                  <div style={{ display: "flex", width: 20, height: Math.max(v > 0.005 ? 20 : 0, (v / top) * 234), borderRadius: 10, background: C.aurora }} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 72, maxWidth: 900 }}>Will you see the aurora tonight?</div>
        )}
        <div style={{ display: "flex", fontSize: 26, color: C.muted }}>
          <span style={{ color: C.you }}>●</span>&nbsp;Real odds from live solar-wind data, hour by hour, scored in public
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" } },
  );
}
