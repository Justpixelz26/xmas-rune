"use client";
import { useState } from "react";
/** The sign-in token arrives after the #, so it never reaches a server log or a link preview. */
export default function Enter() {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setError("");
    const r = await fetch("/api/admin/login/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: location.hash.slice(1) }) }).catch(() => null);
    if (r?.ok) location.replace("/admin"); else { setBusy(false); setError((await r?.json().catch(() => null))?.error ?? "The dashboard can't be reached. Try again."); }
  };
  return <main className="adm-gate"><img src="/art/stone-small.webp" alt="" width={57} height={81} /><h1>XMAS dashboard</h1><button className="btn" onClick={go} disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>{error && <p className="adm-error" role="alert">{error} <a href="/admin">Get a new link</a></p>}</main>;
}
