// Upstash Redis over its REST API (what Vercel's KV storage now is): no client library needed.
const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

export const redisEnabled = () => !!(url && token);
// production, preview and local runs keep separate lists, so tests never touch real reports
export const key = (name: string) => `${name}:${process.env.VERCEL_ENV ?? "development"}`;

/** Runs commands in one round trip; returns each result. */
export async function redis(...commands: (string | number)[][]): Promise<unknown[]> {
  const r = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands.map((c) => c.map(String))),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`redis ${r.status}`);
  const out = (await r.json()) as { result?: unknown; error?: string }[];
  const bad = out.find((x) => x.error);
  if (bad) throw new Error(bad.error);
  return out.map((x) => x.result);
}
