"use client";

import { useEffect, useState } from "react";

// The scheduled GitHub Action commits these files; the page reads them straight from the repository.
export const LIVE_URL = "https://raw.githubusercontent.com/Vanshlikestocode/aurora-odds/main/live/scores.json";

type Live = {
  updated: string;
  logged: number;
  scored: number;
  summary: { k: number; n: number; events: number; model: number; noaa: number | null; persistence: number }[];
  recent: { issue: string; k: number; p_model: number; noaa_kp: number | null; kp_now: number; kp_max: number; hit: boolean }[];
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function LiveLog() {
  const [d, setD] = useState<Live | null>(null);
  const [state, setState] = useState<"loading" | "none" | "ok">("loading");
  useEffect(() => {
    fetch(LIVE_URL, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { setD(j); setState("ok"); })
      .catch(() => setState("none"));
  }, []);
  if (state === "loading") return <div className="mt-4 h-32 animate-pulse rounded-[var(--radius-panel)] bg-surface" />;
  if (state === "none" || !d) return <p className="mt-4 rounded-[var(--radius-panel)] border border-line bg-surface p-4 text-sm text-muted">The live log could not be read right now. It is kept in the repository under live/.</p>;
  return (
    <div className="mt-4 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
      <p className="text-sm text-muted">
        {d.logged.toLocaleString("en")} forecasts logged, {d.scored.toLocaleString("en")} scored. Updated {d.updated.slice(0, 16).replace("T", " ")} UTC.
      </p>
      {d.scored === 0 ? (
        <p className="mt-2 text-sm text-fg">The first forecasts are waiting for their 12-hour window to close and for GFZ to publish the Kp.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-muted"><tr className="border-b border-line"><th className="py-2 font-normal">Kp, next 12 h</th><th className="font-normal">Scored</th><th className="font-normal">Happened</th><th className="font-normal">Aurora Odds</th><th className="font-normal">NOAA (yes/no)</th><th className="font-normal">Persistence</th></tr></thead>
            <tbody className="readout">
              {d.summary.map((s) => (
                <tr key={s.k} className="border-b border-line"><td className="py-1.5">{s.k}+</td><td>{s.n}</td><td>{s.events}</td><td className="text-aurora">{s.model.toFixed(4)}</td><td>{s.noaa == null ? "n/a" : s.noaa.toFixed(4)}</td><td>{s.persistence.toFixed(4)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d.recent.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1 text-sm">
          {d.recent.slice(0, 8).map((r) => (
            <li key={r.issue + r.k} className="readout text-muted">
              {r.issue.slice(0, 16).replace("T", " ")}Z · said {pct(r.p_model)} for Kp {r.k}+ · measured max {r.kp_max.toFixed(1)} · <span className={r.hit ? "text-aurora" : "text-fg"}>{r.hit ? "happened" : "did not"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
