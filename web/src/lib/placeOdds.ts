// Server-side: the same hourly odds the page shows, for any place. Used by the widget, the guest feeds,
// the link preview and the sightings scorer.
import grid from "../../public/geomag.json";
import vis from "../../public/visibility.json";
import type { Grid } from "./geomag";
import { cachedNow } from "./nowCache";
import { hourlyOdds, type Theta } from "./odds";
import { cloudForecast } from "./places";
import { loadScorecard } from "./scorecard";
import { verdict } from "./verdict";

export type PlaceQuery = { lat: number; lon: number; name: string };

/** Reads lat, lon and name from a query string; null if they are missing or out of range. */
export function readPlace(q: URLSearchParams): PlaceQuery | null {
  const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
  if (!q.has("lat") || !q.has("lon") || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, name: (q.get("name") ?? "").replace(/[<>&"]/g, "").slice(0, 60) || `${lat.toFixed(2)}, ${lon.toFixed(2)}` };
}

export async function oddsFor(p: PlaceQuery) {
  const [{ body: now }, wx] = await Promise.all([cachedNow(), cloudForecast(p.lat, p.lon).catch(() => null)]);
  const { hours, mlat } = hourlyOdds({ th: (vis as { theta: Theta }).theta, grid: grid as Grid, lat: p.lat, lon: p.lon, issue: now.issue, dists: now.heads.map((h) => h.dist), cloud: wx?.cloud });
  const tz = wx?.timezone ?? "UTC";
  const fmt = (t: number) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(t);
  return { ...verdict(hours), hours, mlat, tz, fmt, issued: now.issue, cloudOk: !!wx, dist12: now.heads[2].dist, kpNeeded: hours.map((h) => h.kpNeeded).find((k) => k != null) ?? null };
}

/**
 * The track record that applies to a place: the backtest of "Kp k or more in the next 12 hours", where k is the
 * Kp this place's sky needs (2015-2026, every hour, models trained only on earlier years).
 */
export function trackRecord(kpNeeded: number | null) {
  const s = loadScorecard();
  if (!s || kpNeeded == null) return null;
  const k = Math.min(8, Math.max(2, Math.round(kpNeeded)));
  const r = s.kp.heads.find((x) => x.head === "12h" && x.k === k);
  if (!r) return null;
  return { k, n: r.n, events: r.events, brier: r.model, climatology: r.climatology_persistence, persistence: r.persistence,
    skill: 1 - r.model / r.climatology_persistence, bins: r.reliability.model.filter((b) => b.n >= 50), period: [s.period[0].slice(0, 10), s.period[1].slice(0, 10)] };
}
