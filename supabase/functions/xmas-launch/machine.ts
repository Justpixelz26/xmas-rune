/** The launch, as a pure function of what has been verified. It never guesses: every stage needs its own evidence. */
export const STAGES = ["awaiting_unlock", "verifying_name", "validating_pair", "reserving", "awaiting_reservation", "ready", "launching", "live_solana", "rune_confirmed", "bridge_enabled"] as const;
export type Stage = (typeof STAGES)[number];
export type Halt = "emergency_stop" | "name_taken" | "pair_rejected" | "wrong_pair" | "over_budget" | "data_conflict" | "bad_transaction";

export interface Facts {
  target: number; height: number | null; heightConflict: boolean;
  /** Blocks from the target up to `scannedTo` have been read for an etching of the name. */
  scannedTo: number | null;
  etchedId: string | null;
  originalMint: string | null; pumpPair: boolean | null; etchyPair: boolean | null;
  reservation: { recorded: boolean; txOk: boolean | null; spentSol: number | null; confirmed: boolean };
  launch: { recorded: boolean; txOk: boolean | null; spentSol: number | null };
  runeMint: string | null; runeQuote: string | null; runeMintLive: boolean;
  etchy: { runeId: string | null; nameMatches: boolean; bridge: boolean } | null;
  limits: { reservationSol: number; totalSol: number | null };
  stopped: boolean;
}
export interface Result { stage: Stage; halt: Halt | null; reason: string | null }
const CONFIRMATIONS = 6;

export function decide(f: Facts): Result {
  const ourRune = f.etchy?.nameMatches ? f.etchy.runeId : null;
  const spent = (f.reservation.spentSol ?? 0) + (f.launch.spentSol ?? 0);
  const halt = (h: Halt, reason: string): Result => ({ stage: stage(f, ourRune), halt: h, reason });
  if (f.stopped) return halt("emergency_stop", "The emergency stop is on.");
  if (f.heightConflict) return halt("data_conflict", "Bitcoin data sources disagree about the block height.");
  if (f.reservation.txOk === false || f.launch.txOk === false) return halt("bad_transaction", "A recorded transaction failed or can't be matched to the launch wallet.");
  if ((f.reservation.spentSol ?? 0) > f.limits.reservationSol) return halt("over_budget", `The reservation cost ${f.reservation.spentSol} SOL, over the ${f.limits.reservationSol} SOL limit.`);
  if (f.limits.totalSol !== null && spent > f.limits.totalSol) return halt("over_budget", `Total spend is ${spent.toFixed(4)} SOL, over the ${f.limits.totalSol} SOL limit.`);
  // The pair must be the original coin. Any other quote stops everything and is never shown as live.
  if (f.runeMintLive && f.originalMint && f.runeQuote !== f.originalMint) return halt("wrong_pair", "The launched token is not paired with the original $XMAS.");
  if (f.etchedId && ourRune !== f.etchedId && !f.launch.recorded) return halt("name_taken", `XMAS was etched as Rune ${f.etchedId} and it isn't ours.`);
  if (f.etchedId && ourRune && ourRune !== f.etchedId) return halt("name_taken", `XMAS was etched as Rune ${f.etchedId}, but our token reports ${ourRune}.`);
  if (f.originalMint && (f.pumpPair === false || f.etchyPair === false)) return halt("pair_rejected", f.pumpPair === false ? "Pump.fun's rules don't allow the original $XMAS as the pair." : "Etchy doesn't accept the original $XMAS as the pair.");
  return { stage: stage(f, ourRune), halt: null, reason: null };
}
function stage(f: Facts, ourRune: string | null): Stage {
  const rightPair = f.runeMintLive && Boolean(f.originalMint) && f.runeQuote === f.originalMint;
  if (f.height === null || f.height < f.target) return "awaiting_unlock";
  if (rightPair) {
    const block = ourRune ? Number(ourRune.split(":")[0]) : 0;
    const confirmed = Boolean(ourRune) && f.etchedId === ourRune && f.height - block + 1 >= CONFIRMATIONS;
    return confirmed ? (f.etchy?.bridge ? "bridge_enabled" : "rune_confirmed") : "live_solana";
  }
  if (f.launch.recorded) return "launching";
  if (f.reservation.confirmed) return f.originalMint && f.pumpPair && f.etchyPair ? "ready" : "validating_pair";
  if (f.reservation.recorded) return "awaiting_reservation";
  if (f.scannedTo === null || f.scannedTo < f.height) return "verifying_name";
  if (!f.originalMint || !f.pumpPair || !f.etchyPair) return "validating_pair";
  return "reserving";
}

export interface Checklist { key: string; label: string; ok: boolean | null; detail: string }
export function checklist(f: Facts, x: { wallet: string | null; balanceSol: number | null; devBuySol: number; telegram: boolean; ticker: string | null; workerFresh: boolean; dryRunPassed: boolean }): Checklist[] {
  const need = f.limits.reservationSol + x.devBuySol;
  return [
    { key: "original", label: "Original $XMAS address added", ok: Boolean(f.originalMint), detail: f.originalMint ?? "Add it after the Pump.fun launch." },
    { key: "pump", label: "Pump.fun accepts it as a pair", ok: f.originalMint ? f.pumpPair : null, detail: "Read from Pump.fun's on-chain accounts." },
    { key: "etchy", label: "Etchy accepts it as a pair", ok: f.etchyPair, detail: f.etchyPair === null ? "Not confirmed. Ask Etchy, then record their answer." : f.etchyPair ? "Confirmed by you after Etchy's answer." : "Etchy said no." },
    { key: "ticker", label: "Rune token ticker chosen", ok: Boolean(x.ticker), detail: x.ticker ?? "Choose one that can't be confused with the original." },
    { key: "limit", label: "Total spending limit approved", ok: f.limits.totalSol !== null && f.limits.totalSol >= need, detail: f.limits.totalSol === null ? "Set a total limit." : `${f.limits.totalSol} SOL. The plan needs up to ${need} SOL plus network fees.` },
    { key: "wallet", label: "Launch wallet funded", ok: x.wallet ? x.balanceSol !== null && x.balanceSol >= need : false, detail: !x.wallet ? "Add the wallet's public address." : x.balanceSol === null ? "Balance not read yet." : `${x.balanceSol.toFixed(3)} SOL of ${need} SOL needed.` },
    { key: "telegram", label: "Telegram alerts connected", ok: x.telegram, detail: x.telegram ? "Alerts reach your phone." : "Connect the bot." },
    { key: "worker", label: "Watcher running", ok: x.workerFresh, detail: x.workerFresh ? "Checked in during the last 3 minutes." : "No recent check-in." },
    { key: "dry", label: "Dry run passed", ok: x.dryRunPassed, detail: x.dryRunPassed ? "The last dry run passed." : "Run it from this page." },
  ];
}
export const ready = (c: Checklist[]) => c.every((x) => x.ok === true);

/** Fully simulated launches through the same decide() used live. Nothing here touches a network or a wallet. */
export function dryRun(target: number): { name: string; steps: { label: string; got: string; want: string; ok: boolean }[] }[] {
  const M = "ORIGINAL", R = `${target + 2}:7`;
  const f0: Facts = { target, height: target - 1, heightConflict: false, scannedTo: null, etchedId: null, originalMint: M, pumpPair: true, etchyPair: true, reservation: { recorded: false, txOk: null, spentSol: null, confirmed: false }, launch: { recorded: false, txOk: null, spentSol: null }, runeMint: null, runeQuote: null, runeMintLive: false, etchy: null, limits: { reservationSol: 2, totalSol: 3 }, stopped: false };
  const run = (name: string, steps: [string, Partial<Facts>, string][]) => {
    let f = structuredClone(f0);
    return { name, steps: steps.map(([label, patch, want]) => { f = { ...f, ...patch }; const r = decide(f), got = r.halt ? `halt:${r.halt}` : r.stage; return { label, got, want, ok: got === want }; }) };
  };
  const paid = { recorded: true, txOk: true, spentSol: 1.4, confirmed: false }, reserved = { ...paid, confirmed: true }, sent = { recorded: true, txOk: true, spentSol: 0.55 };
  return [
    run("Full launch", [
      ["One block before the unlock", {}, "awaiting_unlock"],
      ["The target block arrives", { height: target }, "verifying_name"],
      ["The block holds no XMAS etching", { scannedTo: target }, "reserving"],
      ["Reservation payment recorded", { reservation: paid }, "awaiting_reservation"],
      ["Reservation confirmed", { reservation: reserved }, "ready"],
      ["Launch transaction recorded", { launch: sent }, "launching"],
      ["Token live with the right pair", { runeMint: "RUNE", runeQuote: M, runeMintLive: true }, "live_solana"],
      ["Etching seen, 1 confirmation", { height: target + 2, etchedId: R, etchy: { runeId: R, nameMatches: true, bridge: false } }, "live_solana"],
      ["Six confirmations", { height: target + 7 }, "rune_confirmed"],
      ["Bridge switched on", { etchy: { runeId: R, nameMatches: true, bridge: true } }, "bridge_enabled"],
    ]),
    run("Someone else takes the name", [["Another wallet etches XMAS in the unlock block", { height: target, scannedTo: target, etchedId: `${target}:12` }, "halt:name_taken"]]),
    run("Etchy refuses the pair", [["Etchy says no to the original coin", { height: target, scannedTo: target, etchyPair: false }, "halt:pair_rejected"]]),
    run("Pair not confirmed yet", [["Etchy hasn't answered", { height: target, scannedTo: target, etchyPair: null }, "validating_pair"]]),
    run("Launched against the wrong pair", [["The token is paired with SOL instead", { height: target, scannedTo: target, reservation: reserved, launch: sent, runeMint: "RUNE", runeQuote: "SOL", runeMintLive: true }, "halt:wrong_pair"]]),
    run("Reservation costs too much", [["2.4 SOL paid against a 2 SOL limit", { height: target, scannedTo: target, reservation: { ...paid, spentSol: 2.4 } }, "halt:over_budget"]]),
    run("Emergency stop", [["Stop pressed after the reservation", { height: target, scannedTo: target, reservation: reserved, stopped: true }, "halt:emergency_stop"]]),
  ];
}
