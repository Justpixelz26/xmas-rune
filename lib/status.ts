import { config } from "@/config/project";
import { EMPTY, type Status } from "./launch";

/** Read-only lookups. No keys, no wallets, no transactions. */
const HEIGHT_URL = "https://mempool.space/api/blocks/tip/height";
const HEIGHT_BACKUP = "https://blockstream.info/api/blocks/tip/height";

let last: Status = EMPTY;

async function get(url: string, init?: RequestInit) {
  const r = await fetch(url, { cache: "no-store", ...init, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r;
}
async function readHeight(url: string) {
  const n = Number((await (await get(url)).text()).trim());
  if (!Number.isInteger(n) || n < 900_000) throw new Error(`${url} sent an unexpected height`);
  return n;
}
async function readBlockTime(base: string, height: number) {
  const hash = (await (await get(`${base}/block-height/${height}`)).text()).trim();
  const block = (await (await get(`${base}/block/${hash}`)).json()) as { timestamp: number };
  return block.timestamp * 1000;
}
async function verifyMint(): Promise<boolean> {
  const mint = config.launch.contractAddress;
  if (!mint) return false;
  if (last.mintVerified) return true;
  const r = await get("https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed" }] }),
  });
  const j = (await r.json()) as { result?: { value?: { data?: { parsed?: { type?: string } } } | null } };
  return j.result?.value?.data?.parsed?.type === "mint";
}
/** Looks for any Rune etched as XMAS. A hit is shown as a fact, never as proof it is ours. */
async function findRune(): Promise<string | null> {
  if (last.etchedRuneId) return last.etchedRuneId;
  const r = await fetch(`https://ordinals.com/rune/${config.runeName}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`ordinals.com answered ${r.status}`);
  const html = await r.text();
  return html.match(/<dt>id<\/dt>\s*<dd[^>]*>\s*(\d+:\d+)/i)?.[1] ?? null;
}

export async function getStatus(): Promise<Status> {
  let height: number | null = null, blockTime: number | null = null;
  for (const url of [HEIGHT_URL, HEIGHT_BACKUP]) {
    try {
      height = await readHeight(url);
      // A lagging node must never move the count backwards.
      if (last.height !== null && height < last.height) height = last.height;
      blockTime = height === last.height ? last.blockTime : null;
      blockTime ??= await readBlockTime(url.replace("/blocks/tip/height", ""), height).catch(() => null);
      break;
    } catch (e) { console.warn("[status]", (e as Error).message); }
  }
  const ok = height !== null;
  const h = height ?? last.height;
  const [mintVerified, etchedRuneId] = await Promise.all([
    verifyMint().catch(() => last.mintVerified),
    h !== null && h >= config.bitcoin.targetBlock ? findRune().catch(() => last.etchedRuneId) : null,
  ]);
  last = ok
    ? { height, blockTime, verifiedAt: Date.now(), stale: false, mintVerified, etchedRuneId }
    : { ...last, stale: true, mintVerified, etchedRuneId };
  return last;
}
