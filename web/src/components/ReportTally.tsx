"use client";

import { useEffect, useState } from "react";
import type { Bin } from "@/lib/sightings";

type Tally = { enabled: boolean; n?: number; seen?: number; brier?: number | null; bins?: Bin[]; error?: string };
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** How our odds have done against reports from people using the site. */
export function ReportTally() {
  const [d, setD] = useState<Tally | null>(null);
  useEffect(() => {
    fetch("/api/sightings").then((r) => r.json()).then(setD).catch(() => setD({ enabled: false }));
  }, []);
  if (!d) return <div className="mt-4 h-24 animate-pulse rounded-[var(--radius-panel)] bg-surface" />;
  if (!d.enabled) return <p className="mt-4 text-sm text-muted">Reports from the site are not switched on yet.</p>;
  if (d.error) return <p className="mt-4 text-sm text-you">{d.error}</p>;
  if (!d.n) return <p className="mt-4 text-sm text-muted">No reports yet. The first one goes here: press &quot;I see it&quot; or &quot;Clear sky, nothing&quot; on the home page when you are out.</p>;
  return (
    <div className="mt-4 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
      <p className="text-sm text-fg">
        {d.n.toLocaleString("en")} reports, {d.seen} saw it. Brier score of our odds: <span className="readout text-aurora">{d.brier?.toFixed(4)}</span>
        {d.n < 50 ? " (too few reports to judge yet)" : ""}.
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {(d.bins ?? []).map((b) => (
          <li key={b.pred} className="grid grid-cols-[4.5rem_1fr_6rem] items-center gap-3 text-sm">
            <span className="readout text-muted">said {pct(b.pred)}</span>
            <span className="relative h-3 rounded-full bg-raised">
              <span className="absolute inset-y-0 left-0 rounded-full bg-aurora" style={{ width: `${Math.max(2, b.obs * 100)}%` }} />
              <span className="absolute inset-y-[-3px] w-px bg-you" style={{ left: `${b.pred * 100}%` }} aria-hidden />
            </span>
            <span className="readout text-fg">{pct(b.obs)} of {b.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
