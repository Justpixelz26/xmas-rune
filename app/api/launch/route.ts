import { config } from "@/config/project";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const r = await fetch(`${config.watcherUrl}/state`, { cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(String(r.status));
    return Response.json(await r.json(), { headers: { "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=10" } });
  } catch { return Response.json({ error: "The launch watcher can't be reached." }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
