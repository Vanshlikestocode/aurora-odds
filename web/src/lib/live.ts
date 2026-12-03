// Live solar wind -> the model's hourly features. A line-by-line port of engine/auroraodds/live.py and the
// feature code in data.py; the parity test feeds both the same raw feeds and compares every feature.

export type MagRow = { time_tag: string; active: boolean; source?: string; bt: number | null; by_gsm: number | null; bz_gsm: number | null };
export type WindRow = { time_tag: string; active: boolean; source?: string; proton_speed: number | null; proton_density: number | null };
export type KpRow = [string, number | null];

const H = 3600_000;
const L1_TO_BOW_SHOCK_KM = 1.41e6;
const utc = (s: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z");
const nan = NaN;
const ok = (v: number) => !Number.isNaN(v);

type Minute = { t: number; b: number; by: number; bz: number; v: number; n: number };

export function minuteFrame(mag: MagRow[], wind: WindRow[]): Minute[] {
  const rows = new Map<number, Minute>();
  const get = (t: number) => rows.get(t) ?? rows.set(t, { t, b: nan, by: nan, bz: nan, v: nan, n: nan }).get(t)!;
  const num = (x: number | null | undefined) => (x == null ? nan : Number(x));
  // a minute listed twice keeps its first listing (the feed is newest-first), as in live.py
  const seenM = new Set<number>(), seenW = new Set<number>();
  for (const r of mag) {
    const t = utc(r.time_tag);
    if (r.active && !seenM.has(t)) { seenM.add(t); Object.assign(get(t), { b: num(r.bt), by: num(r.by_gsm), bz: num(r.bz_gsm) }); }
  }
  for (const r of wind) {
    const t = utc(r.time_tag);
    if (r.active && !seenW.has(t)) { seenW.add(t); Object.assign(get(t), { v: num(r.proton_speed), n: num(r.proton_density) }); }
  }
  return [...rows.values()].sort((a, b) => a.t - b.t);
}

/** Fill gaps forward then backward, each at most `limit` steps (pandas ffill(limit).bfill(limit)). */
function fillLimited(x: number[], limit: number) {
  const f = x.slice();
  let last = nan, run = 0;
  for (let i = 0; i < f.length; i++) {
    if (ok(x[i])) { last = x[i]; run = 0; } else if (ok(last) && run < limit) { f[i] = last; run++; } else run++;
  }
  const g = f.slice();
  let next = nan; run = 0;
  for (let i = g.length - 1; i >= 0; i--) {
    if (ok(f[i])) { next = f[i]; run = 0; } else if (ok(next) && run < limit) { g[i] = next; run++; } else run++;
  }
  return g;
}

export type Hour = { b: number; by: number; bz: number; v: number; n: number; p: number };

/** Shift each minute to the bow shock, average per hour. Returns the hours before t, and the issue hour t (ms). */
export function hourlyLive(df: Minute[]): { hours: Map<number, Hour>; t: number; lastShifted: number } {
  const v = fillLimited(df.map((r) => r.v), 10);
  const shifted = df.map((r, i) => {
    const vv = ok(v[i]) ? Math.max(v[i], 200) : nan;
    return { ...r, t: r.t + (ok(vv) ? (L1_TO_BOW_SHOCK_KM / vv) * 1000 : H) };
  });
  const lastShifted = Math.max(...shifted.map((r) => r.t));
  const t = Math.floor(lastShifted / H) * H;
  const acc = new Map<number, Record<string, [number, number]>>();
  for (const r of shifted) {
    const k = Math.floor(r.t / H) * H;
    const a = acc.get(k) ?? acc.set(k, { b: [0, 0], by: [0, 0], bz: [0, 0], v: [0, 0], n: [0, 0] }).get(k)!;
    for (const c of ["b", "by", "bz", "v", "n"] as const) if (ok(r[c])) { a[c][0] += r[c]; a[c][1]++; }
  }
  const hours = new Map<number, Hour>();
  for (const [k, a] of acc) {
    if (k >= t) continue;
    const m = (c: string) => (a[c][1] >= 20 ? a[c][0] / a[c][1] : nan); // a mostly empty hour is a gap, as in OMNI
    const hr = { b: m("b"), by: m("by"), bz: m("bz"), v: m("v"), n: m("n"), p: nan };
    hr.p = 2e-6 * hr.n * hr.v ** 2;
    hours.set(k, hr);
  }
  return { hours, t, lastShifted };
}

export function knownKp(rows: KpRow[], nowMs: number): Map<number, number> {
  const m = new Map<number, number>();
  for (const [ts, k] of rows) {
    const t = utc(ts);
    if (k != null && k >= 0 && t + 3 * H <= nowMs) m.set(t, Number(k));
  }
  return new Map([...m].sort((a, b) => a[0] - b[0]));
}

export const newell = (v: number, by: number, bz: number) => {
  const bt = Math.sqrt(by * by + bz * bz);
  const th = Math.atan2(by, bz);
  return 1e-4 * Math.abs(v) ** (4 / 3) * bt ** (2 / 3) * Math.abs(Math.sin(th / 2)) ** (8 / 3);
};

export const FEATURES = [
  "nc_1", "nc_3", "nc_6", "nc_12", "nc_24", "bz_1", "bz_min3", "bz_3", "by_1", "b_1", "v_1", "v_max6", "n_1", "p_1", "p_max3",
  "kp_last", "kp_max24", "kp_mean24", "kp_27", "kp_27max12", "kp_mean27d", "doy_s", "doy_c", "ut_s", "ut_c", "gap",
] as const;

const agg = (xs: number[], f: (v: number[]) => number) => {
  const v = xs.filter(ok);
  return v.length ? f(v) : nan;
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const max = (v: number[]) => Math.max(...v);
const min = (v: number[]) => Math.min(...v);

function dayOfYear(ms: number) {
  const d = new Date(ms);
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
}

/** Feature vector at issue hour t (same order as FEATURES). */
export function featureRow(hours: Map<number, Hour>, kp: Map<number, number>, t: number): Record<string, number> {
  const N = 28 * 24 + 2;
  const idx = Array.from({ length: N }, (_, i) => t - (N - 1 - i) * H);
  // reindex + ffill(limit=3) per column
  const col = (c: keyof Hour) => {
    const raw = idx.map((k) => hours.get(k)?.[c] ?? nan);
    const out = raw.slice();
    let last = nan, run = 0;
    for (let i = 0; i < raw.length; i++) {
      if (ok(raw[i])) { last = raw[i]; run = 0; } else if (ok(last) && run < 3) { out[i] = last; run++; } else run++;
    }
    return out;
  };
  const [b, by, bz, v, n, p] = (["b", "by", "bz", "v", "n", "p"] as const).map(col);
  const nc = idx.map((_, i) => Math.log1p(newell(v[i], by[i], bz[i])));
  const T = N - 1; // position of t; "past" = up to T-1
  const last = (x: number[], w: number) => x.slice(T - w, T);
  const kpStarts = [...kp.keys()];
  // Kp of the block containing each hour (block start <= hour < start + 3h)
  const kpHour = idx.map((k) => {
    let best = nan;
    for (const s of kpStarts) if (s <= k && k - s <= 3 * H) best = kp.get(s)!; // pandas tolerance is inclusive
    return best;
  });
  // latest block that ended by each hour; kpLast may come from before the window, kh only from ends inside it
  const ends = kpStarts.map((s) => [s + 3 * H, kp.get(s)!] as const);
  const latestEnded = (k: number, from: number) => {
    let best = nan;
    for (const [e, val] of ends) if (e <= k && e >= from) best = val;
    return best;
  };
  const kh = idx.map((k) => latestEnded(k, idx[0]));
  const doy = dayOfYear(t);
  const ut = new Date(t).getUTCHours();
  const f: Record<string, number> = {
    nc_1: nc[T - 1],
    nc_3: agg(last(nc, 3), mean), nc_6: agg(last(nc, 6), mean), nc_12: agg(last(nc, 12), mean), nc_24: agg(last(nc, 24), mean),
    bz_1: bz[T - 1], bz_min3: agg(last(bz, 3), min), bz_3: agg(last(bz, 3), mean), by_1: by[T - 1], b_1: b[T - 1],
    v_1: v[T - 1], v_max6: agg(last(v, 6), max), n_1: Math.log1p(n[T - 1]), p_1: Math.log1p(p[T - 1]),
    p_max3: Math.log1p(agg(last(p, 3), max)),
    kp_last: latestEnded(t, -Infinity),
    kp_max24: agg(kh.slice(T - 23, T + 1), max), kp_mean24: agg(kh.slice(T - 23, T + 1), mean),
    kp_27: kpHour[T - 648],
    kp_27max12: agg(kpHour.slice(T - 648, T - 636), max),
    kp_mean27d: kh.slice(T - 647, T + 1).filter(ok).length >= 24 ? agg(kh.slice(T - 647, T + 1), mean) : nan,
    doy_s: Math.sin((2 * Math.PI * doy) / 365.25), doy_c: Math.cos((2 * Math.PI * doy) / 365.25),
    ut_s: Math.sin((2 * Math.PI * ut) / 24), ut_c: Math.cos((2 * Math.PI * ut) / 24),
    gap: ok(bz[T - 1]) && ok(v[T - 1]) ? 0 : 1,
  };
  return f;
}
