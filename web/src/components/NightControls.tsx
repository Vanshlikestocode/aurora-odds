"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import type { HourOdds } from "@/lib/odds";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Scrub through tonight (the globe's day/night line and the forecast aurora edge follow), and ask "what if Kp
 * reached X?". The lines on the globe: green, where half of clear-sky observers see it; amber, the Kp-map view line.
 */
export function NightControls({ hours, sel, onSel, fmtHour, kpLine, whatIf, onWhatIf, whatIfOdds }: {
  hours: HourOdds[]; sel: number; onSel: (i: number) => void; fmtHour: (t: number) => string;
  kpLine: number; whatIf: number | null; onWhatIf: (k: number | null) => void; whatIfOdds: { aurora: number; odds: number } | null;
}) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => onSel((sel + 1) % hours.length), 900);
    return () => clearInterval(id);
  }, [playing, sel, hours.length, onSel]);
  const h = hours[sel];
  if (!h) return null;
  return (
    <div className="glass flex flex-col gap-4 rounded-[var(--radius-float)] p-4">
      <div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause the night" : "Play the night"}
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-edge text-fg hover:border-fg"
          >
            {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
          </button>
          <label className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted">Time on the globe</span>
              <span className="readout text-fg">{fmtHour(h.t)} · <span className="text-aurora">{pct(h.odds)}</span></span>
            </span>
            <input
              type="range" min={0} max={hours.length - 1} step={1} value={sel}
              onChange={(e) => { setPlaying(false); onSel(Number(e.target.value)); }}
              aria-valuetext={`${fmtHour(h.t)}, ${pct(h.odds)} chance`}
              className="mt-1 h-6 w-full accent-[var(--color-aurora)]"
            />
          </label>
        </div>
        <p className="mt-1 text-xs text-muted">
          {sel === 0 ? "Now: the glow is NOAA's live OVATION oval." : "Ahead: the lines show our forecast for this hour (OVATION only covers the next hour)."}
        </p>
      </div>
      <div className="border-t border-line pt-3">
        <label className="block">
          <span className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-muted">What if Kp reached</span>
            <span className="readout text-fg">{whatIf == null ? "off" : `Kp ${whatIf}`}</span>
          </span>
          <input
            type="range" min={0} max={9} step={1} value={whatIf ?? Math.round(kpLine)}
            onChange={(e) => onWhatIf(Number(e.target.value))}
            aria-valuetext={whatIf == null ? "off" : `Kp ${whatIf}`}
            className="mt-1 h-6 w-full accent-[var(--color-storm)]"
          />
        </label>
        {whatIf != null && whatIfOdds && (
          <p className="mt-1 text-sm text-fg">
            At {fmtHour(h.t)}: aurora in your sky if clear <span className="readout text-aurora">{pct(whatIfOdds.aurora)}</span>, with darkness and cloud{" "}
            <span className="readout text-aurora">{pct(whatIfOdds.odds)}</span>.{" "}
            <button type="button" onClick={() => onWhatIf(null)} className="text-muted underline underline-offset-4 hover:text-fg">Back to the forecast</button>
          </p>
        )}
      </div>
      <ul className="flex flex-col gap-1 text-xs text-muted" aria-label="Lines on the globe">
        <li className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-6 bg-aurora" />Our edge at Kp {kpLine.toFixed(kpLine % 1 ? 1 : 0)}: half of clear-sky observers see it here</li>
        <li className="flex items-center gap-2"><span aria-hidden className="h-0 w-6 border-t-2 border-dashed border-you" />Kp-map view line at the same Kp</li>
      </ul>
    </div>
  );
}
