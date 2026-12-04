"use client";

import { Navigation } from "lucide-react";
import { useState } from "react";
import type { Place } from "./Globe";
import { cloudMulti, compass, ringPoints, type Spot } from "@/lib/drive";
import type { Grid } from "@/lib/geomag";
import { hourlyOdds, type Theta } from "@/lib/odds";
import { fmtCoord } from "@/lib/places";

const pct = (x: number) => `${Math.round(x * 100)}%`;
export type DriveResult = { spot: Spot; odds: number; t: number; clear: number | null };

/** Same forecast at 32 points up to 150 km away; the best few, ranked by their best hour tonight. */
export function DriveFinder({ place, grid, theta, issue, dists, here, fmtHour, onResults, onGo }: {
  place: Place; grid: Grid; theta: Theta; issue: number; dists: number[][]; here: number; fmtHour: (t: number) => string;
  onResults: (r: DriveResult[]) => void; onGo: (p: Place) => void;
}) {
  const [state, setState] = useState<{ key: string; status: "loading" | "done" | "error"; top: DriveResult[] } | null>(null);
  const key = `${place.lat},${place.lon},${issue}`;
  const cur = state?.key === key ? state : null;

  const run = async () => {
    setState({ key, status: "loading", top: [] });
    try {
      const spots = ringPoints(place.lat, place.lon);
      const wx = await cloudMulti(spots);
      const scored = spots.map((spot, i) => {
        // shortcut: open sea reads as elevation 0 in Open-Meteo; skip those, not low-lying land like the Netherlands
        if (i > 0 && wx[i].elevation === 0) return null;
        const hrs = hourlyOdds({ th: theta, grid, lat: spot.lat, lon: spot.lon, issue, dists, cloud: wx[i].cloud }).hours;
        const b = hrs.reduce((m, h) => (h.odds > m.odds ? h : m), hrs[0]);
        return { spot, odds: b.odds, t: b.t, clear: b.clear };
      }).filter((x): x is DriveResult => x != null && x.spot.km > 0);
      const top = scored.sort((a, b) => b.odds - a.odds || a.spot.km - b.spot.km).slice(0, 3);
      setState({ key, status: "done", top });
      onResults(top.filter((r) => r.odds > here + 0.03));
    } catch {
      setState({ key, status: "error", top: [] });
      onResults([]);
    }
  };

  const better = cur?.top.filter((r) => r.odds > here + 0.03) ?? [];
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={run}
        disabled={cur?.status === "loading"}
        className="flex h-10 items-center justify-center gap-2 rounded-[var(--radius-chip)] border border-edge text-sm text-fg hover:border-fg disabled:opacity-60"
      >
        <Navigation aria-hidden className="size-4 text-aurora" />
        {cur?.status === "loading" ? "Checking 32 spots…" : "Find clearer skies within 150 km"}
      </button>
      <div aria-live="polite" className="text-sm">
        {cur?.status === "error" && <p className="text-you">The cloud forecast did not answer. Try again in a minute.</p>}
        {cur?.status === "done" && better.length === 0 && <p className="text-muted">Nowhere within 150 km beats your spot tonight.</p>}
        {better.length > 0 && (
          <ul className="flex flex-col gap-1">
            {better.map((r) => (
              <li key={`${r.spot.km}-${r.spot.bearing}`}>
                <button
                  type="button"
                  onClick={() => onGo({ name: `${r.spot.km} km ${compass(r.spot.bearing)} of ${place.name.split(",")[0]}`, lat: r.spot.lat, lon: r.spot.lon })}
                  className="flex w-full items-baseline justify-between gap-2 rounded-[var(--radius-chip)] bg-raised px-2 py-1.5 text-left hover:bg-line"
                  aria-label={`${pct(r.odds)} at ${fmtHour(r.t)}, ${r.spot.km} km ${compass(r.spot.bearing)}, ${fmtCoord(r.spot.lat, r.spot.lon)}. Check the forecast there`}
                >
                  <span className="readout text-aurora">{pct(r.odds)}</span>
                  <span className="text-fg">{fmtHour(r.t)}, {r.spot.km} km {compass(r.spot.bearing)}</span>
                  <span className="readout text-xs text-muted">clear {r.clear == null ? "n/a" : pct(r.clear)}</span>
                </button>
              </li>
            ))}
            <li className="text-xs text-muted">Straight-line distance; check roads and safety before you go.</li>
          </ul>
        )}
      </div>
    </div>
  );
}
