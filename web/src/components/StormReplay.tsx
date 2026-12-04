"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Globe, type Overlay } from "./Globe";
import { lookup, mlt, type Grid } from "@/lib/geomag";
import { edgeLine, viewLine } from "@/lib/lines";
import { boundary, type Theta } from "@/lib/odds";

type Hour = { t: string; kp: number; kp_ours: number; p7: number; noaa_kp: number | null; reports: [number, number, number][] };
type Storm = { key: string; label: string; hours: Hour[] };

const f1 = (x: number | null) => (x == null ? "n/a" : x.toFixed(1));

/**
 * A 2024 superstorm, hour by hour, on the globe: where people reported seeing the aurora (green) or a clear sky
 * without it (grey), our edge from the forecast made an hour earlier, and the view line at NOAA's forecast Kp.
 */
export function StormReplay({ grid, theta, red }: { grid: Grid; theta: Theta; red: boolean }) {
  const [storms, setStorms] = useState<Storm[] | null>(null);
  const [which, setWhich] = useState(0);
  const [i, setI] = useState(6);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    fetch("/replay.json").then((r) => r.json()).then(setStorms).catch(() => setStorms([]));
  }, []);
  const storm = storms?.[which];
  const n = storm?.hours.length ?? 0;
  useEffect(() => {
    if (!playing || !n) return;
    const id = setInterval(() => setI((x) => (x + 1) % n), 900);
    return () => clearInterval(id);
  }, [playing, n]);

  const h = storm?.hours[Math.min(i, n - 1)];
  const tMs = h ? Date.parse(h.t) + 1800_000 : 0;
  const lines = useMemo(() => {
    if (!h) return [];
    const out: NonNullable<Overlay["lines"]> = [{ pts: edgeLine(grid, theta, h.kp_ours, tMs / 1000, 1), kind: "ours" }];
    if (h.noaa_kp != null) out.push({ pts: edgeLine(grid, null, h.noaa_kp, tMs / 1000, 1), kind: "noaa" });
    return out;
  }, [grid, theta, h, tMs]);

  // of the people who saw it this hour, how many stood equatorward of each line
  const tally = useMemo(() => {
    if (!h) return null;
    let seen = 0, missed = 0, pastOurs = 0, pastNoaa = 0;
    for (const [la, lo, s] of h.reports) {
      if (!s) { missed++; continue; }
      seen++;
      const [ml, mo] = lookup(grid, la, lo);
      if (Math.abs(ml) < boundary(theta, h.kp_ours, mlt(mo, tMs / 1000), 0)) pastOurs++;
      if (h.noaa_kp != null && Math.abs(ml) < viewLine(h.noaa_kp)) pastNoaa++;
    }
    return { seen, missed, pastOurs, pastNoaa };
  }, [h, grid, theta, tMs]);

  if (!storms) return <div className="h-[520px] animate-pulse rounded-[var(--radius-panel)] bg-surface" />;
  if (!storm || !h || !tally) return <p className="text-muted">The replay data could not be loaded.</p>;
  const time = `${h.t.slice(8, 10)} ${storm.label.includes("May") ? "May" : "Oct"} ${h.t.slice(11, 16)} UTC`;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="relative h-[420px] min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-line bg-bg sm:h-[520px]">
        <Globe
          place={null}
          centre={{ lat: 52, lon: -45 }}
          ovalCells={null}
          red={red}
          timeMs={tMs}
          overlay={{ lines, dots: h.reports.map(([lat, lon, s]) => ({ lat, lon, seen: !!s })) }}
          ariaLabel={`${storm.label} at ${time}: ${tally.seen} reports saw aurora, ${tally.missed} did not`}
        />
        <p className="glass readout absolute left-3 top-3 rounded-[var(--radius-chip)] px-2 py-1 text-sm text-fg">{time}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div role="tablist" aria-label="Storm" className="flex flex-wrap gap-2">
          {storms.map((s, k) => (
            <button key={s.key} role="tab" aria-selected={k === which} onClick={() => { setWhich(k); setI(6); setPlaying(false); }}
              className={`h-9 rounded-[var(--radius-chip)] border px-3 text-sm ${k === which ? "border-aurora text-aurora" : "border-line text-muted hover:text-fg"}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause the storm" : "Play the storm"}
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-edge text-fg hover:border-fg">
            {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
          </button>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Hour of the storm</span>
            <input type="range" min={0} max={n - 1} value={Math.min(i, n - 1)} onChange={(e) => { setPlaying(false); setI(Number(e.target.value)); }}
              aria-valuetext={time} className="h-6 w-full accent-[var(--color-aurora)]" />
          </label>
        </div>
        <dl className="grid grid-cols-3 gap-2">
          <div className="rounded-[var(--radius-chip)] bg-raised px-2 py-1.5"><dt className="text-[0.6875rem] text-muted">Measured Kp</dt><dd className={`readout text-lg ${h.kp >= 7 ? "text-storm" : "text-fg"}`}>{f1(h.kp)}</dd></div>
          <div className="rounded-[var(--radius-chip)] bg-raised px-2 py-1.5"><dt className="text-[0.6875rem] text-muted">Ours, 1 h before</dt><dd className="readout text-lg text-aurora">{f1(h.kp_ours)}</dd></div>
          <div className="rounded-[var(--radius-chip)] bg-raised px-2 py-1.5"><dt className="text-[0.6875rem] text-muted">NOAA forecast</dt><dd className="readout text-lg text-you">{f1(h.noaa_kp)}</dd></div>
        </dl>
        <p className="text-sm text-fg">
          <span className="readout text-aurora">{tally.seen}</span> reports saw the aurora this hour, <span className="readout">{tally.missed}</span> looked under a clear sky and did not.
          {tally.seen > 0 && (
            <> Of those who saw it, <span className="readout text-you">{tally.pastNoaa}</span> stood south of the view line at NOAA&apos;s forecast Kp, and{" "}
              <span className="readout text-aurora">{tally.pastOurs}</span> south of our edge.</>
          )}
        </p>
        <ul className="flex flex-col gap-1 text-xs text-muted" aria-label="Legend">
          <li className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-full bg-aurora" />Saw the aurora (Aurorasaurus report)</li>
          <li className="flex items-center gap-2"><span aria-hidden className="size-2 rounded-full bg-cloud" />Clear sky, did not see it</li>
          <li className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-6 bg-aurora" />Our edge from the forecast made an hour earlier</li>
          <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-6 border-t-2 border-dashed border-you" />Kp-map view line at NOAA&apos;s forecast Kp</li>
        </ul>
        <p className="text-xs text-muted">
          Our model only sees a storm once it reaches the L1 spacecraft, under an hour before Earth, so it misses the first hour of a sudden storm. In May 2024 NOAA&apos;s
          forecast stayed near Kp 5 while the storm hit Kp 9.
        </p>
      </div>
    </div>
  );
}
