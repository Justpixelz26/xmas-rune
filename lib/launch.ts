import { config } from "@/config/project";

export const STAGES = ["awaiting_unlock", "awaiting_reservation", "reserved", "launched", "live"] as const;
export type Stage = (typeof STAGES)[number];

export interface Status {
  /** Last verified Bitcoin height, or null if none was ever read. */
  height: number | null;
  /** Unix ms when that block was mined (header time), if known. */
  blockTime: number | null;
  /** Unix ms when the height was last verified. */
  verifiedAt: number | null;
  /** True when the newest check failed and an older height is being shown. */
  stale: boolean;
  /** True when the configured contract address exists on Solana. */
  mintVerified: boolean;
  /** Our Rune's ID, read from Etchy by our own contract address once Bitcoin has confirmed it. */
  runeId: string | null;
  /** True when Etchy reports the name as taken by anyone. Shown as a fact, never as proof it is ours. */
  nameTaken: boolean;
}

export const EMPTY: Status = { height: null, blockTime: null, verifiedAt: null, stale: false, mintVerified: false, runeId: null, nameTaken: false };

export const STAGE_COPY: Record<Stage, { title: string; short: string; body: string }> = {
  awaiting_unlock: { title: "Awaiting unlock", short: "Awaiting unlock", body: "Bitcoin reaches block 981,707 and the name XMAS can be etched for the first time." },
  awaiting_reservation: { title: "Awaiting reservation", short: "Awaiting reservation", body: "The name is open to anyone. It belongs to whoever etches it first, so nothing is claimed here until ours is verified." },
  reserved: { title: "Reserved", short: "Reserved", body: "Our reservation of the XMAS name is verified." },
  launched: { title: "Token launched, awaiting Rune confirmation", short: "Token launched", body: "$XMAS trades on Pump.fun while Bitcoin confirms the etching." },
  live: { title: "Rune confirmed and live", short: "Rune live", body: "The Rune ID is final on Bitcoin." },
};

export function deriveStage(s: Status): Stage {
  const { launch, rune, reservation, bitcoin } = config;
  const launched = Boolean(launch.contractAddress) && (s.mintVerified || launch.confirmed);
  const runeLive = Boolean(s.runeId) || (Boolean(rune.id) && rune.confirmed);
  if (launched && runeLive) return "live";
  if (launched) return "launched";
  if (s.height === null || s.height < bitcoin.targetBlock) return "awaiting_unlock";
  if (reservation.confirmed) return "reserved";
  return "awaiting_reservation";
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
