import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TrustRow } from "@/components/Home";

export type Bin = { pred: number; obs: number; n: number };
export type NoaaScore = {
  n: number; events: number; raw: number; recalibrated: number; model_same_hours: number; l1_only_same_hours: number; persistence_same_hours: number;
  climatology_persistence_same_hours: number; reliability_recalibrated: Bin[];
};
export type KpRow = {
  head: string; k: number; n: number; events: number; model: number; l1_only: number; persistence: number; climatology_persistence: number;
  reliability: { model: Bin[]; l1_only: Bin[]; climatology_persistence: Bin[] }; noaa_3day?: NoaaScore; noaa_daypre?: NoaaScore;
};
export type StormPoint = { t: string; kp_now: number; kp_max3: number; p5: number; p7: number; p8: number; p7_l1: number; noaa_kp?: number | null };
export type SightLead = {
  lead_h: number; n: number; model: number; l1_only: number; persistence: number; oracle_actual_kp: number; always_average: number; noaa_n: number;
  noaa_kp_our_visibility: number; noaa_kp_view_line: number; model_same_reports: number; reliability: Bin[];
};
export type Scorecard = {
  generated: string; period: [string, string]; hours: number; blend_weights: Record<string, Record<string, number[]>>;
  kp: { heads: KpRow[]; storms: Record<string, { label: string; series: StormPoint[] }> };
  visibility: {
    theta: Record<string, number>; train: string;
    test: { n: number; seen_rate: number; leads: SightLead[]; map: { kp: number; mlat: number; seen: number; n: number }[]; boundary: { kp: number; ours: number; view_line: number }[] };
  };
};

export function loadScorecard(): Scorecard | null {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "public", "scorecard.json"), "utf8"));
  } catch {
    return null;
  }
}

export function trustRows(s: Scorecard | null): TrustRow[] {
  if (!s) return [];
  return s.kp.heads.filter((r) => r.head === "12h").map((r) => ({ k: r.k, n: r.n, bins: r.reliability.model }));
}

export const periodLabel = (s: Scorecard | null) => (s ? `${s.period[0].slice(0, 4)}-${s.period[1].slice(0, 4)}` : "");
