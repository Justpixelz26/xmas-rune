import { config } from "@/config/project";
import { STAGES, type Stage } from "@/supabase/functions/xmas-launch/machine";
export { STAGES, type Stage };

/** Bitcoin height, read on its own so the countdown never depends on the launch watcher. */
export interface Status { height: number | null; blockTime: number | null; verifiedAt: number | null; stale: boolean }
export const EMPTY: Status = { height: null, blockTime: null, verifiedAt: null, stale: false };

/** What the launch watcher has verified. Mirrors publicState() in the xmas-launch function. */
export interface Launch {
  stage: Stage; halted: string | null; reached: Partial<Record<Stage, string>>; checkedAt: string | null;
  etchedId: string | null; scannedTo: number | null;
  original: { mint: string; url: string; quote: string | null } | null;
  pair: { pump: boolean | null; etchy: boolean | null };
  rune: { mint: string; ticker: string | null; url: string; etchyUrl: string | null; id: string | null; bridge: boolean; holderRewards: boolean | null; feeBps: number | null } | null;
  links: Partial<Record<Stage, string | null>>;
}
export const NO_LAUNCH: Launch = { stage: "awaiting_unlock", halted: null, reached: {}, checkedAt: null, etchedId: null, scannedTo: null, original: null, pair: { pump: null, etchy: null }, rune: null, links: {} };

export const STAGE_COPY: Record<Stage, { title: string; short: string; body: string }> = {
  awaiting_unlock: { title: "Awaiting Bitcoin unlock", short: "Awaiting unlock", body: "Bitcoin reaches block 981,707 and the name XMAS can be etched for the first time." },
  verifying_name: { title: "Verifying Rune availability", short: "Checking the name", body: "Every block from the unlock on is read for an XMAS etching. The name belongs to whoever etches it first." },
  validating_pair: { title: "Validating the original $XMAS pairing", short: "Checking the pair", body: "Pump.fun and Etchy both have to accept the original $XMAS as the trading pair. No other pair will be used." },
  reserving: { title: "Reserving XMAS", short: "Reserving", body: "The team reserves the name through Etchy." },
  awaiting_reservation: { title: "Awaiting reservation confirmation", short: "Reservation pending", body: "The payment is on-chain. The name isn't ours until the reservation is confirmed." },
  ready: { title: "Ready to launch", short: "Ready to launch", body: "The reservation and the pair are both confirmed." },
  launching: { title: "Launching through Etchy", short: "Launching", body: "The launch is sent. The new token's address and pair are being checked on-chain." },
  live_solana: { title: "Live on Solana", short: "Live on Solana", body: "The Rune token trades against the original $XMAS. It isn't backed by Bitcoin yet." },
  rune_confirmed: { title: "Bitcoin Rune confirmed", short: "Rune confirmed", body: "The etching has six confirmations, and its Rune ID matches the token." },
  bridge_enabled: { title: "Bridge enabled", short: "Bridge open", body: "Etchy reports the bridge between Solana and Bitcoin as open." },
};

/** The page may see the target block a few seconds before the watcher does. */
export function currentStage(s: Status, l: Launch): Stage {
  return l.stage === "awaiting_unlock" && s.height !== null && s.height >= config.bitcoin.targetBlock ? "verifying_name" : l.stage;
}
/** Estimated unlock time: blocks left x average interval, counted from the newest block. */
export function estimateUnlock(s: Status): number | null {
  if (s.height === null) return null;
  const left = Math.max(0, config.bitcoin.targetBlock - s.height);
  const anchor = Math.min(s.blockTime ?? s.verifiedAt ?? Date.now(), s.verifiedAt ?? Date.now());
  return anchor + left * config.bitcoin.averageBlockSeconds * 1000;
}
export function progress(height: number | null): number {
  if (height === null) return 0;
  const { fourLetterStartBlock: a, targetBlock: b } = config.bitcoin;
  return Math.min(1, Math.max(0, (height - a) / (b - a)));
}
export const fmt = (n: number) => n.toLocaleString("en-US");
