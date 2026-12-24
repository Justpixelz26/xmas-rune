"use client";
import { useEffect, useState } from "react";
import { config } from "@/config/project";
import { estimateUnlock, type Status } from "@/lib/launch";

export interface Left { d: number; h: number; m: number; s: number; zero: boolean }
export function useCountdown(status: Status): Left | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(Date.now()); t = setTimeout(tick, 1000 - (Date.now() % 1000) + 8); };
    tick();
    return () => clearTimeout(t);
  }, []);
  const end = estimateUnlock(status);
  if (now === null || end === null) return null;
  const s = Math.max(0, Math.floor((end - now) / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60, zero: s === 0 };
}

function Digit({ n }: { n: string | null }) {
  return (
    <span className="digit">
      {n !== null && <img key={n} src={`/art/d/${n}.webp`} alt="" width={280} height={370} draggable={false} />}
    </span>
  );
}
const UNITS = [["d", "days", "day"], ["h", "hours", "hour"], ["m", "minutes", "minute"], ["s", "seconds", "second"]] as const;

export function Countdown({ left }: { left: Left | null }) {
  return (
    <div className="countdown" role="timer" aria-live="off" aria-label={left ? `About ${left.d} days, ${left.h} hours and ${left.m} minutes left` : "Reading the Bitcoin block height"}>
      {UNITS.map(([k, many, one]) => {
        const v = left ? String(left[k]).padStart(2, "0") : null;
        return (
          <div className="unit" key={k} aria-hidden="true">
            <div className="digits">{(v ?? "  ").split("").map((c, i) => <Digit key={i} n={v ? c : null} />)}</div>
            <span className="unit-label">{left && left[k] === 1 ? one : many}</span>
          </div>
        );
      })}
    </div>
  );
}
export function compact(l: Left) { return l.d > 0 ? `${l.d}d ${l.h}h ${l.m}m` : l.h > 0 ? `${l.h}h ${l.m}m ${l.s}s` : `${l.m}m ${l.s}s`; }
export const minutesPerBlock = config.bitcoin.averageBlockSeconds / 60;
