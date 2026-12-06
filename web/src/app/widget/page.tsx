import type { Metadata } from "next";
import { probAtLeast } from "@/lib/model";
import { oddsFor, readPlace, trackRecord } from "@/lib/placeOdds";
import { VERDICT_TEXT, type Verdict } from "@/lib/verdict";

export const metadata: Metadata = { title: "Aurora go/no-go", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const TONE: Record<Verdict, string> = { go: "bg-aurora text-aurora-fg", maybe: "bg-you text-bg", no: "bg-raised text-fg", light: "bg-raised text-fg" };
const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";

/**
 * The operator widget: tonight's go/no-go for one departure point, meant for an iframe on a tour company's site.
 * Server-rendered, no scripts; refreshes itself every 15 minutes.
 */
export default async function Widget({ searchParams }: Props) {
  const q = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const place = readPlace(q);
  if (!place) return <p className="p-4 text-sm text-fg">Add ?lat=…&amp;lon=…&amp;name=… to the widget address.</p>;
  let o: Awaited<ReturnType<typeof oddsFor>>;
  try {
    o = await oddsFor(place);
  } catch {
    return <p className="p-4 text-sm text-fg">The space-weather feeds are not answering. This updates on its own.</p>;
  }
  const tr = trackRecord(o.kpNeeded);
  const pK = tr ? probAtLeast(o.dist12, tr.k) : null;
  const bin = tr && pK != null && tr.bins.length ? tr.bins.reduce((a, b) => (Math.abs(b.pred - pK) < Math.abs(a.pred - pK) ? b : a)) : null;
  const top = Math.max(0.05, ...o.hours.map((h) => h.odds));
  const link = `${SITE}/operators?${new URLSearchParams({ lat: String(place.lat), lon: String(place.lon), name: place.name })}`;
  return (
    <main className="flex min-h-screen flex-col gap-3 bg-bg p-4 text-fg">
      <meta httpEquiv="refresh" content="900" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted">Aurora tonight · {place.name}</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className={`rounded-[var(--radius-chip)] px-2 py-0.5 text-lg font-bold ${TONE[o.verdict]}`}>{VERDICT_TEXT[o.verdict]}</span>
            {o.best && <span className="readout text-2xl text-aurora">{pct(o.best.odds)}</span>}
          </p>
        </div>
        {o.best && (
          <p className="shrink-0 text-right text-sm text-fg">
            best around<br /><span className="readout text-base">{o.fmt(o.best.t)}</span>
          </p>
        )}
      </div>
      <p className="text-sm text-muted">
        {o.verdict === "light" ? "Not dark enough in the next 12 hours." : (
          <>Aurora in the sky if clear <span className="readout text-fg">{o.best ? pct(o.best.aurora) : "n/a"}</span> · clear sky{" "}
            <span className="readout text-fg">{o.best?.clear == null ? "n/a" : pct(o.best.clear)}</span></>
        )}
      </p>
      <div className="flex h-16 items-end gap-1" role="img" aria-label={`Chance each hour: ${o.hours.map((h) => `${o.fmt(h.t)} ${pct(h.odds)}`).join(", ")}`}>
        {o.hours.map((h) => (
          <div key={h.t} className="flex h-full flex-1 flex-col justify-end rounded-full bg-raised p-[2px]">
            <div className="w-full rounded-full bg-aurora" style={{ height: `${h.odds > 0.005 ? Math.max(8, (h.odds / top) * 100) : 0}%`, opacity: h.dark > 0.5 ? 1 : 0.35 }} />
          </div>
        ))}
      </div>
      <div className="readout flex justify-between text-[0.6875rem] text-muted">
        {o.hours.filter((_, i) => i % 3 === 0).map((h) => <span key={h.t}>{o.fmt(h.t)}</span>)}
      </div>
      {tr && bin && (
        <p className="border-t border-line pt-2 text-xs text-muted">
          Track record for skies like this (Kp {tr.k}+): when we said about {pct(bin.pred)}, it happened <span className="readout text-fg">{pct(bin.obs)}</span> ({bin.n.toLocaleString("en")} forecasts, {tr.period[0].slice(0, 4)}-{tr.period[1].slice(0, 4)}).
        </p>
      )}
      <a href={link} target="_blank" rel="noopener" className="mt-auto text-xs text-muted underline underline-offset-4 hover:text-fg">Aurora Odds · how this is scored</a>
    </main>
  );
}
