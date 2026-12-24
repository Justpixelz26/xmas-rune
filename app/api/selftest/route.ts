export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET() {
  const out: Record<string, unknown> = {};
  const e = "GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH";
  for (const u of ["https://api.etchy.fun/", "https://api.etchy.fun/api/v1", "https://api.etchy.fun/openapi.json", "https://api.etchy.fun/api/v1/runes/" + e, "https://api.etchy.fun/api/v1/runes/XMAS", "https://api.etchy.fun/api/launch/rune-name?name=XMAS", "https://api.etchy.fun/api/launch/pairs?venue=PUMP", "https://api.etchy.fun/api/site", "https://etchy.fun/api/launch/pairs?venue=PUMP", "https://etchy.fun/llms.txt"]) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(8000) }); out[u] = [r.status, r.headers.get("content-type"), (await r.text()).slice(0, 2500)]; } catch (x) { out[u] = String(x); }
  }
  return Response.json(out);
}
