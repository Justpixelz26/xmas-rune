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
  last = ok
    ? { height, blockTime, verifiedAt: Date.now(), stale: false }
    : { ...last, stale: true };
  return last;
}
