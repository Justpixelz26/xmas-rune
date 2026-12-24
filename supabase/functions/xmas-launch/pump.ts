/** Reads Pump.fun's on-chain accounts to decide whether a coin can be the quote of a new coin. Rules: pump-public-docs, CREATE_WITH_PUMP_COIN_QUOTE.md */
export const PUMP = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const WSOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const ZERO = "11111111111111111111111111111111";
const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(b: Uint8Array): string {
  let n = 0n, z = 0, s = ""; for (const x of b) n = (n << 8n) | BigInt(x);
  while (z < b.length && b[z] === 0) z++;
  while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  return "1".repeat(z) + s;
}
export function unbase58(s: string): Uint8Array {
  let n = 0n; for (const c of s) { const i = A.indexOf(c); if (i < 0) throw new Error("Not a Solana address"); n = n * 58n + BigInt(i); }
  const out: number[] = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c !== "1") break; out.unshift(0); }
  return Uint8Array.from(out);
}
export const isAddress = (s: string) => { try { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) && unbase58(s).length === 32; } catch { return false; } };

export interface Curve { complete: boolean; mayhem: boolean; quoteMint: string; holderReward: boolean; creatorFeeBps: number; depth: number; creator: string }
export function decodeCurve(d: Uint8Array): Curve {
  const disc = [23, 183, 248, 55, 96, 216, 172, 96];
  if (d.length < 49 || !disc.every((x, i) => d[i] === x)) throw new Error("Not a Pump.fun bonding curve");
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), at = (o: number, n: number) => d.length >= o + n;
  // 8 disc, 5 x u64, bool, creator, bool, bool, quote, u64, bool, bool, 2 x u64, u8 depth. Older accounts are shorter.
  const q = at(83, 32) ? base58(d.subarray(83, 115)) : ZERO;
  return {
    creator: at(49, 32) ? base58(d.subarray(49, 81)) : ZERO, complete: d[48] === 1, mayhem: at(81, 1) && d[81] === 1, quoteMint: q === ZERO ? WSOL : q,
    creatorFeeBps: at(115, 8) ? Number(v.getBigUint64(115, true)) : 0, holderReward: at(124, 1) && d[124] === 1, depth: at(141, 1) ? d[141] : 0,
  };
}
export type Check = { ok: boolean | null; text: string };
export interface PairInput { mint: string; mintOwner: string | null; curve: Curve | null; hasPool: boolean | null; maxDepth: number | null }
/** ok: true passes, false fails, null can't be decided yet. */
export function pairChecks(p: PairInput): Record<string, Check> {
  const c = p.curve;
  return {
    mint: { ok: p.mintOwner === null ? false : p.mintOwner === TOKEN || p.mintOwner === TOKEN_2022, text: p.mintOwner === null ? "No token exists at this address." : p.mintOwner === TOKEN_2022 ? "Token-2022 mint, supported." : p.mintOwner === TOKEN ? "SPL token mint, supported." : "This address isn't a token mint." },
    pumpCoin: { ok: Boolean(c), text: c ? "It has a Pump.fun bonding curve." : "It wasn't launched on Pump.fun." },
    mayhem: { ok: c ? !c.mayhem : null, text: !c ? "Needs a Pump.fun coin first." : c.mayhem ? "It's a Mayhem coin, which Pump.fun refuses as a pair." : "Not a Mayhem coin." },
    base: { ok: c ? (c.quoteMint === WSOL || c.quoteMint === USDC ? true : null) : null, text: !c ? "Needs a Pump.fun coin first." : c.quoteMint === WSOL ? "Paired with SOL." : c.quoteMint === USDC ? "Paired with USDC." : "Paired with another token. Check that Pump.fun lists it." },
    depth: { ok: c && p.maxDepth !== null ? c.depth + 1 <= p.maxDepth : null, text: !c || p.maxDepth === null ? "Waiting for on-chain data." : `The new coin would be depth ${c.depth + 1}. Pump.fun allows ${p.maxDepth}.` },
    migration: { ok: c ? (c.complete ? p.hasPool : true) : null, text: !c ? "Needs a Pump.fun coin first." : !c.complete ? "Still on its curve, which is allowed." : p.hasPool ? "Graduated, and its pool exists." : "The curve is full but its pool isn't open yet. Wait for migration." },
  };
}
export const passes = (c: Record<string, Check>) => Object.values(c).every((x) => x.ok === true);
export const fails = (c: Record<string, Check>) => Object.values(c).some((x) => x.ok === false);

/* Program addresses, without a wallet library. */
const P = (1n << 255n) - 19n;
const pow = (b: bigint, e: bigint) => { let r = 1n; b %= P; while (e) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; e >>= 1n; } return r; };
const D = (P - 121665n) * pow(121666n, P - 2n) % P;
/** True when 32 bytes decode to an ed25519 point. Program addresses must not. */
export function onCurve(b: Uint8Array): boolean {
  let y = 0n; for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? b[i] & 127 : b[i]);
  const y2 = (y * y) % P, u = (y2 - 1n + P) % P, v = (D * y2 + 1n) % P;
  return u === 0n || pow(u * v % P, (P - 1n) / 2n) === 1n;
}
export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));
const text = new TextEncoder();
export async function programAddress(seeds: (string | Uint8Array)[], program: string): Promise<string> {
  const parts = seeds.map((s) => (typeof s === "string" ? text.encode(s) : s));
  for (let bump = 255; bump >= 0; bump--) {
    const all = [...parts, Uint8Array.of(bump), unbase58(program), text.encode("ProgramDerivedAddress")], o = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
    let i = 0; for (const x of all) { o.set(x, i); i += x.length; }
    const h = await sha256(o); if (!onCurve(h)) return base58(h);
  }
  throw new Error("No program address");
}
