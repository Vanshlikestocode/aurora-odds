// Tonight's go/no-go for a departure point, from the hourly odds. Thresholds are fixed and published so the
// per-place scorecard can say how often each verdict came true.
import type { HourOdds } from "./odds.ts";

export const GO = 0.35;
export const MAYBE = 0.12;
export type Verdict = "go" | "maybe" | "no" | "light";

export function verdict(hours: HourOdds[]): { verdict: Verdict; best: HourOdds | null } {
  const dark = hours.filter((h) => h.dark > 0.5);
  if (!dark.length) return { verdict: "light", best: null };
  const best = hours.reduce((m, h) => (h.odds > m.odds ? h : m), hours[0]);
  return { verdict: best.odds >= GO ? "go" : best.odds >= MAYBE ? "maybe" : "no", best };
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  go: "Go", maybe: "Maybe", no: "No-go", light: "Too light",
};
