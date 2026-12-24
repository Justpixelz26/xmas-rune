/** Reads Rune etchings straight from raw Bitcoin blocks, following ord's rules. No indexer to trust. */
export const runeNumber = (name: string): bigint => {
  let x = 0n;
  for (let i = 0; i < name.length; i++) { if (i) x += 1n; x = x * 26n + BigInt(name.charCodeAt(i) - 65); }
  return x;
};
const U128 = (1n << 128n) - 1n;

/** ord's Rune::minimum_at_height for mainnet: the smallest rune number allowed in a block. */
export function minimumRuneAt(height: number): bigint {
  const START = 840_000, SPAN = 210_000, STEP = 17_500, off = height + 1;
  const steps = [0n]; for (let i = 1; i < 13; i++) steps.push(steps[i - 1] * 26n + 26n);
  if (off < START) return steps[12];
  if (off >= START + SPAN) return 0n;
  const p = off - START, len = 12 - Math.floor(p / STEP), end = steps[len - 1], start = steps[len];
  return start - ((start - end) * BigInt(p % STEP)) / BigInt(STEP);
}
/** Little-endian bytes of the rune number without trailing zeros: what an etching must commit to. */
export function commitment(rune: bigint): Uint8Array {
  const out: number[] = [];
  while (rune > 0n) { out.push(Number(rune & 255n)); rune >>= 8n; }
  return Uint8Array.from(out);
}

class Reader {
  i = 0; private v: DataView;
  constructor(public b: Uint8Array) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.b[this.i++]; }
  u32() { const n = this.v.getUint32(this.i, true); this.i += 4; return n; }
  take(n: number) { if (n < 0 || this.i + n > this.b.length) throw new Error("Block data ends early"); const s = this.b.subarray(this.i, this.i + n); this.i += n; return s; }
  skip(n: number) { this.i += n; if (this.i > this.b.length) throw new Error("Block data ends early"); }
  size() {
    const f = this.u8(); if (f < 253) return f;
    if (f === 253) { const n = this.v.getUint16(this.i, true); this.i += 2; return n; }
    if (f === 254) return this.u32();
    const n = Number(this.v.getBigUint64(this.i, true)); this.i += 8; return n;
  }
}

/** Data pushes of a script. Returns null on a non-push opcode when strict, as ord does for runestones. */
function pushes(s: Uint8Array, from: number, strict: boolean): Uint8Array[] | null {
  const out: Uint8Array[] = [];
  for (let i = from; i < s.length;) {
    const op = s[i++]; let n = -1;
    if (op <= 75) n = op;
    else if (op === 76) { n = s[i]; i += 1; }
    else if (op === 77) { n = s[i] | (s[i + 1] << 8); i += 2; }
    else if (op === 78) { n = (s[i] | (s[i + 1] << 8) | (s[i + 2] << 16)) + s[i + 3] * 2 ** 24; i += 4; }
    else if (strict) return null; else continue;
    if (Number.isNaN(n) || i + n > s.length) return strict ? null : out;
    out.push(s.subarray(i, i + n)); i += n;
  }
  return out;
}

export interface Etching { rune: bigint | null; turbo: boolean; cenotaph: boolean }
/** Decodes the etching in an output script, or null if the script is not a runestone with one. */
export function decodeEtching(script: Uint8Array): Etching | null {
  if (script[0] !== 0x6a || script[1] !== 0x5d) return null;
  const p = pushes(script, 2, true); if (!p) return null;
  const ints: bigint[] = []; let bad = false;
  const all = p.length === 1 ? p[0] : (() => { const b = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of p) { b.set(x, o); o += x.length; } return b; })();
  for (let i = 0; i < all.length;) {
    let v = 0n, sh = 0n, done = false;
    while (i < all.length) { const x = all[i++]; v |= BigInt(x & 127) << sh; if (!(x & 128)) { done = true; break; } sh += 7n; if (sh > 126n) break; }
    if (!done || v > U128) { bad = true; break; }
    ints.push(v);
  }
  let flags = 0n, rune: bigint | null = null, seenFlags = false;
  for (let i = 0; i < ints.length; i += 2) {
    const tag = ints[i]; if (tag === 0n) { if ((ints.length - i - 1) % 4) bad = true; break; }
    if (i + 1 >= ints.length) { bad = true; break; }
    const v = ints[i + 1];
    if (tag === 2n && !seenFlags) { flags = v; seenFlags = true; }
    else if (tag === 4n && rune === null) rune = v;
    else if (tag % 2n === 0n && ![2n, 4n, 6n, 8n, 10n, 12n, 14n, 16n, 18n, 20n, 22n].includes(tag)) bad = true;
  }
  if (!(flags & 1n)) return null;
  return { rune, turbo: Boolean(flags & 4n), cenotaph: bad };
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const includesPush = (script: Uint8Array, want: Uint8Array) => (pushes(script, 0, false) ?? []).some((p) => p.length === want.length && p.every((x, i) => x === want[i]));

export interface FoundEtching { txIndex: number; commits: { txid: string; vout: number }[]; cenotaph: boolean }
/** Finds every etching of `rune` in a raw block, with the inputs whose tapscript carries the commitment. */
export function findEtchings(raw: Uint8Array, rune: bigint): FoundEtching[] {
  const r = new Reader(raw), want = commitment(rune), found: FoundEtching[] = [];
  r.skip(80);
  for (let n = r.size(), t = 0; t < n; t++) {
    r.skip(4);
    let vin = r.size(), segwit = false;
    if (vin === 0) { segwit = r.u8() === 1; vin = r.size(); }
    const ins: { txid: string; vout: number }[] = [];
    for (let i = 0; i < vin; i++) { const id = r.take(32), vout = r.u32(); ins.push({ txid: "", vout }); (ins[i] as { raw?: Uint8Array }).raw = id; r.skip(r.size()); r.skip(4); }
    let hit: Etching | null = null, stone = false;
    for (let o = r.size(); o > 0; o--) {
      r.skip(8); const s = r.take(r.size());
      // Only the first runestone output of a transaction counts.
      if (!stone && s[0] === 0x6a && s[1] === 0x5d) { stone = true; const e = decodeEtching(s); if (e && e.rune === rune) hit = e; }
    }
    const commits: FoundEtching["commits"] = [];
    if (segwit) for (let i = 0; i < vin; i++) {
      const items: Uint8Array[] = []; for (let k = r.size(); k > 0; k--) { const it = r.take(r.size()); if (hit) items.push(it); }
      if (!hit) continue;
      let w = items; if (w.length > 1 && w[w.length - 1][0] === 0x50) w = w.slice(0, -1);
      if (w.length >= 2 && includesPush(w[w.length - 2], want)) commits.push({ txid: hex(Uint8Array.from((ins[i] as unknown as { raw: Uint8Array }).raw).reverse()), vout: ins[i].vout });
    }
    r.skip(4);
    if (hit) found.push({ txIndex: t, commits, cenotaph: hit.cenotaph });
  }
  return found;
}
