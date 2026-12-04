// A calendar file for the best viewing window, built in the browser (no server, nothing stored).
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

export function buildIcs(e: { start: number; end: number; title: string; description: string; url: string; uid: string; now: number }) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Aurora Odds//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${e.uid}`, `DTSTAMP:${stamp(e.now)}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`,
    `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description)}`, `URL:${e.url}`,
    "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

/** The run of consecutive hours around the best one whose odds are at least half the best. */
export function bestWindow(odds: number[]): [number, number] {
  const b = odds.reduce((m, x, i) => (x > odds[m] ? i : m), 0);
  let lo = b, hi = b;
  while (lo > 0 && odds[lo - 1] >= odds[b] / 2 && odds[lo - 1] > 0) lo--;
  while (hi < odds.length - 1 && odds[hi + 1] >= odds[b] / 2 && odds[hi + 1] > 0) hi++;
  return [lo, hi];
}
