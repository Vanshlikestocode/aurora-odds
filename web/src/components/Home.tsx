"use client";

import Link from "next/link";
import { CalendarPlus, Moon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import CountUp from "./reactbits/CountUp";
import { DriveFinder, type DriveResult } from "./DriveFinder";
import { Globe, type Overlay, type Place } from "./Globe";
import { NightControls } from "./NightControls";
import { HourStrip } from "./HourStrip";
import { Mechanism } from "./Mechanism";
import { PlaceSearch } from "./PlaceSearch";
import { SightingReport } from "./SightingReport";
import { StormReplay } from "./StormReplay";
import { compass } from "@/lib/drive";
import { lookup, type Grid } from "@/lib/geomag";
import { bestWindow, buildIcs } from "@/lib/ics";
import { edgeLine, medianKp } from "@/lib/lines";
import type { NowPayload } from "@/lib/now";
import { headFor, hourlyOdds, pTrue, type Theta } from "@/lib/odds";
import { cloudForecast, DEFAULT_PLACE, fmtCoord, PICKS, type Weather } from "@/lib/places";
import { probAtLeast } from "@/lib/model";

export type TrustRow = { k: number; bins: { pred: number; obs: number; n: number }[]; n: number };

const pct = (x: number) => `${Math.round(x * 100)}%`;

function readPlace(): Place | null {
  const q = new URLSearchParams(window.location.search);
  const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
  if (!q.has("lat") || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { name: (q.get("name") ?? fmtCoord(lat, lon)).slice(0, 80), lat, lon };
}

export function Home({ trust, scorePeriod }: { trust: TrustRow[]; scorePeriod: string }) {
  const [place, setPlace] = useState<Place>(DEFAULT_PLACE);
  const [now, setNow] = useState<NowPayload | null>(null);
  const [nowError, setNowError] = useState<string | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [theta, setTheta] = useState<Theta | null>(null);
  const [wxState, setWxState] = useState<{ key: string; data: Weather | null; error: boolean } | null>(null);
  const [mountedAt] = useState(() => Date.now());
  const [red, setRed] = useState(false);
  const [sel, setSel] = useState(0);
  const [whatIf, setWhatIf] = useState<number | null>(null);
  const [drive, setDrive] = useState<{ key: string; results: DriveResult[] } | null>(null);

  useEffect(() => {
    // read the shared link and the saved preference only after hydration, so server and client HTML match
    const p = readPlace();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (p) setPlace(p);
    try { setRed(localStorage.getItem("vision") === "red"); } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.dataset.vision = red ? "red" : "night";
    try { localStorage.setItem("vision", red ? "red" : "night"); } catch {}
  }, [red]);

  const loadNow = useCallback(() => {
    fetch("/api/now")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "The live feed did not answer.");
        setNow(j);
        setNowError(null);
      })
      .catch((e) => setNowError(String(e.message ?? e)));
  }, []);

  useEffect(() => {
    loadNow();
    const id = setInterval(loadNow, 300_000);
    Promise.all([fetch("/geomag.json").then((r) => r.json()), fetch("/visibility.json").then((r) => r.json())])
      .then(([g, v]) => { setGrid(g); setTheta(v.theta); })
      .catch(() => setNowError("Could not load the magnetic map. Reload the page."));
    return () => clearInterval(id);
  }, [loadNow]);

  useEffect(() => {
    const ac = new AbortController();
    const key = `${place.lat},${place.lon}`;
    cloudForecast(place.lat, place.lon, ac.signal)
      .then((data) => setWxState({ key, data, error: false }))
      .catch((e) => e.name !== "AbortError" && setWxState({ key, data: null, error: true }));
    const q = new URLSearchParams({ lat: place.lat.toFixed(3), lon: place.lon.toFixed(3), name: place.name });
    window.history.replaceState(null, "", `?${q}`);
    return () => ac.abort();
  }, [place]);

  const current = wxState?.key === `${place.lat},${place.lon}` ? wxState : null;
  const wx = current?.data ?? null;
  const wxError = current?.error ?? false;

  const result = useMemo(() => {
    if (!now || !grid || !theta) return null;
    return hourlyOdds({ th: theta, grid, lat: place.lat, lon: place.lon, issue: now.issue, dists: now.heads.map((h) => h.dist), cloud: wx?.cloud });
  }, [now, grid, theta, place, wx]);

  const fmtHour = useCallback(
    (t: number) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: wx?.timezone ?? "UTC" }).format(t),
    [wx],
  );

  const hours = result?.hours ?? [];
  const best = hours.length ? hours.reduce((b, h, i) => (h.odds > hours[b].odds ? i : b), 0) : 0;
  const bestH = hours[best];
  const darkHours = hours.filter((h) => h.dark > 0.5).length;
  const darkClear = hours.filter((h) => h.dark > 0.5 && h.clear != null);
  const meanClear = darkClear.length ? darkClear.reduce((a, h) => a + (h.clear ?? 0), 0) / darkClear.length : null;
  const kpNeeded = bestH?.kpNeeded ?? (hours[0]?.kpNeeded ?? null);

  // honest track record for the Kp level this place needs
  const kTrust = kpNeeded == null ? null : Math.min(8, Math.max(2, Math.round(kpNeeded)));
  const pK = now && kTrust != null ? probAtLeast(now.heads[2].dist, kTrust) : null;
  const row = trust.find((r) => r.k === kTrust);
  const solid = row?.bins.filter((b) => b.n >= 50) ?? [];
  const bin = pK != null && solid.length ? solid.reduce((a, b) => (Math.abs(b.pred - pK) < Math.abs(a.pred - pK) ? b : a)) : null;

  const tz = wx?.timezone ? "local time" : "UTC";

  // the hour shown on the globe, and the Kp its lines are drawn for
  const selH = hours[Math.min(sel, Math.max(0, hours.length - 1))];
  const kpLine = whatIf ?? (now ? medianKp(now.heads[headFor(sel)].dist) : 3);
  const globeT = sel === 0 || !selH ? now?.generated ?? mountedAt : selH.t + 1800_000;
  const hemi: 1 | -1 = place.lat < 0 ? -1 : 1;
  const lines = useMemo(() => {
    if (!grid || !theta) return [];
    return [
      { pts: edgeLine(grid, theta, kpLine, globeT / 1000, hemi), kind: "ours" as const },
      { pts: edgeLine(grid, null, kpLine, globeT / 1000, hemi), kind: "noaa" as const },
    ];
  }, [grid, theta, kpLine, globeT, hemi]);
  const placeKey = `${place.lat},${place.lon}`;
  const drivePins = drive?.key === placeKey ? drive.results : [];
  const overlay: Overlay = {
    lines,
    pins: drivePins.map((r) => ({ lat: r.spot.lat, lon: r.spot.lon, label: `${pct(r.odds)} · ${r.spot.km} km ${compass(r.spot.bearing)}` })),
  };
  const whatIfOdds = useMemo(() => {
    if (whatIf == null || !grid || !theta || !selH) return null;
    const aurora = pTrue(theta, Math.abs(lookup(grid, place.lat, place.lon)[0]), whatIf, selH.mlt, selH.glare);
    return { aurora, odds: aurora * selH.dark * (selH.clear ?? 1) };
  }, [whatIf, grid, theta, selH, place]);

  const addToCalendar = () => {
    const [a, b] = bestWindow(hours.map((h) => h.odds));
    const ics = buildIcs({
      start: hours[a].t, end: hours[b].t + 3600_000, now: Date.now(), uid: `${hours[a].t}-${placeKey}@aurora-odds`,
      title: `Aurora watch, ${place.name.split(",")[0]}: ${pct(bestH.odds)} around ${fmtHour(bestH.t)}`,
      description: `Aurora Odds forecast made ${new Date(now!.generated).toISOString().slice(0, 16).replace("T", " ")} UTC. Odds change with the solar wind: check again before you go. ${window.location.href}`,
      url: window.location.href,
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    link.download = "aurora-watch.ics";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const status = now ? (now as NowPayload & { stale?: boolean }).stale ? "stale" : now.generated - now.lastL1 > 30 * 60_000 ? "lagging" : "live" : null;

  return (
    <main className="min-h-screen">
      {/* first viewport: the Earth with your odds pinned on it */}
      <section className="relative overflow-hidden bg-bg sm:h-[92svh] sm:min-h-[640px]" aria-label="Live globe">
        <div className="relative mt-36 h-[420px] sm:absolute sm:inset-0 sm:mt-0 sm:h-auto">
        <Globe
          place={place}
          ovalCells={sel === 0 ? now?.ovation?.cells ?? null : null}
          red={red}
          timeMs={globeT}
          overlay={overlay}
          onPick={(lat, lon) => setPlace({ name: fmtCoord(lat, lon), lat, lon })}
          label={
            <span className="glass readout absolute left-3 top-[-12px] whitespace-nowrap rounded-[var(--radius-chip)] px-2 py-0.5 text-xs text-you">
              {place.name.split(",")[0]}{bestH ? ` · ${pct(bestH.odds)}` : ""}
            </span>
          }
        />
        </div>
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="pointer-events-auto">
            <p className="text-xl font-bold tracking-tight text-fg">Aurora Odds</p>
            <p className="max-w-[34ch] text-sm text-muted">Will you see the aurora tonight? Real odds, hour by hour, scored in public.</p>
          </div>
          <div className="pointer-events-auto flex flex-col items-stretch gap-2 sm:items-end">
            <PlaceSearch onPlace={setPlace} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={red}
                onClick={() => setRed((r) => !r)}
                className="glass flex h-9 items-center gap-2 rounded-[var(--radius-chip)] px-3 text-sm text-fg hover:border-edge"
              >
                <Moon aria-hidden className="size-4 text-storm" />
                Night vision {red ? "on" : "off"}
              </button>
              <Link href="/scorecard" className="glass flex h-9 items-center rounded-[var(--radius-chip)] px-3 text-sm text-fg hover:border-edge">
                Scorecard
              </Link>
              <Link href="/operators" className="glass flex h-9 items-center rounded-[var(--radius-chip)] px-3 text-sm text-fg hover:border-edge">
                For tour operators
              </Link>
            </div>
          </div>
        </header>

        {/* the odds callout */}
        <div className="relative z-10 mx-4 -mt-10 sm:absolute sm:inset-x-auto sm:bottom-6 sm:left-6 sm:mx-0 sm:mt-0 sm:w-[380px]">
          <div className="glass rounded-[var(--radius-float)] p-5" aria-live="polite">
            <p className="text-sm text-muted">{place.name}</p>
            {!result ? (
              <p className="mt-2 text-lg text-fg">{nowError ?? "Reading the solar wind…"}</p>
            ) : darkHours === 0 ? (
              <>
                <p className="mt-1 text-2xl font-medium text-fg">Too light to see aurora in the next 12 hours.</p>
                <p className="mt-2 text-sm text-muted">The sun stays less than 12° below the horizon here. Try again after dusk.</p>
              </>
            ) : (
              <>
                <p className="mt-1 flex items-baseline gap-3">
                  <span className="readout text-4xl font-medium text-aurora"><CountUp to={Math.round(bestH.odds * 100)} duration={0.6} />%</span>
                  <span className="text-base text-fg">best chance, around {fmtHour(bestH.t)} {tz}</span>
                </p>
                <p className="mt-2 text-sm text-muted">
                  Aurora in your sky if clear: <span className="readout text-fg">{pct(bestH.aurora)}</span> · clear sky:{" "}
                  <span className="readout text-fg">{bestH.clear == null ? (wxError ? "forecast unavailable" : "loading") : pct(bestH.clear)}</span>
                </p>
                <button
                  type="button"
                  onClick={addToCalendar}
                  className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-chip)] border border-edge text-sm text-fg hover:border-fg"
                >
                  <CalendarPlus aria-hidden className="size-4 text-you" />
                  Add the best hours to my calendar
                </button>
                {grid && theta && now && (
                  <div className="mt-2">
                    <DriveFinder
                      place={place} grid={grid} theta={theta} issue={now.issue} dists={now.heads.map((h) => h.dist)} here={bestH.odds}
                      fmtHour={fmtHour} onResults={(r) => setDrive({ key: placeKey, results: r })} onGo={setPlace}
                    />
                  </div>
                )}
                <SightingReport place={place} dark={(hours[0]?.dark ?? 0) > 0.5} hourT={hours[0]?.t ?? 0} />
                {bin && pK != null && (
                  <p className="mt-3 border-t border-line pt-3 text-sm text-fg">
                    Kp {kTrust}+ in the next 12 h: <span className="readout text-aurora">{pct(pK)}</span>. When we have said about {pct(bin.pred)}, it happened{" "}
                    <span className="readout text-aurora">{pct(bin.obs)}</span> of the time ({bin.n.toLocaleString("en")} forecasts, {scorePeriod}).
                  </p>
                )}
              </>
            )}
            {status && (
              <p className="readout mt-3 flex items-center gap-2 text-xs text-muted">
                <span className={`inline-block size-2 rounded-full ${status === "live" ? "bg-aurora" : "bg-you"}`} aria-hidden />
                {status === "live" ? "Live" : status === "stale" ? "Feeds not answering, showing the last good data" : "L1 data is late"} · solar wind{" "}
                {new Date(now!.lastL1).toISOString().slice(11, 16)} UTC
              </p>
            )}
          </div>
        </div>
        {hours.length > 0 && (
          <div className="relative z-10 mx-4 mt-3 sm:absolute sm:bottom-6 sm:right-6 sm:mx-0 sm:mt-0 sm:w-[360px]">
            <NightControls hours={hours} sel={sel} onSel={setSel} fmtHour={fmtHour} kpLine={kpLine} whatIf={whatIf} onWhatIf={setWhatIf} whatIfOdds={whatIfOdds} />
          </div>
        )}
        <p className="absolute bottom-1 right-2 z-10 hidden text-[0.6875rem] text-muted sm:block">
          Earth: NASA Black Marble 2016 and Blue Marble. Oval: NOAA SWPC OVATION. Drag to turn, tap to pick a spot.
        </p>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-12 sm:px-6">
        <section aria-labelledby="tonight">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="tonight" className="text-2xl font-medium text-fg">Tonight, hour by hour</h2>
            <div className="flex flex-wrap gap-2" aria-label="Try another place">
              {PICKS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setPlace(p)}
                  aria-pressed={p.name === place.name}
                  className={`h-9 rounded-[var(--radius-chip)] border px-3 text-sm ${p.name === place.name ? "border-you text-you" : "border-line text-muted hover:border-edge hover:text-fg"}`}
                >
                  {p.name.split(",")[0]}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-2 max-w-[70ch] text-muted">
            Each hour multiplies three chances: that the aurora reaches your part of the sky, that it is dark enough, and that the sky is clear. Times in{" "}
            {wx?.timezone ?? "UTC"}.
          </p>
          <div className="mt-6">{hours.length ? <HourStrip hours={hours} fmtHour={fmtHour} best={best} sel={sel} onSel={setSel} /> : <div className="h-56 animate-pulse rounded-[var(--radius-panel)] bg-surface" />}</div>
        </section>

        <section aria-labelledby="how">
          <h2 id="how" className="text-2xl font-medium text-fg">How the number is made, right now</h2>
          <p className="mt-2 max-w-[70ch] text-muted">
            Live data flows left to right: what the spacecraft measured, what the model expects Kp to do, and what that means for your sky.
          </p>
          <div className="mt-6">
            {now && result ? (
              <Mechanism now={now} red={red} kpNeeded={kpNeeded} mlat={result.mlat} bestOdds={bestH?.odds ?? 0} darkHours={darkHours} meanClear={meanClear} />
            ) : (
              <div className="h-80 animate-pulse rounded-[var(--radius-panel)] bg-surface" />
            )}
          </div>
        </section>

        <section aria-labelledby="replay">
          <h2 id="replay" className="text-2xl font-medium text-fg">Replay a superstorm</h2>
          <p className="mt-2 max-w-[70ch] text-muted">
            The two biggest storms in twenty years, hour by hour, with what people actually saw. Our forecasts here come from a model that had never seen 2024.
          </p>
          <div className="mt-6">{grid && theta ? <StormReplay grid={grid} theta={theta} red={red} /> : <div className="h-[520px] animate-pulse rounded-[var(--radius-panel)] bg-surface" />}</div>
        </section>

        <section aria-labelledby="trust" className="grid gap-6 border-t border-line pt-10 lg:grid-cols-[1fr_1fr]">
          <div>
            <h2 id="trust" className="text-2xl font-medium text-fg">How often we are right</h2>
            <p className="mt-2 max-w-[60ch] text-muted">
              Every hour from 2015 to 2026 was forecast again by a model that had only seen earlier years, then checked against the Kp that was measured. NOAA&apos;s own
              forecasts and simple rules ran on the same hours. The scorecard shows all of it, including where we lose.
            </p>
            <Link href="/scorecard" className="mt-4 inline-flex h-11 items-center rounded-[var(--radius-chip)] bg-aurora px-4 font-medium text-aurora-fg">
              Read the scorecard
            </Link>
          </div>
          <TrustBins rows={trust} />
        </section>

        <footer className="border-t border-line pt-6 text-xs leading-relaxed text-muted">
          <p>
            Data: NOAA SWPC real-time solar wind, OVATION and Kp forecasts (US public domain); GFZ Potsdam Kp (CC BY 4.0); NASA/GSFC OMNIWeb; Aurorasaurus citizen
            reports (CC0); Open-Meteo cloud forecasts and place search (CC BY 4.0); NASA Earth Observatory imagery. Your location goes only to Open-Meteo, for the
            cloud forecast. Not affiliated with NOAA or NASA. Not for safety decisions.
          </p>
        </footer>
      </div>
    </main>
  );
}

function TrustBins({ rows }: { rows: TrustRow[] }) {
  const r = rows.find((x) => x.k === 5) ?? rows[0];
  if (!r) return null;
  const bins = r.bins.filter((b) => b.n >= 30);
  return (
    <figure className="rounded-[var(--radius-panel)] border border-line bg-surface p-4">
      <figcaption className="text-sm text-muted">Storm level (Kp 5+) in the next 12 hours: what we said, and how often it happened</figcaption>
      <ul className="mt-4 flex flex-col gap-2">
        {bins.map((b) => (
          <li key={b.pred} className="grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-3 text-sm">
            <span className="readout text-muted">said {pct(b.pred)}</span>
            <span className="relative h-3 rounded-full bg-raised">
              <span className="absolute inset-y-0 left-0 rounded-full bg-aurora" style={{ width: `${Math.max(2, b.obs * 100)}%` }} />
              <span className="absolute inset-y-[-3px] w-px bg-you" style={{ left: `${b.pred * 100}%` }} aria-hidden />
            </span>
            <span className="readout text-fg">{pct(b.obs)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Green: how often it happened. Amber tick: what we said. A perfect forecaster has them on top of each other.</p>
    </figure>
  );
}
