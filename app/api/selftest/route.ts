import { lookUpRune } from "@/lib/status";
export const dynamic = "force-dynamic";
export async function GET() {
  const out: Record<string, unknown> = {};
  for (const n of ["ETCHYFUN", "XMAS"]) out[n] = await lookUpRune(n).catch((e) => "ERR " + (e as Error).message);
  const r = await fetch("https://api.mainnet-beta.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: ["GM8EysYT8NRSsoULdeYShbRsUdhoUoiB9EN4eW3YETCH", { encoding: "jsonParsed" }] }) });
  out.solana = r.status; out.type = (await r.json())?.result?.value?.data?.parsed?.type;
  return Response.json(out);
}
