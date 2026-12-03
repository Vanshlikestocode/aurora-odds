// From the Kp forecast to "can I see it from here": the visibility model (engine/auroraodds/visibility.py),
// darkness, moonlight and the cloud forecast, hour by hour.
import { darkness, moonGlare, sunAltitude } from "./astro.ts";
import { lookup, mlt, type Grid } from "./geomag.ts";
import { LEVELS } from "./model.ts";

export type Theta = { c0: number; c1: number; c2: number; c_moon: number; c_mlt: number; w0: number; w1: number; eps: number };

/** Magnetic latitude where a clear, dark sky shows aurora half the time, for a given Kp. */
export const boundary = (th: Theta, kp: number, mltH = 0, glare = 0) =>
  th.c0 - th.c1 * kp - th.c2 * kp * kp + th.c_moon * glare - th.c_mlt * Math.cos((2 * Math.PI * mltH) / 24);

/** Chance a clear, fully dark sky at |magnetic latitude| m shows aurora when Kp is kp. */
export function pTrue(th: Theta, m: number, kp: number, mltH: number, glare: number) {
  const w = Math.max(0.3, th.w0 + th.w1 * kp);
  return 0.5 * (1 + Math.tanh((0.5 * (m - boundary(th, kp, mltH, glare))) / w));
}

/** The lowest Kp (in thirds) that gives a clear dark sky here at least even odds; null if even Kp 9 does not. */
export function kpNeeded(th: Theta, m: number, mltH: number, glare: number) {
  for (const k of LEVELS) if (pTrue(th, m, k, mltH, glare) >= 0.5) return k;
  return null;
}

/** Which model head covers hour offset j from the issue hour: next 0-3 h, then 3-6, 6-9, 9-12. */
export const headFor = (j: number) => (j < 3 ? 0 : j < 6 ? 3 : j < 9 ? 4 : 5);

export type HourOdds = {
  t: number; // hour start, ms UTC
  aurora: number; // chance the aurora is in your sky if it is clear and dark
  dark: number; // 0-1
  clear: number | null; // 0-1, null when no cloud forecast
  glare: number;
  mlt: number;
  odds: number; // all together
  kpNeeded: number | null;
};

export function hourlyOdds(opts: {
  th: Theta; grid: Grid; lat: number; lon: number; issue: number; dists: number[][]; cloud?: Map<number, number>;
}): { mlat: number; hours: HourOdds[] } {
  const { th, grid, lat, lon, issue, dists, cloud } = opts;
  const [mlatSigned, mlon] = lookup(grid, lat, lon);
  const m = Math.abs(mlatSigned);
  const hours: HourOdds[] = [];
  for (let j = 0; j < 12; j++) {
    const t = issue + j * 3600_000;
    const mid = (t + 1800_000) / 1000;
    const dist = dists[headFor(j)];
    const mltH = mlt(mlon, mid);
    const glare = moonGlare(mid, lat, lon);
    let aurora = 0;
    for (let i = 0; i < LEVELS.length; i++) aurora += dist[i] * pTrue(th, m, LEVELS[i], mltH, glare);
    const dark = darkness(sunAltitude(mid, lat, lon));
    const cc = cloud?.get(t);
    const clear = cc == null ? null : Math.min(1, Math.max(0, 1 - cc / 100));
    hours.push({ t, aurora, dark, clear, glare, mlt: mltH, odds: aurora * dark * (clear ?? 1), kpNeeded: kpNeeded(th, m, mltH, glare) });
  }
  return { mlat: mlatSigned, hours };
}
