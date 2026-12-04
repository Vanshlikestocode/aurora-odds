"use client";

import type { HourOdds } from "@/lib/odds";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Tonight, hour by hour, laid out like an all-sky camera keogram: time runs left to right, and each hour stacks
 * the final odds over the three things that make them: aurora in your sky, darkness, clear sky.
 */
export function HourStrip({ hours, fmtHour, best, sel, onSel }: {
  hours: HourOdds[]; fmtHour: (t: number) => string; best: number; sel: number; onSel: (i: number) => void;
}) {
  const max = Math.max(0.05, ...hours.map((h) => h.odds));
  return (
    <div className="overflow-x-auto pb-2" role="region" aria-label="Odds for each of the next 12 hours" tabIndex={0}>
      <table className="w-full min-w-[640px] border-separate border-spacing-x-1 text-center">
        <caption className="sr-only">Chance of seeing the aurora each hour, with what it is made of</caption>
        <thead>
          <tr>
            <th scope="row" className="w-24 text-left text-xs font-normal text-muted">Local time</th>
            {hours.map((h, i) => (
              <th key={h.t} scope="col" className="text-xs font-normal">
                <button
                  type="button"
                  onClick={() => onSel(i)}
                  aria-pressed={i === sel}
                  aria-label={`Show ${fmtHour(h.t)} on the globe`}
                  className={`readout w-full rounded-[var(--radius-chip)] py-1 ${i === sel ? "bg-raised text-fg" : i === best ? "text-you" : "text-muted"} hover:text-fg`}
                >
                  {fmtHour(h.t)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="text-left text-sm font-medium text-fg">Chance you see it</th>
            {hours.map((h, i) => (
              <td key={h.t} className="pt-2 align-bottom">
                <div className="mx-auto flex h-28 w-full max-w-9 flex-col justify-end rounded-full bg-raised p-[3px]">
                  <div
                    className={`w-full rounded-full ${i === best ? "bg-aurora" : "bg-aurora/60"}`}
                    style={{ height: `${Math.max(h.odds > 0.005 ? 8 : 0, (h.odds / max) * 100)}%`, transition: "height var(--dur-slow) var(--ease-out)" }}
                  />
                </div>
                <div className={`readout mt-1 text-sm ${i === best ? "text-aurora" : "text-fg"}`}>{pct(h.odds)}</div>
              </td>
            ))}
          </tr>
          <Track label="Aurora in your sky if clear" hours={hours} value={(h) => h.aurora} tone="aurora" note="from the solar wind and Kp" />
          <Track label="Darkness" hours={hours} value={(h) => h.dark} tone="edge" note="sun 6° to 18° below the horizon" text={(h) => (h.dark >= 0.99 ? "night" : h.dark <= 0.01 ? "light" : "dusk")} />
          <Track label="Clear sky" hours={hours} value={(h) => h.clear ?? 0} tone="cloud" note="Open-Meteo cloud forecast" text={(h) => (h.clear == null ? "n/a" : pct(h.clear))} />
          <Track label="Moonlight" hours={hours} value={(h) => h.glare} tone="muted" note="washes out faint aurora" text={(h) => (h.glare < 0.02 ? "none" : pct(h.glare))} />
        </tbody>
      </table>
    </div>
  );
}

function Track({ label, hours, value, tone, note, text }: {
  label: string; hours: HourOdds[]; value: (h: HourOdds) => number; tone: string; note: string; text?: (h: HourOdds) => string;
}) {
  return (
    <tr>
      <th scope="row" className="pt-2 text-left text-xs font-normal leading-tight text-muted">
        <span className="block text-fg">{label}</span>
        <span className="hidden sm:block">{note}</span>
      </th>
      {hours.map((h) => (
        <td key={h.t} className="pt-2">
          <div className="relative h-8 overflow-hidden rounded-[var(--radius-chip)] bg-raised">
            <span className="readout block pt-1 text-[0.6875rem] leading-4 text-fg">{text ? text(h) : pct(value(h))}</span>
            <span className="absolute bottom-0 left-0 h-1 rounded-full" style={{ width: `${Math.round(value(h) * 100)}%`, background: `var(--color-${tone})` }} />
          </div>
        </td>
      ))}
    </tr>
  );
}
