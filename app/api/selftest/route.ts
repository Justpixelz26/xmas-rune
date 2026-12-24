export const dynamic = "force-dynamic";
export const maxDuration = 40;
export async function GET() {
  const out: Record<string, unknown> = {};
  const w = "GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH";
  for (const u of [`/api/launch/rune-name?name=XMAS&wallet=${w}`, `/api/launch/rune-name?name=ETCHYFUN&wallet=${w}`, `/api/launch/rune-name?name=XMAS`, `/api/coins/${w}`]) {
    try { const r = await fetch("https://etchyfun.com" + u, { signal: AbortSignal.timeout(8000) }); out[u] = [r.status, (await r.text()).slice(0, 1500)]; } catch (e) { out[u] = String(e); }
  }
  return Response.json(out);
}
