"use client";
import { useState } from "react";
import { config } from "@/config/project";

export function Contract({ mint, label }: { mint: string; label: string }) {
  const [state, set] = useState<"idle" | "done" | "fail">("idle");
  const copy = async () => {
    try { await navigator.clipboard.writeText(mint); set("done"); } catch { set("fail"); }
    setTimeout(() => set("idle"), 2200);
  };
  return (
    <div className="contract">
      <span className="contract-label">{label}</span>
      <code>{mint}</code>
      <button type="button" className="btn btn-quiet" onClick={copy}>{state === "done" ? "Copied" : state === "fail" ? "Select it to copy" : "Copy address"}</button>
    </div>
  );
}
export const FollowX = () => (config.social.xUrl ? <a className="btn btn-quiet" href={config.social.xUrl} target="_blank" rel="noopener noreferrer">Follow on X</a> : null);
export const Out = ({ href, children, quiet }: { href: string; children: React.ReactNode; quiet?: boolean }) => <a className={quiet ? "btn btn-quiet" : "btn"} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
