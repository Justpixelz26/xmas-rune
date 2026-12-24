"use client";
import { useState } from "react";
import { config } from "@/config/project";

export function Contract() {
  const [state, set] = useState<"idle" | "done" | "fail">("idle");
  const ca = config.launch.contractAddress;
  const copy = async () => {
    try { await navigator.clipboard.writeText(ca); set("done"); } catch { set("fail"); }
    setTimeout(() => set("idle"), 2200);
  };
  return (
    <div className="contract">
      <span className="contract-label">Solana contract address</span>
      <code>{ca}</code>
      <button type="button" className="btn btn-quiet" onClick={copy}>{state === "done" ? "Copied" : state === "fail" ? "Select it to copy" : "Copy address"}</button>
    </div>
  );
}
export function Links({ primary = true }: { primary?: boolean }) {
  const { launch, social } = config;
  return (
    <div className="links">
      {launch.pumpFunUrl && <a className={primary ? "btn" : "btn btn-quiet"} href={launch.pumpFunUrl} target="_blank" rel="noopener noreferrer">Trade on Pump.fun</a>}
      {launch.etchyUrl && <a className="btn btn-quiet" href={launch.etchyUrl} target="_blank" rel="noopener noreferrer">View on Etchy</a>}
      {social.xUrl && <a className="btn btn-quiet" href={social.xUrl} target="_blank" rel="noopener noreferrer">Follow on X</a>}
    </div>
  );
}
