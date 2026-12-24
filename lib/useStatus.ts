"use client";
import { useEffect, useRef, useState } from "react";
import { config } from "@/config/project";
import { EMPTY, NO_LAUNCH, STAGES, type Launch, type Stage, type Status } from "./launch";

const KEY = "xmas:last-verified";
const POLL = 20_000;
export type Preview = Stage | "unlock" | "zero" | "stale" | null;

function restore(): Status | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Status | null;
    return s && Number.isInteger(s.height) ? { ...s, stale: true } : null;
  } catch { return null; }
}

/** Live chain status. Keeps the last verified height when a check fails. */
export function useStatus(initial: Status) {
  const [status, setStatus] = useState<Status>(initial);
  const [preview, setPreview] = useState<Preview>(null);
  const ref = useRef(status);
  ref.current = status;

  useEffect(() => {
    const p = new URLSearchParams(location.search).get("preview") as Preview;
    const T = config.bitcoin.targetBlock, now = Date.now();
    if (p) {
      setPreview(p);
      const base = { ...EMPTY, verifiedAt: now, blockTime: now - 60_000 };
      if (p === "unlock") {
        setStatus({ ...base, height: T - 1, blockTime: now - 594_000 });
        const t = setTimeout(() => setStatus({ ...base, height: T, blockTime: Date.now() }), 6000);
        return () => clearTimeout(t);
      }
      if (p === "zero") setStatus({ ...base, height: T - 1, blockTime: now - 700_000 });
      else if (p === "stale") setStatus({ ...base, height: T - 200, verifiedAt: now - 240_000, stale: true });
      else setStatus({ ...base, height: p === "awaiting_unlock" ? T - 200 : T + 9 });
      return;
    }
    let dead = false, timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      clearTimeout(timer);
      try {
        const r = await fetch("/api/status", { signal: AbortSignal.timeout(22_000) });
        if (!r.ok) throw new Error(String(r.status));
        const next = (await r.json()) as Status;
        if (dead) return;
        if (next.height === null || next.height < (ref.current.height ?? 0)) {
          // Another server instance can briefly know less than we do.
          next.height = ref.current.height; next.blockTime = ref.current.blockTime;
        }
        setStatus(next);
        if (!next.stale) try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
      } catch {
        if (!dead) setStatus((s) => (s.height !== null ? { ...s, stale: true } : (restore() ?? { ...s, stale: true })));
      }
      if (!dead) timer = setTimeout(check, POLL);
    };
    const wake = () => { if (!document.hidden) check(); };
    check();
    document.addEventListener("visibilitychange", wake);
    addEventListener("online", wake);
    return () => { dead = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); removeEventListener("online", wake); };
  }, []);
  return { status, preview };
}

/** Verified launch state. A failed check keeps the last answer rather than moving the launch anywhere. */
export function useLaunch(preview: Preview): Launch {
  const [launch, setLaunch] = useState<Launch>(NO_LAUNCH);
  useEffect(() => {
    const p = new URLSearchParams(location.search).get("preview");
    if (p) { if ((STAGES as readonly string[]).includes(p)) setLaunch({ ...NO_LAUNCH, stage: p as Stage }); return; }
    let dead = false, waiting = true, timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      clearTimeout(timer);
      try { const r = await fetch("/api/launch", { signal: AbortSignal.timeout(15_000) }); if (r.ok && !dead) { const l = (await r.json()) as Launch; waiting = !l.original; setLaunch(l); } } catch {}
      // Ask more often until the contract address is up, so open pages show it within seconds.
      if (!dead) timer = setTimeout(check, waiting && !document.hidden ? 6000 : POLL);
    };
    const wake = () => { if (!document.hidden) check(); };
    check(); document.addEventListener("visibilitychange", wake);
    return () => { dead = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [preview]);
  return launch;
}
