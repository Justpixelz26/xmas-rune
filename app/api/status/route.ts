import { getStatus } from "@/lib/status";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function GET() {
  const status = await getStatus();
  const failed = status.height === null;
  return Response.json(status, {
    status: failed ? 503 : 200,
    headers: { "Cache-Control": status.stale || failed ? "no-store" : "public, max-age=0, s-maxage=15, stale-while-revalidate=15" },
  });
}
