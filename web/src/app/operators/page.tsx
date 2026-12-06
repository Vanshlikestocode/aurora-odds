import type { Metadata } from "next";
import Link from "next/link";
import { OperatorsTool } from "@/components/OperatorsTool";

export const metadata: Metadata = {
  title: "Aurora Odds for tour operators: a go/no-go your guests can trust",
  description: "An embeddable tonight go/no-go per departure point, guest alerts by RSS or JSON, and a public track record for every place.",
};

const REQUEST = "https://github.com/Vanshlikestocode/aurora-odds/issues/new?" + new URLSearchParams({
  title: "Operator pilot request",
  body: "Company:\nDeparture points (town or coordinates):\nHow you tell guests today (WhatsApp, email, app):\n",
}).toString();

export default function Operators() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <nav className="flex items-center justify-between">
        <Link href="/" className="text-lg font-bold text-fg">Aurora Odds</Link>
        <div className="flex gap-4 text-sm">
          <Link href="/scorecard" className="text-muted underline-offset-4 hover:text-fg hover:underline">Scorecard</Link>
          <Link href="/" className="text-muted underline-offset-4 hover:text-fg hover:underline">Tonight&apos;s odds</Link>
        </div>
      </nav>

      <header className="mt-10 max-w-[68ch]">
        <h1 className="text-3xl font-medium text-fg sm:text-4xl">Tell your guests whether tonight is on, with a number you can stand behind</h1>
        <p className="mt-4 text-lg text-muted">
          A go/no-go for each departure point, from live solar-wind data, cloud, darkness and moon. Unlike any other aurora forecast, every number comes with how
          often it has come true there.
        </p>
      </header>

      <section aria-labelledby="build" className="mt-10">
        <h2 id="build" className="text-xl font-medium text-fg">Your widget</h2>
        <p className="mt-2 max-w-[70ch] text-sm text-muted">
          Go at 35% or more for the best hour tonight, maybe at 12%, otherwise no-go. It refreshes itself every 15 minutes. Nothing about your guests is collected.
        </p>
        <div className="mt-6"><OperatorsTool /></div>
      </section>

      <section aria-labelledby="pricing" className="mt-16 border-t border-line pt-10">
        <h2 id="pricing" className="text-xl font-medium text-fg">Pricing</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
            <p className="text-lg font-medium text-fg">Chasers</p>
            <p className="readout mt-1 text-3xl text-fg">Free</p>
            <ul className="mt-4 flex flex-col gap-2 text-sm text-muted">
              <li>Hour-by-hour odds for any place, clearer skies nearby, storm replays</li>
              <li>The full public scorecard</li>
              <li>The widget, the RSS feed and the JSON for one place</li>
            </ul>
          </div>
          <div className="rounded-[var(--radius-panel)] border border-aurora bg-surface p-5">
            <p className="text-lg font-medium text-fg">Operator</p>
            <p className="mt-1"><span className="readout text-3xl text-aurora">$49</span><span className="text-sm text-muted"> / month</span></p>
            <ul className="mt-4 flex flex-col gap-2 text-sm text-muted">
              <li>Widgets and guest alerts for all your departure points, in your colours</li>
              <li>Alerts sent for you by WhatsApp or SMS at your threshold</li>
              <li>A monthly scorecard for your locations: on nights we said go, how often guests saw it</li>
              <li>Uptime commitment and a named contact</li>
            </ul>
            <p className="mt-4 text-sm text-fg">In pilot: no payment is taken yet.</p>
            <a href={REQUEST} target="_blank" rel="noopener" className="mt-3 inline-flex h-11 items-center rounded-[var(--radius-chip)] bg-aurora px-4 font-medium text-aurora-fg">
              Request a pilot
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
