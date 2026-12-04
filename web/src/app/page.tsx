import type { Metadata } from "next";
import { Home } from "@/components/Home";
import { loadScorecard, periodLabel, trustRows } from "@/lib/scorecard";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A shared link previews that place's odds; without a place, the plain card.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  const lat = one("lat"), lon = one("lon"), name = one("name");
  const params = lat && lon ? `?${new URLSearchParams({ lat, lon, ...(name ? { name } : {}) })}` : "";
  const title = name ? `Aurora odds tonight: ${name.slice(0, 60)}` : undefined;
  return {
    ...(title ? { title } : {}),
    openGraph: { images: [{ url: `/og${params}`, width: 1200, height: 630 }], ...(title ? { title } : {}) },
    twitter: { card: "summary_large_image", images: [`/og${params}`] },
  };
}

export default function Page() {
  const s = loadScorecard();
  return <Home trust={trustRows(s)} scorePeriod={periodLabel(s)} />;
}
