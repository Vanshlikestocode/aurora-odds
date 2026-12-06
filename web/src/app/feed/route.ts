import { oddsFor, readPlace } from "@/lib/placeOdds";

export const dynamic = "force-dynamic";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Guest alerts without sign-up: an RSS feed per departure point that carries an item only on nights the odds
 * reach `min` (default 35%), one item per local night, so a feed reader or Zapier-to-WhatsApp pings once.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const place = readPlace(url.searchParams);
  if (!place) return new Response("Pass lat, lon and name.", { status: 400 });
  const min = Math.min(0.95, Math.max(0.05, Number(url.searchParams.get("min") ?? 35) / 100 || 0.35));
  const site = `${url.protocol}//${url.host}`;
  const page = `${site}/?${new URLSearchParams({ lat: String(place.lat), lon: String(place.lon), name: place.name })}`;
  let item = "";
  try {
    const o = await oddsFor(place);
    if (o.best && o.best.odds >= min) {
      // a "night" is the local date at the start of the best hour minus 12 h, so 23:00 and 02:00 share one item
      const night = new Intl.DateTimeFormat("en-CA", { timeZone: o.tz }).format(o.best.t - 12 * 3600_000);
      const title = `Aurora go tonight at ${place.name}: ${Math.round(o.best.odds * 100)}% around ${o.fmt(o.best.t)}`;
      item = `<item><title>${esc(title)}</title><link>${esc(page)}</link><guid isPermaLink="false">${esc(`${place.lat},${place.lon}:${night}`)}</guid>
<pubDate>${new Date(o.issued).toUTCString()}</pubDate><description>${esc(`Chance of seeing the aurora: ${Math.round(o.best.odds * 100)}% around ${o.fmt(o.best.t)} (${o.tz}). Aurora in the sky if clear ${Math.round(o.best.aurora * 100)}%, clear sky ${o.best.clear == null ? "n/a" : Math.round(o.best.clear * 100) + "%"}. Check again before you leave.`)}</description></item>`;
    }
  } catch {
    // feeds down: serve an empty channel rather than an error, so readers keep polling
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(`Aurora go alerts: ${place.name}`)}</title><link>${esc(page)}</link>
<description>${esc(`An item appears when the chance of seeing the aurora at ${place.name} reaches ${Math.round(min * 100)}%. From Aurora Odds.`)}</description><ttl>30</ttl>
${item}</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, s-maxage=900" } });
}
