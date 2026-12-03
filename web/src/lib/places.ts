import type { Place } from "@/components/Globe";

export const DEFAULT_PLACE: Place = { name: "Tromsø, Norway", lat: 69.65, lon: 18.96 };

// Quick picks: where people actually chase the aurora, north and south
export const PICKS: Place[] = [
  DEFAULT_PLACE,
  { name: "Fairbanks, Alaska", lat: 64.84, lon: -147.72 },
  { name: "Reykjavík, Iceland", lat: 64.15, lon: -21.94 },
  { name: "Edinburgh, Scotland", lat: 55.95, lon: -3.19 },
  { name: "Minneapolis, USA", lat: 44.98, lon: -93.27 },
  { name: "Queenstown, New Zealand", lat: -45.03, lon: 168.66 },
];

export type GeoResult = { name: string; latitude: number; longitude: number; country?: string; admin1?: string };

export async function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, { signal });
  if (!r.ok) throw new Error("search failed");
  const j = (await r.json()) as { results?: GeoResult[] };
  return (j.results ?? []).map((g) => ({
    name: [g.name, g.admin1 && g.admin1 !== g.name ? g.admin1 : null, g.country].filter(Boolean).join(", "),
    lat: g.latitude,
    lon: g.longitude,
  }));
}

export type Weather = { cloud: Map<number, number>; timezone: string };

/** Hourly total cloud cover for the next day (Open-Meteo, free, no key). */
export async function cloudForecast(lat: number, lon: number, signal?: AbortSignal): Promise<Weather> {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=cloud_cover&forecast_hours=24&past_hours=3&timezone=auto&timeformat=unixtime`;
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error("weather failed");
  const j = (await r.json()) as { timezone: string; hourly: { time: number[]; cloud_cover: (number | null)[] } };
  const cloud = new Map<number, number>();
  j.hourly.time.forEach((t, i) => j.hourly.cloud_cover[i] != null && cloud.set(t * 1000, j.hourly.cloud_cover[i]!));
  return { cloud, timezone: j.timezone };
}

export const fmtCoord = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? "E" : "W"}`;
