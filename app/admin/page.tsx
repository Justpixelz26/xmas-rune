"use client";
import { useCallback, useEffect, useState } from "react";
import { STAGE_COPY, fmt, type Stage } from "@/lib/launch";

/* eslint-disable @typescript-eslint/no-explicit-any */
type S = any;
const ago = (t: string | null) => { if (!t) return "never"; const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000)); return s < 90 ? `${s} seconds ago` : s < 5400 ? `${Math.round(s / 60)} minutes ago` : new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
const Mark = ({ ok }: { ok: boolean | null }) => <svg className={`mk ${ok === true ? "yes" : ok === false ? "no" : "wait"}`} viewBox="0 0 20 20" width="20" height="20" role="img" aria-label={ok === true ? "Passed" : ok === false ? "Not done" : "Waiting"}><path d={ok === true ? "M3 10.5 8 15.500 17 5" : ok === false ? "M5 5 15 15M15 5 5 15" : "M4 10h12"} fill="none" stroke="currentColor" strokeWidth="3" /></svg>;

export default function Admin() {
  const [s, setS] = useState<S>(null), [out, setOut] = useState<null | "in" | "out" | "down">(null), [note, setNote] = useState<{ bad: boolean; text: string } | null>(null), [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/state").catch(() => null);
    if (r?.ok) { setS(await r.json()); setOut("in"); } else setOut(r?.status === 401 ? "out" : "down");
  }, []);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 20_000); return () => clearInterval(t); }, [load]);
  const act = async (type: string, body: object = {}, done = "Saved.") => {
    setBusy(type); setNote(null);
    const r = await fetch("/api/admin/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, ...body }) }).catch(() => null);
    const j = await r?.json().catch(() => null); setBusy("");
    if (r?.ok) { setS(j); setNote({ bad: false, text: done }); return true; }
    if (r?.status === 401) setOut("out"); setNote({ bad: true, text: j?.error ?? "The dashboard can't be reached. Nothing was changed." }); return false;
  };

  if (out === null) return <main className="adm-gate"><p>Opening the dashboard</p></main>;
  if (out === "down" && !s) return <main className="adm-gate"><h1>XMAS dashboard</h1><p>The launch watcher can&apos;t be reached right now.</p><button className="btn" onClick={load}>Try again</button></main>;
  if (out === "out") return <Gate />;

  const c = s.config, f = s.state.facts, stage = s.state.stage as Stage, left = Math.max(0, c.target_block - (f.height ?? 0));
  const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
  return (
    <main>
      <header className="adm-top">
        <a href="/" className="mark"><img src="/art/stone-small.webp" alt="" width={68} height={96} /><span>XMAS</span></a>
        <button className="plain" onClick={async () => { await fetch("/api/admin/signout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); setS(null); setOut("out"); }}>Sign out</button>
      </header>
      {note && <p className={`adm-note ${note.bad ? "bad" : ""}`} role="status">{note.text}</p>}

      <section className={`adm-now ${s.state.halt ? "halt" : ""}`}>
        <h1>{s.state.halt ? "Launch stopped" : STAGE_COPY[stage].title}</h1>
        <p>{s.state.reason ?? next(stage, c, left)}</p>
        <dl><div><dt>Bitcoin block</dt><dd>{f.height ? fmt(f.height) : "Not read yet"}</dd></div><div><dt>Blocks to go</dt><dd>{f.height ? fmt(left) : "Unknown"}</dd></div><div><dt>Watcher checked</dt><dd className={s.fresh ? "" : "warn"}>{ago(s.state.checked_at)}</dd></div><div><dt>Launch wallet</dt><dd>{f.balance == null ? "Not set" : `${Number(f.balance).toFixed(3)} SOL`}</dd></div></dl>
        <div className="adm-row">
          {c.armed ? <button className="btn btn-quiet" disabled={!!busy} onClick={() => act("disarm", {}, "Disarmed.")}>Disarm launch</button> : <button className="btn" disabled={!!busy || !s.canArm} onClick={() => act("arm", {}, "Armed.")}>Arm launch</button>}
          {c.stopped ? <button className="btn btn-quiet" disabled={!!busy} onClick={() => act("resume", {}, "Emergency stop cleared. The launch is still disarmed.")}>Clear emergency stop</button> : <button className="btn btn-stop" disabled={!!busy} onClick={() => act("stop", {}, "Stopped. Nothing continues until you clear it.")}>Emergency stop</button>}
          <button className="plain" disabled={!!busy} onClick={() => act("check_now", {}, "Checked.")}>{busy === "check_now" ? "Checking" : "Check now"}</button>
        </div>
        <p className="small">{c.armed ? "Armed: you can record the launch, and alerts tell you when to act." : s.canArm ? "Everything passes. Arm it when you're ready." : "Arming unlocks when every item in the checklist passes."} This system can&apos;t spend anything. You sign every payment in your own wallet.</p>
      </section>

      <section><h2>Checklist</h2><ul className="adm-list">{s.checklist.map((x: S) => <li key={x.key}><Mark ok={x.ok} /><div><strong>{x.label}</strong><span>{x.detail}</span></div></li>)}</ul></section>

      <section><h2>Record what you did</h2>
        <form onSubmit={(e) => { const v = form(e); act("reservation", v, "Recorded. It's being checked on-chain."); }}>
          <label>Reservation payment<input name="sig" defaultValue={c.reservation_sig ?? ""} placeholder="Transaction signature or Solscan link" autoComplete="off" spellCheck={false} /></label>
          <button className="btn btn-quiet" disabled={!!busy}>Record payment</button>
          {c.reservation_sig && <TxNote t={f.reservationTx} limit={c.reservation_limit_sol} />}
        </form>
        <form onSubmit={(e) => { const v = form(e); act("reservation_confirmed", v, "Reservation marked as confirmed."); }}>
          <label>Reservation confirmed by Etchy<input name="note" defaultValue={c.reservation_note ?? ""} placeholder="Where you saw it, e.g. my Etchy launch page" /></label>
          <button className="btn btn-quiet" disabled={!!busy || !c.reservation_sig}>{c.reservation_confirmed ? "Update note" : "Mark as confirmed"}</button>
        </form>
        <form onSubmit={(e) => { const v = form(e); act("launch", v, "Recorded. The pair is being checked on-chain."); }}>
          <label>New Rune token address<input name="mint" defaultValue={c.rune_mint ?? ""} autoComplete="off" spellCheck={false} /></label>
          <label>Launch transaction<input name="sig" defaultValue={c.launch_sig ?? ""} placeholder="Transaction signature or Solscan link" autoComplete="off" spellCheck={false} /></label>
          <button className="btn btn-quiet" disabled={!!busy || !c.armed || !c.reservation_confirmed}>Record launch</button>
          {c.launch_sig && <TxNote t={f.launchTx} limit={c.total_limit_sol} />}
        </form>
        {(c.reservation_sig || c.launch_sig) && <p className="small">Entered the wrong thing? {c.launch_sig && <button className="plain" onClick={() => act("undo", { what: "launch" }, "Launch record cleared.")}>Clear the launch record</button>} {c.reservation_sig && <button className="plain" onClick={() => act("undo", { what: "reservation" }, "Reservation record cleared.")}>Clear the reservation record</button>}</p>}
      </section>

      <section><h2>Original $XMAS as the pair</h2>
        {f.pair ? <ul className="adm-list">{Object.entries(f.pair.checks as Record<string, S>).map(([k, x]) => <li key={k}><Mark ok={x.ok} /><div><span>{x.text}</span></div></li>)}</ul> : <p>Add the original $XMAS address in settings. The Pump.fun checks then run every minute.</p>}
        <form onSubmit={(e) => { const v = form(e); const w = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement; act("etchy_pair", { note: v.note, value: w.value === "yes" ? true : w.value === "no" ? false : null }); }}>
          <label>Etchy&apos;s answer on using it as the pair<input name="note" defaultValue={c.etchy_pair_note ?? ""} placeholder="Who answered, and where" /></label>
          <div className="adm-row"><button className="btn btn-quiet" name="v" value="yes" disabled={!!busy || !c.original_mint}>Etchy said yes</button><button className="btn btn-quiet" name="v" value="no" disabled={!!busy || !c.original_mint}>Etchy said no</button>{c.etchy_pair !== null && <button className="plain" value="clear">Clear answer</button>}</div>
        </form>
      </section>

      <section><h2>Settings</h2>
        <form key={c.updated_at} onSubmit={(e) => { act("save", { values: form(e) }); }}>
          <label>Original $XMAS address<input name="original_mint" defaultValue={c.original_mint ?? ""} autoComplete="off" spellCheck={false} /></label>
          <label>Launch wallet, public address only<input name="wallet" defaultValue={c.wallet ?? ""} autoComplete="off" spellCheck={false} /><small>Never enter a private key or seed phrase here or anywhere else.</small></label>
          <label>Rune token ticker<input name="rune_ticker" defaultValue={c.rune_ticker ?? ""} maxLength={14} /></label>
          <div className="adm-three"><label>Dev buy, SOL<input name="dev_buy_sol" inputMode="decimal" defaultValue={Number(c.dev_buy_sol)} /></label><label>Reservation limit, SOL<input name="reservation_limit_sol" inputMode="decimal" defaultValue={Number(c.reservation_limit_sol)} /></label><label>Total limit, SOL<input name="total_limit_sol" inputMode="decimal" defaultValue={c.total_limit_sol === null ? "" : Number(c.total_limit_sol)} /></label></div>
          <dl className="adm-fixed"><div><dt>Rune name</dt><dd>{c.rune_name}</dd></div><div><dt>Target block</dt><dd>{fmt(c.target_block)}</dd></div></dl>
          <button className="btn" disabled={!!busy}>Save settings</button><p className="small">Saving disarms the launch.</p>
        </form>
      </section>

      <section><h2>Dry run</h2><p>Runs the launch logic through seven made-up scenarios. It touches no network and no wallet.</p>
        <button className="btn btn-quiet" disabled={!!busy} onClick={() => act("dry_run", {}, "Dry run finished.")}>Run it</button>
        {s.dryRun && <div className="adm-dry"><p><strong>{s.dryRun.passed ? "Passed" : "Failed"}</strong>, {ago(s.dryRun.at)}</p>{s.dryRun.result.map((r: S) => <details key={r.name}><summary><Mark ok={r.steps.every((x: S) => x.ok)} />{r.name}</summary><ol>{r.steps.map((x: S, i: number) => <li key={i}>{x.label}<span>{x.got.startsWith("halt:") ? `Stops: ${x.got.slice(5).replace(/_/g, " ")}` : STAGE_COPY[x.got as Stage]?.title}</span></li>)}</ol></details>)}</div>}
      </section>

      <section><h2>Alerts</h2><p>{s.chat ? `Going to your phone from @${s.bot}.` : s.bot ? "The bot is set up but your phone isn't connected yet." : "The Telegram bot isn't connected yet."}</p>
        <button className="btn btn-quiet" disabled={!!busy || !s.chat} onClick={() => act("test_alert", {}, "Test alert sent.")}>Send a test alert</button>
        {s.alerts.length > 0 && <ul className="adm-log">{s.alerts.map((a: S) => <li key={a.key}><span>{a.key.replace(/[:_-]/g, " ")}</span><time>{a.sent_at ? `sent ${ago(a.sent_at)}` : a.last_error ?? "waiting to send"}</time></li>)}</ul>}
      </section>

      <section><h2>Activity</h2>{s.events.length ? <ul className="adm-log">{s.events.map((e: S) => <li key={e.id}><span>{e.link ? <a href={e.link} target="_blank" rel="noopener noreferrer">{e.title}</a> : e.title}{e.detail && <small>{e.detail}</small>}</span><time>{ago(e.at)}</time></li>)}</ul> : <p>Nothing yet.</p>}</section>
      <section><h2>Errors</h2>{s.logs.length ? <ul className="adm-log">{s.logs.map((e: S) => <li key={e.id}><span>{e.source}<small>{e.message}</small></span><time>{ago(e.at)}</time></li>)}</ul> : <p>No errors in the last 14 days.</p>}</section>
    </main>
  );
}
function next(stage: Stage, c: S, left: number) {
  return { awaiting_unlock: `${fmt(left)} blocks to go. Use the time to finish the checklist.`, verifying_name: "Reading the new blocks for an XMAS etching.", validating_pair: "The name is free, but the original $XMAS isn't confirmed as the pair yet.", reserving: "Reserve XMAS at etchy.fun, then record the payment below.", awaiting_reservation: "Wait for Etchy to confirm the reservation, then mark it below.", ready: `Launch at etchy.fun, paired with ${c.original_mint}. Then record it below.`, launching: "Checking the new token and its pair on-chain.", live_solana: "Live, with the right pair. Waiting for the Rune on Bitcoin.", rune_confirmed: "The Rune is confirmed. Waiting for the bridge.", bridge_enabled: "Everything is live." }[stage];
}
function TxNote({ t, limit }: { t: S; limit: number | null }) { return <p className="small">{!t || t.ok === null || t.ok === undefined ? "Not found on-chain yet. It's checked every minute." : t.ok ? `Verified. Your wallet spent ${Number(t.spent).toFixed(4)} SOL${limit !== null ? ` of the ${Number(limit)} SOL limit` : ""}.` : "This transaction failed, or your launch wallet didn't sign it."}</p>; }
function Gate() {
  const [sent, setSent] = useState(false);
  return <main className="adm-gate"><img src="/art/stone-small.webp" alt="" width={57} height={81} /><h1>XMAS dashboard</h1><p>{sent ? "If your phone is connected, a sign-in link is on its way in Telegram. It works once, for 10 minutes." : "Sign in with a link sent to your Telegram."}</p><button className="btn" disabled={sent} onClick={async () => { await fetch("/api/admin/login/request", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {}); setSent(true); }}>{sent ? "Link sent" : "Send sign-in link"}</button></main>;
}
