"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import type { Place } from "./Globe";
import { PlaceSearch } from "./PlaceSearch";
import { PICKS } from "@/lib/places";

type Track = { k: number; n: number; events: number; brier: number; climatology: number; persistence: number; skill: number; bins: { pred: number; obs: number; n: number }[]; period: [string, string] };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const OPERATOR_PICKS: Place[] = [
  PICKS[0], { name: "Rovaniemi, Finland", lat: 66.5, lon: 25.73 }, { name: "Abisko, Sweden", lat: 68.35, lon: 18.83 },
  PICKS[1], PICKS[2], { name: "Yellowknife, Canada", lat: 62.45, lon: -114.37 },
];

/** Choose a departure point; get the widget, its embed code, the guest-alert links and that place's track record. */
export function OperatorsTool() {
  const [place, setPlace] = useState<Place>(OPERATOR_PICKS[0]);
  const [origin, setOrigin] = useState("");
  const [track, setTrack] = useState<{ key: string; t: Track | null } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const qs = new URLSearchParams({ lat: place.lat.toFixed(3), lon: place.lon.toFixed(3), name: place.name.split(",")[0] }).toString();
  const key = qs;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
    const q = new URLSearchParams(window.location.search);
    const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
    if (q.has("lat") && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) setPlace({ name: q.get("name") ?? `${lat}, ${lon}`, lat, lon });
  }, []);
  useEffect(() => {
    fetch(`/api/go?${key}`).then((r) => r.json()).then((j) => setTrack({ key, t: j.track_record ?? null })).catch(() => setTrack({ key, t: null }));
  }, [key]);

  const embed = `<iframe src="${origin}/widget?${qs}" width="360" height="330" style="border:0;border-radius:12px" title="Aurora go/no-go: ${place.name.split(",")[0]}" loading="lazy"></iframe>`;
  const feed = `${origin}/feed?${qs}&min=35`;
  const json = `${origin}/api/go?${qs}`;
  const copy = (what: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(null), 1600); }).catch(() => {});
  };
  const t = track?.key === key ? track.t : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-[460px_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <PlaceSearch onPlace={setPlace} />
        <div className="flex flex-wrap gap-2" aria-label="Common departure points">
          {OPERATOR_PICKS.map((p) => (
            <button key={p.name} type="button" onClick={() => setPlace(p)} aria-pressed={p.name === place.name}
              className={`h-9 rounded-[var(--radius-chip)] border px-3 text-sm ${p.name === place.name ? "border-you text-you" : "border-line text-muted hover:border-edge hover:text-fg"}`}>
              {p.name.split(",")[0]}
            </button>
          ))}
        </div>
        <iframe key={qs} src={`/widget?${qs}`} title={`Widget preview: ${place.name}`} className="h-[330px] w-full max-w-[360px] rounded-[var(--radius-panel)] border border-line bg-bg" />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <Snippet label="Embed on your site" text={embed} onCopy={() => copy("embed", embed)} copied={copied === "embed"} />
        <Snippet label="Guest alerts: RSS (an item appears on nights at 35% or more; change min= to taste)" text={feed} onCopy={() => copy("feed", feed)} copied={copied === "feed"} />
        <Snippet label="Go/no-go as JSON (for your booking system, chat bot or Zapier to WhatsApp)" text={json} onCopy={() => copy("json", json)} copied={copied === "json"} />
        <section aria-labelledby="track" className="rounded-[var(--radius-panel)] border border-line bg-surface p-4">
          <h3 id="track" className="text-lg font-medium text-fg">Track record for {place.name.split(",")[0]}</h3>
          {t === undefined ? <div className="mt-3 h-24 animate-pulse rounded-[var(--radius-chip)] bg-raised" /> : !t ? (
            <p className="mt-2 text-sm text-muted">No track record for this place: even Kp 9 rarely reaches its sky.</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted">
                This sky needs Kp {t.k} or more. Every hour from {t.period[0].slice(0, 4)} to {t.period[1].slice(0, 4)} ({t.n.toLocaleString("en")} forecasts, {t.events.toLocaleString("en")} times it happened), forecast by
                models that had only seen earlier years: Brier score <span className="readout text-aurora">{t.brier.toFixed(4)}</span> against{" "}
                <span className="readout text-fg">{t.climatology.toFixed(4)}</span> for the best simple rule, {Math.round(t.skill * 100)}% better.
              </p>
              <ul className="mt-3 flex flex-col gap-2">
                {t.bins.map((b) => (
                  <li key={b.pred} className="grid grid-cols-[4.5rem_1fr_7rem] items-center gap-3 text-sm">
                    <span className="readout text-muted">said {pct(b.pred)}</span>
                    <span className="relative h-3 rounded-full bg-raised">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-aurora" style={{ width: `${Math.max(2, b.obs * 100)}%` }} />
                      <span className="absolute inset-y-[-3px] w-px bg-you" style={{ left: `${b.pred * 100}%` }} aria-hidden />
                    </span>
                    <span className="readout text-fg">{pct(b.obs)} <span className="text-muted">of {b.n.toLocaleString("en")}</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted">Green: how often it happened. Amber tick: what we said. Scored against GFZ Potsdam Kp; clouds are Open-Meteo&apos;s forecast and are not part of this score.</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Snippet({ label, text, onCopy, copied }: { label: string; text: string; onCopy: () => void; copied: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted">{label}</p>
      <div className="mt-1 flex items-stretch gap-2">
        <code className="readout min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-[var(--radius-chip)] border border-line bg-surface px-3 py-2 text-xs text-fg">{text}</code>
        <button type="button" onClick={onCopy} aria-label={`Copy: ${label}`}
          className="flex w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border border-edge text-fg hover:border-fg">
          {copied ? <Check aria-hidden className="size-4 text-aurora" /> : <Copy aria-hidden className="size-4" />}
        </button>
      </div>
    </div>
  );
}
