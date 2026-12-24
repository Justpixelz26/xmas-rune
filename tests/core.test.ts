import { describe, expect, it } from "vitest";
import { commitment, decodeEtching, findEtchings, minimumRuneAt, runeNumber } from "../supabase/functions/xmas-launch/bitcoin";
import { base58, decodeCurve, isAddress, pairChecks, passes, programAddress, PUMP, TOKEN_2022, unbase58, USDC, WSOL } from "../supabase/functions/xmas-launch/pump";
import { decide, dryRun, type Facts } from "../supabase/functions/xmas-launch/machine";

const leb = (n: bigint) => { const o: number[] = []; do { let b = Number(n & 127n); n >>= 7n; if (n) b |= 128; o.push(b); } while (n); return o; };
const stone = (...ints: bigint[]) => { const p = ints.flatMap(leb); return Uint8Array.from([0x6a, 0x5d, p.length, ...p]); };
const XMAS = runeNumber("XMAS");

describe("Rune names", () => {
  it("numbers names like ord", () => { expect(runeNumber("A")).toBe(0n); expect(runeNumber("Z")).toBe(25n); expect(runeNumber("AA")).toBe(26n); expect(XMAS).toBe(430656n); });
  it("opens XMAS at exactly block 981,707", () => { expect(minimumRuneAt(981_706) <= XMAS).toBe(false); expect(minimumRuneAt(981_707) <= XMAS).toBe(true); });
  it("opens four-letter names at 980,000", () => { expect(minimumRuneAt(979_999)).toBeGreaterThan(runeNumber("ZZZZ")); expect(minimumRuneAt(980_000)).toBeLessThanOrEqual(runeNumber("ZZZZ")); });
});
describe("Runestones", () => {
  it("reads an etching", () => expect(decodeEtching(stone(2n, 1n, 4n, XMAS))).toMatchObject({ rune: XMAS, cenotaph: false }));
  it("ignores a mint and a plain OP_RETURN", () => { expect(decodeEtching(stone(20n, 981_707n, 20n, 5n))).toBeNull(); expect(decodeEtching(Uint8Array.from([0x6a, 2, 1, 2]))).toBeNull(); });
  it("flags a malformed runestone", () => expect(decodeEtching(stone(2n, 1n, 4n, XMAS, 126n, 1n))).toMatchObject({ cenotaph: true }));
  const block = (script: Uint8Array, witness: Uint8Array[]) => {
    const tx = [2, 0, 0, 0, 0, 1, 1, ...Array(31).fill(0), 0xab, 1, 0, 0, 0, 0, 255, 255, 255, 255, 1, ...Array(8).fill(0), script.length, ...script, witness.length, ...witness.flatMap((w) => [w.length, ...w]), 0, 0, 0, 0];
    return Uint8Array.from([...Array(80).fill(0), 1, ...tx]);
  };
  const tap = Uint8Array.from([3, ...commitment(XMAS)]);
  it("finds our name and its commitment in a raw block", () => {
    const f = findEtchings(block(stone(2n, 1n, 4n, XMAS), [Uint8Array.from([1]), tap, Uint8Array.from([0xc0])]), XMAS);
    expect(f).toHaveLength(1); expect(f[0].commits).toEqual([{ txid: "ab" + "00".repeat(31), vout: 1 }]);
  });
  it("skips other names", () => expect(findEtchings(block(stone(2n, 1n, 4n, runeNumber("XMAR")), [Uint8Array.from([1]), tap, Uint8Array.from([0xc0])]), XMAS)).toHaveLength(0));
  it("shows no commitment for a sniped fake", () => expect(findEtchings(block(stone(2n, 1n, 4n, XMAS), [Uint8Array.from([1])]), XMAS)[0].commits).toHaveLength(0));
  it("refuses a cut-off block", () => expect(() => findEtchings(block(stone(2n, 1n, 4n, XMAS), [tap, tap]).slice(0, 120), XMAS)).toThrow());
});
describe("Pump.fun pair rules", () => {
  const curve = (o: { complete?: boolean; mayhem?: boolean; quote?: string; depth?: number; holder?: boolean } = {}) => {
    const d = new Uint8Array(200); d.set([23, 183, 248, 55, 96, 216, 172, 96]); d[48] = o.complete ? 1 : 0; d[81] = o.mayhem ? 1 : 0; if (o.quote) d.set(unbase58(o.quote), 83); d[124] = o.holder ? 1 : 0; d[141] = o.depth ?? 0; return decodeCurve(d);
  };
  const p = (c: ReturnType<typeof curve> | null, hasPool: boolean | null = null, mintOwner: string | null = TOKEN_2022) => pairChecks({ mint: "m", mintOwner, curve: c, hasPool, maxDepth: 2 });
  it("round-trips addresses", () => { expect(base58(unbase58(USDC))).toBe(USDC); expect(isAddress(WSOL)).toBe(true); expect(isAddress("0OIl")).toBe(false); });
  it("derives Pump.fun's published addresses", async () => {
    expect(await programAddress(["global"], PUMP)).toBe("4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf");
    expect(await programAddress(["__event_authority"], PUMP)).toBe("Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1");
    expect(await programAddress(["quote-control"], PUMP)).toBe("6z6GDdfb2AjR9ZhJmAUQ5cipJCVxQvLJhB2H8mCwTFBP");
  });
  it("reads the quote and depth", () => expect(curve({ quote: USDC, depth: 1, holder: true })).toMatchObject({ quoteMint: USDC, depth: 1, holderReward: true }));
  it("accepts a normal SOL coin", () => expect(passes(p(curve()))).toBe(true));
  it("refuses Mayhem, non-Pump and too-deep coins", () => { expect(passes(p(curve({ mayhem: true })))).toBe(false); expect(passes(p(null))).toBe(false); expect(p(curve({ depth: 2, quote: USDC })).depth.ok).toBe(false); });
  it("waits while a full curve has no pool", () => { expect(p(curve({ complete: true }), false).migration.ok).toBe(false); expect(p(curve({ complete: true }), true).migration.ok).toBe(true); });
  it("never assumes an unknown pair is listed", () => expect(p(curve({ quote: TOKEN_2022 })).base.ok).toBeNull());
  it("rejects data that isn't a curve", () => expect(() => decodeCurve(new Uint8Array(200))).toThrow());
});
describe("Launch machine", () => {
  for (const r of dryRun(981_707)) it(`dry run: ${r.name}`, () => { for (const s of r.steps) expect(`${s.label}: ${s.got}`).toBe(`${s.label}: ${s.want}`); });
  const base: Facts = { target: 100, height: 100, heightConflict: false, scannedTo: 100, etchedId: null, originalMint: "O", pumpPair: true, etchyPair: true, reservation: { recorded: true, txOk: true, spentSol: 1, confirmed: true }, launch: { recorded: true, txOk: true, spentSol: .5 }, runeMint: "R", runeQuote: "O", runeMintLive: true, etchy: { runeId: "101:3", nameMatches: true, bridge: true }, limits: { reservationSol: 2, totalSol: 3 }, stopped: false };
  it("won't call the Rune confirmed on Etchy's word alone", () => expect(decide({ ...base, height: 200 }).stage).toBe("live_solana"));
  it("won't show the bridge before six confirmations", () => expect(decide({ ...base, height: 105, etchedId: "101:3" }).stage).toBe("live_solana"));
  it("halts on a failed transaction and on total overspend", () => { expect(decide({ ...base, launch: { recorded: true, txOk: false, spentSol: null } }).halt).toBe("bad_transaction"); expect(decide({ ...base, launch: { recorded: true, txOk: true, spentSol: 2.5 } }).halt).toBe("over_budget"); });
  it("halts when sources disagree", () => expect(decide({ ...base, heightConflict: true }).halt).toBe("data_conflict"));
  it("does nothing before the unlock, whatever else is set", () => expect(decide({ ...base, height: 99 }).stage).toBe("awaiting_unlock"));
});
