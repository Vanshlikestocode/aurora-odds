// The L1 model mixed with NOAA's 3-day Kp forecast (engine/auroraodds/blend.py). Weights and tables learned
// from earlier hours; with no NOAA forecast on hand the model stands alone.

export type BlendJson = { bins: number[]; weights: number[][]; tables: number[][][] };
export type SwpcKpRow = { time_tag: string; kp: number; observed?: string };

const H = 3600_000;
const utc = (s: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z");

/** NOAA's Kp (predicted, or estimated for blocks already running), max over hours [t+a, t+b); null if any is missing. */
export function noaaWindowMax(rows: SwpcKpRow[], t: number, a: number, b: number): number | null {
  const blocks = new Map(rows.map((r) => [utc(r.time_tag), Number(r.kp)]));
  const first = Math.floor((t + a * H) / (3 * H)) * 3 * H, last = Math.floor((t + (b - 1) * H) / (3 * H)) * 3 * H;
  let m = -Infinity;
  for (let s = first; s <= last; s += 3 * H) {
    const v = blocks.get(s);
    if (v == null || !Number.isFinite(v)) return null;
    m = Math.max(m, v);
  }
  return m;
}

const bin = (bins: number[], v: number) => bins.filter((x) => x < v - 1e-6).length;

export function applyBlend(bl: BlendJson, dist: number[], head: number, v: number | null) {
  if (v == null) return dist;
  const b = bin(bl.bins, v), w = bl.weights[head][b], row = bl.tables[head][b];
  return dist.map((p, i) => (1 - w) * p + w * row[i]);
}
