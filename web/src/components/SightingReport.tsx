"use client";

import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import type { Place } from "./Globe";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * "I see it / clear sky, nothing": a report scored against the odds we gave for that place and hour.
 * Hidden entirely when report storage is not switched on.
 */
export function SightingReport({ place, dark, hourT }: { place: Place; dark: boolean; hourT: number }) {
  const [info, setInfo] = useState<{ enabled: boolean; n?: number } | null>(null);
  const [state, setState] = useState<{ key: string; status: "sending" | "done" | "error"; msg: string } | null>(null);
  const key = `reported:${hourT}:${place.lat.toFixed(1)},${place.lon.toFixed(1)}`;
  const [already, setAlready] = useState(false);

  useEffect(() => {
    fetch("/api/sightings").then((r) => r.json()).then(setInfo).catch(() => setInfo({ enabled: false }));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setAlready(localStorage.getItem(key) != null); } catch { setAlready(false); }
  }, [key]);

  if (!info?.enabled) return null;
  const cur = state?.key === key ? state : null;

  const send = async (seen: boolean) => {
    setState({ key, status: "sending", msg: "" });
    try {
      const r = await fetch("/api/sightings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: place.lat, lon: place.lon, seen }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Could not save the report.");
      try { localStorage.setItem(key, seen ? "seen" : "not"); } catch {}
      setState({ key, status: "done", msg: `Thanks. For a clear sky here this hour we had given ${pct(j.odds)}.` });
      setInfo((i) => (i ? { ...i, n: (i.n ?? 0) + 1 } : i));
    } catch (e) {
      setState({ key, status: "error", msg: e instanceof Error ? e.message : "Could not save the report." });
    }
  };

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-sm text-fg">Outside at {place.name.split(",")[0]} right now?</p>
      {!dark ? (
        <p className="mt-1 text-sm text-muted">Reports open once it is dark here.</p>
      ) : already || cur?.status === "done" ? (
        <p className="mt-1 text-sm text-aurora" aria-live="polite">{cur?.msg || "You have reported this hour. Thanks."}</p>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => send(true)} disabled={cur?.status === "sending"}
            className="flex h-10 items-center justify-center gap-2 rounded-[var(--radius-chip)] bg-aurora text-sm font-medium text-aurora-fg disabled:opacity-60">
            <Eye aria-hidden className="size-4" />I see it
          </button>
          <button type="button" onClick={() => send(false)} disabled={cur?.status === "sending"}
            className="flex h-10 items-center justify-center gap-2 rounded-[var(--radius-chip)] border border-edge text-sm text-fg hover:border-fg disabled:opacity-60">
            <EyeOff aria-hidden className="size-4" />Clear sky, nothing
          </button>
        </div>
      )}
      {cur?.status === "error" && <p className="mt-1 text-sm text-you" aria-live="polite">{cur.msg}</p>}
      <p className="mt-1 text-xs text-muted">
        Location kept to about 10 km, nothing else. {info.n ? <><Link href="/scorecard#reports" className="underline underline-offset-4 hover:text-fg">{info.n.toLocaleString("en")} reports</Link> so far.</> : null}
      </p>
    </div>
  );
}
