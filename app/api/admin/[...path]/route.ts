import { cookies } from "next/headers";
import { config } from "@/config/project";
/** Passes dashboard calls to the watcher. The session lives in a cookie that page scripts can't read. */
const COOKIE = "__Host-xmas-admin", ALLOWED = ["login/request", "login/verify", "state", "action", "signout"];
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function pass(req: Request, path: string) {
  if (!ALLOWED.includes(path)) return Response.json({ error: "Not found" }, { status: 404 });
  if (req.method === "POST") {
    const from = req.headers.get("origin");
    if (!from || new URL(from).host !== req.headers.get("host") || !req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Not allowed" }, { status: 403 });
  }
  const jar = await cookies(), login = path.startsWith("login/");
  const r = await fetch(`${config.watcherUrl}/${login ? path : `admin/${path}`}`, {
    method: req.method, cache: "no-store", signal: AbortSignal.timeout(55_000),
    headers: { "content-type": "application/json", "x-xmas-session": jar.get(COOKIE)?.value ?? "" }, body: req.method === "POST" ? (await req.text()).slice(0, 8000) || "{}" : undefined,
  }).catch(() => null);
  if (!r) return Response.json({ error: "The launch watcher can't be reached. Try again in a moment." }, { status: 503 });
  const body = await r.json().catch(() => ({ error: "Unexpected answer from the watcher." }));
  if (path === "login/verify" && r.ok) { jar.set(COOKIE, body.session, { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 43_200 }); return Response.json({ ok: true }); }
  if (path === "signout") jar.delete(COOKIE);
  return Response.json(body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
type C = { params: Promise<{ path: string[] }> };
export const GET = async (req: Request, c: C) => pass(req, (await c.params).path.join("/"));
export const POST = async (req: Request, c: C) => pass(req, (await c.params).path.join("/"));
