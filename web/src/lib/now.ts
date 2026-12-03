// Server-side: fetch NOAA SWPC and GFZ feeds, run the model, and return everything the page needs in one small
// payload. Cached by the route for 5 minutes, so every visitor shares one set of upstream requests.
import { applyBlend, noaaWindowMax, type BlendJson, type SwpcKpRow } from "./blend";
import { distributions, type ModelJson } from "./model";
import { FEATURES, featureRow, hourlyLive, knownKp, minuteFrame, type KpRow, type MagRow, type WindRow } from "./live";

const SWPC = "https://services.swpc.noaa.gov";
const UA = { "User-Agent": "aurora-odds (non-commercial; caches 5 min)" };
const H = 3600_000;

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json() as Promise<T>;
}

async function text(url: string) {
  const r = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

export type NowPayload = Awaited<ReturnType<typeof buildNow>>;

export async function buildNow(model: ModelJson, bl: BlendJson, nowMs = Date.now()) {
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
  const [mag, wind, gfz, noaaKp, ovation, hemi] = await Promise.all([
    json<MagRow[]>(`${SWPC}/json/rtsw/rtsw_mag_1m.json`),
    json<WindRow[]>(`${SWPC}/json/rtsw/rtsw_wind_1m.json`),
    json<{ datetime: string[]; Kp: number[] }>(`https://kp.gfz.de/app/json/?start=${iso(nowMs - 29 * 24 * H)}&end=${iso(nowMs)}&index=Kp`),
    json<SwpcKpRow[]>(`${SWPC}/products/noaa-planetary-k-index-forecast.json`).catch(() => []),
    json<{ "Observation Time": string; "Forecast Time": string; coordinates: [number, number, number][] }>(`${SWPC}/json/ovation_aurora_latest.json`).catch(() => null),
    text(`${SWPC}/text/aurora-nowcast-hemi-power.txt`).catch(() => ""),
  ]);
  return assemble({ model, bl, nowMs, mag, wind, gfz, noaaKp, ovation, hemi });
}

export function assemble({ model, bl, nowMs, mag, wind, gfz, noaaKp, ovation, hemi }: {
  model: ModelJson; bl: BlendJson; nowMs: number; mag: MagRow[]; wind: WindRow[]; gfz: { datetime: string[]; Kp: number[] };
  noaaKp: SwpcKpRow[];
  ovation: { "Observation Time": string; "Forecast Time": string; coordinates: [number, number, number][] } | null; hemi: string;
}) {
  const df = minuteFrame(mag, wind);
  const { hours, t, lastShifted } = hourlyLive(df);
  const kpRows: KpRow[] = gfz.datetime.map((d, i) => [d, gfz.Kp[i]]);
  const kp = knownKp(kpRows, nowMs);
  const f = featureRow(hours, kp, t);
  const x = FEATURES.map((k) => (Number.isFinite(f[k]) ? f[k] : null));
  const dists = distributions(model, x);

  const active = mag.filter((r) => r.active);
  const lastL1 = Math.max(...df.filter((r) => Number.isFinite(r.bz) || Number.isFinite(r.v)).map((r) => r.t));
  const lastV = [...df].reverse().find((r) => Number.isFinite(r.v))?.v ?? 400;
  // last 6 hours at L1, 10-minute means, for the traces
  const trace: { t: number; bz: number | null; bt: number | null; v: number | null; n: number | null }[] = [];
  for (let s = Math.floor((lastL1 - 6 * H) / 600_000) * 600_000; s <= lastL1; s += 600_000) {
    const rows = df.filter((r) => r.t >= s && r.t < s + 600_000);
    const m = (c: "bz" | "b" | "v" | "n") => {
      const v = rows.map((r) => r[c]).filter(Number.isFinite);
      return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
    };
    trace.push({ t: s, bz: m("bz"), bt: m("b"), v: m("v"), n: m("n") });
  }
  const hp = hemi.trim().split("\n").filter((l) => /^\d{4}-/.test(l)).pop()?.split(/\s+/);
  // OVATION: keep cells with a visible chance, packed as [lon, lat, value]
  const oval = ovation ? ovation.coordinates.filter((c) => c[2] >= 3 && Math.abs(c[1]) >= 35).flat() : [];
  const recentKp = [...kp].slice(-16).map(([s, k]) => ({ t: s, kp: k }));
  const noaa = noaaKp.filter((r) => r.observed === "predicted").map((r) => ({ t: Date.parse(r.time_tag + "Z"), kp: r.kp }));

  return {
    generated: nowMs,
    issue: t,
    source: active.length ? active[0].source ?? null : null,
    lastL1,
    lastShifted,
    travelMin: Math.round(1.41e6 / Math.max(lastV, 200) / 60),
    samples: df.length,
    features: Object.fromEntries(FEATURES.map((k, i) => [k, x[i] == null ? null : Math.round((x[i] as number) * 1000) / 1000])),
    heads: model.heads.map(([a, b], i) => {
      const noaa = noaaWindowMax(noaaKp, t, a, b);
      const r = (d: number[]) => d.map((p) => Math.round(p * 1e6) / 1e6);
      return { a, b, noaaKp: noaa, weight: noaa == null ? 0 : bl.weights[i][bl.bins.filter((x) => x < noaa - 1e-6).length], dist: r(applyBlend(bl, dists[i], i, noaa)), l1: r(dists[i]) };
    }),
    kp: { recent: recentKp, noaa },
    trace,
    ovation: ovation ? { observed: ovation["Observation Time"], forecast: ovation["Forecast Time"], cells: oval } : null,
    hemisphericPower: hp ? { time: hp[1]?.replace("_", "T") + "Z", north: Number(hp[2]), south: Number(hp[3]) } : null,
    model: { trainedThrough: model.trained_through, trainedHours: model.trained_hours, nets: model.nets.length },
  };
}
