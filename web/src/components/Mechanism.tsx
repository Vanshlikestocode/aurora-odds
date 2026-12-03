"use client";

import { useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import type { NowPayload } from "@/lib/now";
import { LEVELS, probAtLeast } from "@/lib/model";
import { Trace } from "./Trace";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmt = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? "n/a" : v.toFixed(d));

function useTick(ms: number) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

function ago(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/**
 * How the number is made, in the order it is computed: the solar wind measured at L1, the model's inputs and its
 * Kp distribution, then your sky. Runs once per data update; counters tick live.
 */
export function Mechanism({ now, red, kpNeeded, mlat, bestOdds, darkHours, meanClear }: {
  now: NowPayload; red: boolean; kpNeeded: number | null; mlat: number; bestOdds: number; darkHours: number; meanClear: number | null;
}) {
  const tick = useTick(1000);
  const root = useRef<HTMLDivElement>(null);
  const f = now.features;
  const lastOf = (k: "bz" | "v" | "n") => [...now.trace].reverse().find((p) => p[k] != null)?.[k] ?? null;
  const latest = { bz: lastOf("bz"), v: lastOf("v"), n: lastOf("n") };
  const dist12 = now.heads[2].dist;
  // group the 28 thirds into whole Kp values 0..9 (k-, k, k+ -> k)
  const whole = Array.from({ length: 10 }, (_, k) => dist12.reduce((a, p, i) => (Math.round(LEVELS[i]) === k ? a + p : a), 0));
  const top = Math.max(...whole);
  const pNeeded = kpNeeded == null ? 0 : probAtLeast(dist12, Math.round(kpNeeded));

  useEffect(() => {
    if (!root.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stages = root.current.querySelectorAll("[data-stage]");
    const bars = root.current.querySelectorAll("[data-bar]");
    const a = animate(stages, { opacity: [0.25, 1], translateY: [8, 0], delay: stagger(260), duration: 520, ease: "out(3)" });
    const b = animate(bars, { scaleY: [0, 1], delay: stagger(40, { start: 380 }), duration: 520, ease: "out(3)" });
    return () => { a.revert(); b.revert(); };
  }, [now.generated]);

  const tr = (k: "bz" | "v" | "n") => now.trace.map((p) => [p.t, p[k]] as [number, number | null]);

  return (
    <div ref={root} className="grid gap-4 lg:grid-cols-[1.15fr_1fr_0.9fr]">
      <section data-stage aria-labelledby="m1" className="min-w-0 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
        <h3 id="m1" className="text-lg font-medium text-fg">1. The solar wind at L1</h3>
        <p className="mt-1 text-sm text-muted">
          Measured 1.5 million km towards the Sun by {now.source === "SOLAR1" ? "NOAA's SWFO-L1" : now.source ?? "the active spacecraft"}. It reaches Earth in about{" "}
          <span className="readout text-wind">{now.travelMin} min</span>.
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-2">
          <Readout label="Bz (south < 0)" value={`${fmt(latest.bz)} nT`} tone={latest.bz != null && latest.bz < -5 ? "text-storm" : "text-fg"} />
          <Readout label="Speed" value={`${fmt(latest.v, 0)} km/s`} />
          <Readout label="Density" value={`${fmt(latest.n)} /cm³`} />
        </dl>
        <div className="mt-2"><Trace points={tr("bz")} color="wind" unit="nT" zero red={red} label="Magnetic field Bz at L1, last 6 hours" /></div>
        <div><Trace points={tr("v")} color="wind" unit="km/s" red={red} label="Solar wind speed at L1, last 6 hours" /></div>
        <p className="readout mt-2 text-xs text-muted">
          last sample {ago(tick - now.lastL1)} ago · {now.samples.toLocaleString("en")} one-minute samples read
        </p>
      </section>

      <section data-stage aria-labelledby="m2" className="min-w-0 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
        <h3 id="m2" className="text-lg font-medium text-fg">2. The model</h3>
        <p className="mt-1 text-sm text-muted">
          {now.model.nets} small neural networks, trained on {now.model.trainedHours.toLocaleString("en")} hours of solar wind and Kp since 1998, give the
          spread of the highest Kp in the next 12 hours. NOAA&apos;s 3-day forecast is mixed in, because forecasters see storms leave the Sun days before they reach L1.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          <Readout label="Coupling, last hour" value={fmt(f.nc_1, 2)} tone="text-wind" />
          <Readout label="Kp now" value={fmt(f.kp_last, 1)} />
          <Readout label="Kp 27 days ago" value={fmt(f.kp_27, 1)} />
          <Readout label="NOAA, next 12 h" value={now.heads[2].noaaKp == null ? "n/a" : `Kp ${fmt(now.heads[2].noaaKp, 1)}`} tone="text-you" />
        </dl>
        <p className="mt-2 text-xs text-muted">
          {now.heads[2].noaaKp == null ? "No NOAA forecast on hand: the model stands alone." : `NOAA's forecast counts for ${pct(now.heads[2].weight)} of the 12-hour spread, as learned from past storms.`}
        </p>
        <figure className="mt-4">
          <figcaption className="text-xs text-muted">Highest Kp, next 12 hours</figcaption>
          <div className="mt-2 flex h-28 items-end gap-1.5" role="list" aria-label="Chance of each highest Kp in the next 12 hours">
            {whole.map((p, k) => (
              <div key={k} role="listitem" aria-label={`Kp ${k}: ${pct(p)}`} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-24 w-full flex-col justify-end rounded-full bg-raised p-[2px]">
                  <div
                    data-bar
                    className={`w-full origin-bottom rounded-full ${k >= 7 ? "bg-storm" : kpNeeded != null && k >= Math.round(kpNeeded) ? "bg-aurora" : "bg-edge"}`}
                    style={{ height: `${top ? Math.max(p > 0.002 ? 6 : 0, (p / top) * 100) : 0}%` }}
                  />
                </div>
                <span className={`readout text-[0.6875rem] ${kpNeeded != null && k === Math.round(kpNeeded) ? "text-you" : "text-muted"}`}>{k}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-sm text-fg">
            {kpNeeded == null
              ? "Even Kp 9 rarely reaches this far from the pole."
              : kpNeeded < 1
                ? "Your sky is under the auroral oval: even a quiet field (Kp 0-1) usually shows aurora on a clear, dark night."
                : <>Chance of Kp {Math.round(kpNeeded)} or more, the level your sky needs: <span className="readout text-aurora">{pct(pNeeded)}</span></>}
          </p>
        </figure>
      </section>

      <section data-stage aria-labelledby="m3" className="min-w-0 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
        <h3 id="m3" className="text-lg font-medium text-fg">3. Your sky</h3>
        <p className="mt-1 text-sm text-muted">Learned from 20,000 citizen reports of whether people saw it, then darkness, moon and clouds.</p>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          <Readout label="Magnetic latitude" value={`${Math.abs(mlat).toFixed(1)}°`} tone="text-you" />
          <Readout label="Kp needed here" value={kpNeeded == null ? "above 9" : kpNeeded < 1 ? "any" : fmt(kpNeeded, 1)} tone="text-you" />
          <Readout label="Dark hours ahead" value={`${darkHours} of 12`} />
          <Readout label="Clear sky, dark hours" value={meanClear == null ? "n/a" : pct(meanClear)} />
        </dl>
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-sm text-muted">Best hour</p>
          <p className="readout text-3xl text-aurora">{pct(bestOdds)}</p>
        </div>
      </section>
    </div>
  );
}

function Readout({ label, value, tone = "text-fg" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-[var(--radius-chip)] bg-raised px-2 py-1.5">
      <dt className="text-[0.6875rem] leading-tight text-muted">{label}</dt>
      <dd className={`readout mt-0.5 text-sm ${tone}`}>{value}</dd>
    </div>
  );
}
