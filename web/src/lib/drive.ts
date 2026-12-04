// "Where should I drive?": the same odds at a ring of points around you, with one Open-Meteo request for all clouds.
const R_KM = 6371;
const RAD = Math.PI / 180;
export const RINGS_KM = [25, 50, 100, 150];
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export type Spot = { lat: number; lon: number; km: number; bearing: number };

/** Point at a distance and bearing on a sphere (great circle). */
export function destination(lat: number, lon: number, km: number, bearingDeg: number): [number, number] {
  const d = km / R_KM, b = bearingDeg * RAD, f1 = lat * RAD, l1 = lon * RAD;
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return [f2 / RAD, ((((l2 / RAD) + 540) % 360) + 360) % 360 - 180];
}

/** Your spot plus 8 compass points on each ring. */
export function ringPoints(lat: number, lon: number): Spot[] {
  const out: Spot[] = [{ lat, lon, km: 0, bearing: 0 }];
  for (const km of RINGS_KM) for (let b = 0; b < 360; b += 45) {
    const [la, lo] = destination(lat, lon, km, b);
    out.push({ lat: la, lon: lo, km, bearing: b });
  }
  return out;
}

export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export type SpotWeather = { cloud: Map<number, number>; elevation: number };

/** Hourly cloud cover for many points in one request. */
export async function cloudMulti(spots: Spot[], signal?: AbortSignal): Promise<SpotWeather[]> {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${spots.map((s) => s.lat.toFixed(3)).join(",")}&longitude=${spots
    .map((s) => s.lon.toFixed(3))
    .join(",")}&hourly=cloud_cover&forecast_hours=24&past_hours=3&timeformat=unixtime`;
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error("weather failed");
  const j = await r.json();
  const arr = (Array.isArray(j) ? j : [j]) as { elevation: number; hourly: { time: number[]; cloud_cover: (number | null)[] } }[];
  return arr.map((x) => {
    const cloud = new Map<number, number>();
    x.hourly.time.forEach((t, i) => x.hourly.cloud_cover[i] != null && cloud.set(t * 1000, x.hourly.cloud_cover[i]!));
    return { cloud, elevation: x.elevation };
  });
}
