import type { Metadata } from "next";
import Link from "next/link";
import { BoundaryChart, Calibration, StormChart } from "@/components/ScoreCharts";
import { LiveLog } from "@/components/LiveLog";
import { ReportTally } from "@/components/ReportTally";
import { loadScorecard, type KpRow } from "@/lib/scorecard";

export const metadata: Metadata = {
  title: "Scorecard: how often Aurora Odds is right",
  description: "Brier scores and calibration against NOAA's forecasts and persistence, every hour of 2015-2026, the 2024 superstorms, and a test against what people actually saw.",
};

const f4 = (x: number | undefined) => (x == null ? "n/a" : x.toFixed(4));
const skill = (m: number, ref: number) => `${Math.round((1 - m / ref) * 100)}%`;

export default function ScorecardPage() {
  const s = loadScorecard();
  if (!s) return <main className="p-6 text-fg">The scorecard has not been generated yet.</main>;
  const rows = s.kp.heads;
  const r12 = (k: number) => rows.find((r) => r.head === "12h" && r.k === k)!;
  const g1 = r12(5);
  const vis = s.visibility.test;
  const lead1 = vis.leads[0];
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <nav className="flex items-center justify-between">
        <Link href="/" className="text-lg font-bold text-fg">Aurora Odds</Link>
        <Link href="/" className="text-sm text-muted underline-offset-4 hover:text-fg hover:underline">Back to tonight&apos;s odds</Link>
      </nav>

      <header className="mt-10 max-w-[70ch]">
        <h1 className="text-3xl font-medium text-fg sm:text-4xl">How often we are right</h1>
        <p className="mt-4 text-lg text-muted">
          Every hour from {s.period[0].slice(0, 10)} to {s.period[1].slice(0, 10)} ({s.hours.toLocaleString("en")} hours) was forecast again by a model trained only on
          earlier years, then checked against the Kp that GFZ Potsdam measured. Lower Brier scores are better; 0 is perfect.
        </p>
      </header>

      <section className="mt-10" aria-labelledby="headline">
        <h2 id="headline" className="text-xl font-medium text-fg">Storm level (Kp 5+, NOAA G1) in the next 12 hours</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line"><th className="py-2 font-normal">Forecaster</th><th className="py-2 font-normal">Brier</th><th className="py-2 font-normal">Hours</th><th className="py-2 font-normal">Note</th></tr>
            </thead>
            <tbody className="readout">
              <tr className="border-b border-line"><td className="py-2 font-sans text-aurora">Aurora Odds</td><td>{f4(g1.model)}</td><td>{g1.n.toLocaleString("en")}</td><td className="font-sans text-muted">L1 model, mixed with NOAA&apos;s forecast from 2023 on</td></tr>
              <tr className="border-b border-line"><td className="py-2 font-sans text-fg">L1 model alone</td><td>{f4(g1.l1_only)}</td><td>{g1.n.toLocaleString("en")}</td><td className="font-sans text-muted">without NOAA&apos;s forecast</td></tr>
              <tr className="border-b border-line"><td className="py-2 font-sans text-fg">Kp-now climatology</td><td>{f4(g1.climatology_persistence)}</td><td>{g1.n.toLocaleString("en")}</td><td className="font-sans text-muted">how often Kp 5+ followed today&apos;s Kp in earlier years</td></tr>
              <tr className="border-b border-line"><td className="py-2 font-sans text-fg">Persistence</td><td>{f4(g1.persistence)}</td><td>{g1.n.toLocaleString("en")}</td><td className="font-sans text-muted">&quot;it stays as it is now&quot;</td></tr>
              {g1.noaa_3day && (
                <>
                  <tr className="border-b border-line"><td className="py-2 font-sans text-you">NOAA 3-day forecast, recalibrated</td><td>{f4(g1.noaa_3day.recalibrated)}</td><td>{g1.noaa_3day.n.toLocaleString("en")}</td><td className="font-sans text-muted">Aurora Odds on the same hours: {f4(g1.noaa_3day.model_same_hours)} (L1 alone {f4(g1.noaa_3day.l1_only_same_hours)})</td></tr>
                  <tr className="border-b border-line"><td className="py-2 font-sans text-you">NOAA 3-day forecast, as issued</td><td>{f4(g1.noaa_3day.raw)}</td><td>{g1.noaa_3day.n.toLocaleString("en")}</td><td className="font-sans text-muted">a yes/no forecast scores badly by construction</td></tr>
                </>
              )}
              {g1.noaa_daypre && (
                <tr className="border-b border-line"><td className="py-2 font-sans text-you">NOAA daily predictions, recalibrated</td><td>{f4(g1.noaa_daypre.recalibrated)}</td><td>{g1.noaa_daypre.n.toLocaleString("en")}</td><td className="font-sans text-muted">Aurora Odds on the same hours: {f4(g1.noaa_daypre.model_same_hours)}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-[70ch] text-sm text-muted">
          &quot;Recalibrated&quot; turns NOAA&apos;s forecast Kp into the probability it actually came true with, learned from every other year, including later ones. That gives NOAA an
          advantage we do not get. NOAA forecasters also issue watches and alerts between these products, which are not scored here.
        </p>
      </section>

      <section className="mt-14" aria-labelledby="table">
        <h2 id="table" className="text-xl font-medium text-fg">Every threshold and horizon</h2>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">Skill is the share of the Kp-now climatology&apos;s error removed (higher is better; negative means worse than it).</p>
        <div className="mt-4 overflow-x-auto">
          <ScoreTable rows={rows} />
        </div>
      </section>

      <section className="mt-14" aria-labelledby="cal">
        <h2 id="cal" className="text-xl font-medium text-fg">When we say 30%, does it happen 30% of the time?</h2>
        <div className="mt-4 rounded-[var(--radius-panel)] border border-line bg-surface p-4"><Calibration rows={rows} /></div>
      </section>

      <section className="mt-14" aria-labelledby="storms">
        <h2 id="storms" className="text-xl font-medium text-fg">The 2024 superstorms</h2>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">
          Hour by hour, forecast with only pre-2024 training. A storm that arrives as a sudden shock cannot be seen until it reaches L1, under an hour ahead; NOAA can see it coming
          days earlier from the Sun. This is where our model is weakest.
        </p>
        {Object.entries(s.kp.storms).map(([key, st]) => (
          <figure key={key} className="mt-6 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
            <figcaption className="text-sm text-fg">{st.label}</figcaption>
            <StormChart series={st.series} label={st.label} />
          </figure>
        ))}
      </section>

      <section className="mt-14" aria-labelledby="seen">
        <h2 id="seen" className="text-xl font-medium text-fg">Did people actually see it?</h2>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">
          {vis.n.toLocaleString("en")} Aurorasaurus reports from 2024-2025 (dark sky; observers who did not see it said the sky was clear), forecast 1, 4 and 7 hours before each report
          with a visibility model fitted only on reports before 2024. {Math.round(vis.seen_rate * 100)}% of these reports say &quot;seen&quot;: people report sightings more than misses, so
          these numbers rank methods fairly but flatter everyone&apos;s absolute odds.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted"><tr className="border-b border-line">
              <th className="py-2 font-normal">Forecast made</th><th className="py-2 font-normal">Aurora Odds</th><th className="py-2 font-normal">L1 alone</th><th className="py-2 font-normal">NOAA Kp + view line</th>
              <th className="py-2 font-normal">NOAA Kp + our visibility</th><th className="py-2 font-normal">Kp now</th><th className="py-2 font-normal">Measured Kp (hindsight)</th>
            </tr></thead>
            <tbody className="readout">
              {vis.leads.map((l) => (
                <tr key={l.lead_h} className="border-b border-line">
                  <td className="py-2 font-sans text-fg">{l.lead_h} h before</td><td className="text-aurora">{f4(l.model)}</td><td>{f4(l.l1_only)}</td><td>{f4(l.noaa_kp_view_line)}</td>
                  <td>{f4(l.noaa_kp_our_visibility)}</td><td>{f4(l.persistence)}</td><td className="text-muted">{f4(l.oracle_actual_kp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-[70ch] text-sm text-muted">
          NOAA columns cover the {lead1.noaa_n.toLocaleString("en")} reports with a NOAA 3-day forecast on file (Aurora Odds on those same reports, 1 h ahead: {f4(lead1.model_same_reports)}).
          &quot;Always say the average&quot; scores {f4(lead1.always_average)}.
        </p>
        <figure className="mt-6 rounded-[var(--radius-panel)] border border-line bg-surface p-4">
          <figcaption className="text-sm text-fg">
            Where the aurora was seen: each tile is the share of reports that saw it. The common Kp map line (amber) sits {Math.round(s.visibility.test.boundary[5].view_line - s.visibility.test.boundary[5].ours)}°
            poleward of where half of observers actually saw it at Kp 5 (green).
          </figcaption>
          <BoundaryChart map={vis.map} boundary={vis.boundary} />
        </figure>
      </section>

      <section className="mt-14" aria-labelledby="live">
        <h2 id="live" className="text-xl font-medium text-fg">Live, every night since launch</h2>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">
          Every three hours a scheduled job logs the forecast and NOAA&apos;s, then scores them once GFZ publishes the Kp. The log is public in the repository.
        </p>
        <LiveLog />
      </section>

      <section id="reports" className="mt-14" aria-labelledby="reports-h">
        <h2 id="reports-h" className="text-xl font-medium text-fg">What you reported</h2>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">
          People who are out press &quot;I see it&quot; or &quot;Clear sky, nothing&quot;. Each report is scored against the chance we gave for a clear sky at that place and hour, worked
          out on the server so it cannot be typed in. Like any self-reported data it leans towards sightings.
        </p>
        <ReportTally />
      </section>

      <section className="mt-14 max-w-[70ch] text-sm leading-relaxed text-muted" aria-labelledby="limits">
        <h2 id="limits" className="text-xl font-medium text-fg">Method and limits</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Kp model: an ensemble of small neural networks on hourly OMNI solar wind (time-shifted to Earth) and GFZ Kp since 1998, predicting the whole distribution of the highest Kp in the next 3, 6 and 12 hours. Retrained each year on earlier years only for this scorecard.</li>
          <li>Live inputs come from NOAA&apos;s real-time solar wind at L1 (now SWFO-L1, earlier DSCOVR/ACE), shifted to Earth the same way. It sees a coronal mass ejection only once it reaches L1, under an hour ahead.</li>
          <li>Visibility: a boundary that moves equatorward with Kp, nudged by magnetic local time and moonlight, fitted to Aurorasaurus reports with a term for &quot;seen&quot; reports made where aurora cannot be seen ({Math.round((s.visibility.theta.eps ?? 0) * 100)}% before 2024). Reports skew towards sightings, so the odds may still run high on quiet nights.</li>
          <li>Clouds are Open-Meteo&apos;s forecast, used as the chance the sky is clear; we have not verified it. Darkness and moon are computed from almanac formulas.</li>
          <li>Kp is a planetary 3-hour index; a local substorm can light up the sky for twenty minutes inside a quiet Kp block.</li>
        </ul>
      </section>
    </main>
  );
}

function ScoreTable({ rows }: { rows: KpRow[] }) {
  const heads = ["3h", "6h", "12h"];
  const ks = [...new Set(rows.map((r) => r.k))];
  return (
    <table className="w-full min-w-[800px] text-left text-sm">
      <thead className="text-muted">
        <tr className="border-b border-line">
          <th className="py-2 font-normal">Kp</th><th className="py-2 font-normal">Next</th><th className="py-2 font-normal">Events</th>
          <th className="py-2 font-normal">Aurora Odds</th><th className="py-2 font-normal">L1 alone</th><th className="py-2 font-normal">Kp-now climatology</th><th className="py-2 font-normal">Persistence</th>
          <th className="py-2 font-normal">NOAA recal. (same hours, ours)</th><th className="py-2 font-normal">Skill</th>
        </tr>
      </thead>
      <tbody className="readout">
        {ks.flatMap((k) => heads.map((h) => {
          const r = rows.find((x) => x.k === k && x.head === h);
          if (!r) return null;
          const better = r.model <= r.climatology_persistence;
          return (
            <tr key={`${k}-${h}`} className="border-b border-line">
              <td className="py-1.5">{k}+</td><td>{h}</td><td>{r.events.toLocaleString("en")}</td>
              <td className={better ? "text-aurora" : "text-fg"}>{f4(r.model)}</td><td>{f4(r.l1_only)}</td><td>{f4(r.climatology_persistence)}</td><td>{f4(r.persistence)}</td>
              <td>{r.noaa_3day ? `${f4(r.noaa_3day.recalibrated)} (${f4(r.noaa_3day.model_same_hours)})` : "n/a"}</td>
              <td className={better ? "text-aurora" : "text-storm"}>{skill(r.model, r.climatology_persistence)}</td>
            </tr>
          );
        }))}
      </tbody>
    </table>
  );
}
