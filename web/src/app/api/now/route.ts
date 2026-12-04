import { cachedNow } from "@/lib/nowCache";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { body, stale } = await cachedNow();
    return Response.json(stale ? { ...body, stale: true } : body, {
      headers: { "Cache-Control": stale ? "public, s-maxage=60" : "public, s-maxage=300, stale-while-revalidate=900" },
    });
  } catch (e) {
    return Response.json({ error: "The NOAA space weather feeds did not answer. Try again in a minute.", detail: String(e).slice(0, 200) }, { status: 503 });
  }
}
