// "I saw it / I didn't" reports: validation, privacy rounding, and the calibration of our odds against them.
export type Report = { t: number; lat: number; lon: number; seen: boolean; odds: number; aurora: number; dark: number; clear: number | null };
export type Bin = { pred: number; obs: number; n: number };

/** Validates a POST body. Location is rounded to 0.1 degree (about 10 km) before anything is stored. */
export function parseReport(b: unknown): { lat: number; lon: number; seen: boolean } | null {
  if (!b || typeof b !== "object") return null;
  const { lat, lon, seen } = b as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lon !== "number" || typeof seen !== "boolean") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10, seen };
}

/** When we said X%, how often did people see it (10 bins). */
export function calibrate(reports: Report[]): Bin[] {
  const acc = Array.from({ length: 10 }, () => ({ p: 0, y: 0, n: 0 }));
  for (const r of reports) {
    const a = acc[Math.min(9, Math.floor(r.odds * 10))];
    a.p += r.odds; a.y += r.seen ? 1 : 0; a.n++;
  }
  return acc.filter((a) => a.n).map((a) => ({ pred: a.p / a.n, obs: a.y / a.n, n: a.n }));
}

export const brier = (reports: Report[]) =>
  reports.length ? reports.reduce((s, r) => s + (r.odds - (r.seen ? 1 : 0)) ** 2, 0) / reports.length : null;
