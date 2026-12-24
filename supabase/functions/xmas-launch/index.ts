/**
 * XMAS launch watcher and private API. Runs on Supabase, called every minute by pg_cron.
 * It reads public data and stores what it verified. It holds no wallet key and can't move funds.
 */
import postgres from "npm:postgres@3.4.7";
import { findEtchings, runeNumber } from "./bitcoin.ts";
import { decodeCurve, fails, isAddress, pairChecks, passes, programAddress, PUMP, sha256, unbase58, WSOL, type Curve } from "./pump.ts";
import { checklist, decide, dryRun, ready, STAGES, type Facts } from "./machine.ts";

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };
const SITE = "https://xmasrune.com", SELF = `${Deno.env.get("SUPABASE_URL")}/functions/v1/xmas-launch`;
const ETCHY = "https://api.etchy.fun/api/v1/runes/", SOLANA = Deno.env.get("XMAS_SOLANA_RPC_URL") ?? "https://api.mainnet-beta.solana.com";
const BITCOIN = ["https://mempool.space/api", "https://blockstream.info/api"];
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2, idle_timeout: 10 });
const enc = new TextEncoder();
type Row = Record<string, any>;

const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const random = () => { const b = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_"); };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const same = (a: string, b: string) => { const x = enc.encode(a), y = enc.encode(b); let d = x.length ^ y.length; for (let i = 0; i < Math.min(x.length, y.length); i++) d |= x[i] ^ y[i]; return d === 0; };
const log = (source: string, e: unknown) => sql`insert into xmas.logs (source, message) values (${source}, ${String((e as Error)?.message ?? e).slice(0, 500)})`.then(() => {}, () => {});
const event = (kind: string, title: string, detail: string | null = null, link: string | null = null) => sql`insert into xmas.events (kind, title, detail, link) values (${kind}, ${title}, ${detail}, ${link})`;
/** One alert per key, ever. This is what stops duplicates across restarts and retries. */
const alert = (key: string, body: string) => sql`insert into xmas.alerts (key, body) values (${key}, ${body}) on conflict do nothing`;

async function get(url: string, ms = 9000) { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) { const e = new Error(`${new URL(url).host} answered ${r.status}`) as Error & { status: number }; e.status = r.status; throw e; } return r; }
async function rpc(method: string, params: unknown[]) {
  const r = await fetch(SOLANA, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Solana RPC answered ${r.status}`);
  const j = await r.json(); if (j.error) throw new Error(`Solana RPC: ${j.error.message}`); return j.result;
}
const account = async (a: string) => { const v = (await rpc("getAccountInfo", [a, { encoding: "base64", commitment: "confirmed" }]))?.value; return v ? { owner: v.owner as string, data: Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0)) } : null; };
async function curveOf(mint: string): Promise<Curve | null> { const a = await account(await programAddress(["bonding-curve", unbase58(mint)], PUMP)); return a && a.owner === PUMP ? decodeCurve(a.data) : null; }
async function pairStatus(mint: string) {
  const [m, curve, global] = await Promise.all([account(mint), curveOf(mint), programAddress(["global"], PUMP).then(account)]);
  let hasPool: boolean | null = null;
  if (curve?.complete) {
    const auth = await programAddress(["pool-authority", unbase58(mint)], PUMP), amm = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
    hasPool = Boolean(await account(await programAddress(["pool", new Uint8Array(2), unbase58(auth), unbase58(mint), unbase58(curve.quoteMint)], amm)));
  }
  const checks = pairChecks({ mint, mintOwner: m?.owner ?? null, curve, hasPool, maxDepth: global && global.data.length > 1087 ? global.data[1087] : null });
  return { checks, ok: passes(checks) ? true : fails(checks) ? false : null, curve };
}
async function readTx(sig: string, wallet: string | null, mustInclude: string[] = []) {
  const t = await rpc("getTransaction", [sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]);
  if (!t) return { ok: null, spent: null, programs: [] as string[] };
  const keys = t.transaction.message.accountKeys as { pubkey: string; signer: boolean }[], i = keys.findIndex((k) => k.pubkey === wallet && k.signer);
  const programs = [...new Set((t.transaction.message.instructions as { programId: string }[]).map((x) => x.programId))];
  const ok = t.meta?.err === null && i >= 0 && mustInclude.every((m) => keys.some((k) => k.pubkey === m));
  return { ok, spent: i >= 0 ? (t.meta.preBalances[i] - t.meta.postBalances[i]) / 1e9 : null, programs };
}

/** Reads each block since the unlock once, looking for a valid etching of the name. */
async function scan(cfg: Row, height: number) {
  const first = (await sql`select coalesce(max(height) + 1, ${cfg.target_block}) as h from xmas.blocks where height >= ${cfg.target_block}`)[0].h;
  const hit = (await sql`select height, etched_index, hash from xmas.blocks where etched_index is not null order by height, etched_index limit 1`)[0];
  if (hit) {
    // A reorg can undo a block. Read it again if its hash changed.
    if (height - hit.height < 8) { const now = await (await get(`${BITCOIN[0]}/block-height/${hit.height}`)).text(); if (now.trim() !== hit.hash) { await sql`delete from xmas.blocks where height >= ${hit.height}`; await event("bitcoin", "Bitcoin replaced a block, checking again", `Block ${hit.height}`); return { to: null, id: null }; } }
    return { to: height, id: `${hit.height}:${hit.etched_index}` };
  }
  const want = runeNumber(cfg.rune_name); let to = first - 1;
  for (let h = first; h <= height && h < first + 2; h++) {
    let done = false, err: unknown;
    for (const b of BITCOIN) try {
      const id = (await (await get(`${b}/block-height/${h}`)).text()).trim();
      const raw = new Uint8Array(await (await get(`${b}/block/${id}/raw`, 25000)).arrayBuffer());
      const digest = base16((await sha256(await sha256(raw.slice(0, 80)))).reverse()); if (digest !== id) throw new Error("Raw block doesn't match its hash");
      let index: number | null = null, note: string | null = null;
      for (const f of findEtchings(raw, want)) {
        let valid = false;
        for (const c of f.commits) { const s = (await (await get(`${b}/tx/${c.txid}`)).json()) as Row; if (s.vout?.[c.vout]?.scriptpubkey_type === "v1_p2tr" && s.status?.confirmed && h - s.status.block_height + 1 >= 6) valid = true; }
        if (valid && index === null) index = f.txIndex; else note = "An etching attempt without a valid commitment was ignored.";
      }
      await sql`insert into xmas.blocks (height, hash, etched_index, note) values (${h}, ${id}, ${index}, ${note}) on conflict do nothing`;
      to = h; done = true; if (index !== null) return { to: height, id: `${h}:${index}` }; break;
    } catch (e) { err = e; }
    if (!done) { await log("block scan", err); break; }
  }
  return { to: to >= cfg.target_block ? to : null, id: null };
}
const base16 = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

async function tick() {
  const lease = await sql`update xmas.state set lease_until = now() + interval '55 seconds' where id = 1 and (lease_until is null or lease_until < now()) returning *`;
  if (!lease.length) return { skipped: "another check is running" };
  try {
    const old = lease[0] as Row, prev = old.facts as Row, cfg = (await sql`select * from xmas.config`)[0] as Row;
    const heights = await Promise.all(BITCOIN.map((b) => get(`${b}/blocks/tip/height`).then((r) => r.text()).then((t) => { const n = Number(t); if (!Number.isInteger(n) || n < 900000) throw new Error("Unexpected height"); return n; }).catch(async (e) => { await log("bitcoin", e); return null; })));
    const known = heights.filter((h): h is number => h !== null);
    // Take the lower height when two sources answer, so the unlock is never called early.
    const height = known.length ? Math.max(Math.min(...known), prev.height ?? 0) : (prev.height ?? null);
    const conflict = known.length === 2 && Math.abs(known[0] - known[1]) > 3;
    const seen = height !== null && height >= cfg.target_block && !conflict ? await scan(cfg, height) : { to: prev.scannedTo ?? null, id: prev.etchedId ?? null };

    const keep = async <T,>(name: string, last: T, f: () => Promise<T>) => { try { return await f(); } catch (e) { await log(name, e); return last; } };
    const pair = cfg.original_mint ? await keep("pair check", prev.pair?.mint === cfg.original_mint ? prev.pair : null, async () => ({ mint: cfg.original_mint, ...(await pairStatus(cfg.original_mint)) })) : null;
    const curve = cfg.rune_mint ? await keep("rune token", prev.curve ?? null, () => curveOf(cfg.rune_mint)) : null;
    const etchy = cfg.rune_mint ? await keep("etchy", prev.etchy ?? null, async () => {
      const j = await get(ETCHY + cfg.rune_mint).then((r) => r.json()).catch((e) => { if (e.status === 404) return null; throw e; }) as Row | null; if (!j) return null;
      const x = j.rune ?? j.runes?.[0] ?? j, url = String(x.url ?? "");
      return { runeId: x.runeId ?? null, nameMatches: x.runeName === cfg.rune_name && x.solana?.mint === cfg.rune_mint, bridge: x.bridge?.enabled === true, pairedWith: x.solana?.pairedWith ?? null, venue: x.solana?.venue ?? null, url: url.startsWith("https://etchy.fun/") ? url : null };
    }) : null;
    const tx = async (sig: string | null, last: Row | undefined, extra: string[] = []) => !sig ? null : last?.sig === sig && last?.ok !== null && last?.ok !== undefined ? last : keep("transaction", last ?? { sig, ok: null, spent: null }, async () => ({ sig, ...(await readTx(sig, cfg.wallet, extra)) }));
    const reservation = await tx(cfg.reservation_sig, prev.reservationTx), launch = await tx(cfg.launch_sig, prev.launchTx, cfg.rune_mint ? [cfg.rune_mint] : []);
    const balance = cfg.wallet ? await keep("wallet", prev.balance ?? null, async () => (await rpc("getBalance", [cfg.wallet])).value / 1e9) : null;

    const facts = { height, conflict, sources: heights, scannedTo: seen.to, etchedId: seen.id, pair, curve, etchy, reservationTx: reservation, launchTx: launch, balance };
    const f = toFacts(cfg, facts), r = decide(f), reached = { ...old.reached } as Row, at = STAGES.indexOf(r.stage);
    if (!r.halt) for (let i = 0; i <= at; i++) reached[STAGES[i]] ??= new Date().toISOString();
    await sql`update xmas.state set facts = ${sql.json(facts as never)}, stage = ${r.stage}, halt = ${r.halt}, reason = ${r.reason}, reached = ${sql.json(reached as never)}, checked_at = ${known.length ? new Date() : old.checked_at} where id = 1`;
    if (r.halt && cfg.armed) await sql`update xmas.config set armed = false`;

    if (r.stage !== old.stage) await event("stage", `Moved to: ${r.stage.replace(/_/g, " ")}`);
    if (r.halt !== old.halt && r.halt) { await event("halt", "Launch halted", r.reason); await alert(`halt:${r.halt}:${r.reason}`, `🛑 XMAS launch halted\n${r.reason}\n\nNothing continues until you decide.\n${SITE}/admin`); }
    if (height !== null && r.stage === "awaiting_unlock" && known.length) {
      const left = cfg.target_block - height, step = [1, 3, 6, 12, 36, 72, 144].find((n) => left <= n);
      if (step) await alert(`left:${step}`, `⏳ ${left} Bitcoin block${left === 1 ? "" : "s"} until XMAS unlocks, about ${left * 10 >= 120 ? `${Math.round(left / 6)} hours` : `${left * 10} minutes`}.\n${cfg.armed ? "The launch is armed." : "The launch is NOT armed. Finish the checklist:"}\n${SITE}/admin`);
    }
    if (!r.halt) {
      if (at >= 1) await alert("unlocked", `🎄 Block ${cfg.target_block} is in. The name XMAS is now open to anyone.\nChecking the block for etchings now.`);
      if (r.stage === "validating_pair") await alert("pair-wait", `⚠️ XMAS is unlocked, but the pair isn't confirmed yet, so the launch is waiting.\n${SITE}/admin`);
      if (r.stage === "reserving") await alert("reserve", `🟠 GO: the name XMAS hasn't been etched as of block ${seen.to}.\nReserve it at https://etchy.fun/create (check the address), then paste the transaction here:\n${SITE}/admin`);
      if (r.stage === "ready") await alert("ready", `🟢 Reservation confirmed. Ready to launch.\nPair must be: ${cfg.original_mint}\nDev buy: ${cfg.dev_buy_sol} SOL\nLaunch at https://etchy.fun, then record it:\n${SITE}/admin`);
      if (at >= 7) await alert("live", `✅ The Rune token is live on Solana and its pair is verified as the original $XMAS.\n${cfg.rune_mint}`);
      if (at >= 8) await alert("rune", `₿ The XMAS Rune is confirmed on Bitcoin: ${f.etchy?.runeId}`);
      if (at >= 9) await alert("bridge", "🌉 Etchy reports the bridge is on.");
    }
    await sql`delete from xmas.logs where at < now() - interval '14 days'`;
    await telegram();
    return { stage: r.stage, halt: r.halt, height };
  } catch (e) { await log("watcher", e); throw e; }
  finally { await sql`update xmas.state set lease_until = null where id = 1`; }
}
function toFacts(c: Row, x: Row): Facts {
  return {
    target: c.target_block, height: x.height ?? null, heightConflict: Boolean(x.conflict), scannedTo: x.scannedTo ?? null, etchedId: x.etchedId ?? null,
    originalMint: c.original_mint, pumpPair: x.pair?.mint === c.original_mint ? x.pair?.ok ?? null : null, etchyPair: c.etchy_pair,
    reservation: { recorded: Boolean(c.reservation_sig), txOk: x.reservationTx?.ok ?? null, spentSol: x.reservationTx?.spent ?? null, confirmed: c.reservation_confirmed && x.reservationTx?.ok === true },
    launch: { recorded: Boolean(c.launch_sig), txOk: x.launchTx?.ok ?? null, spentSol: x.launchTx?.spent ?? null },
    runeMint: c.rune_mint, runeQuote: x.curve?.quoteMint ?? null, runeMintLive: Boolean(c.rune_mint && x.curve), etchy: x.etchy ?? null,
    limits: { reservationSol: Number(c.reservation_limit_sol), totalSol: c.total_limit_sol === null ? null : Number(c.total_limit_sol) }, stopped: c.stopped,
  };
}

/* Telegram */
const bot = Deno.env.get("XMAS_TELEGRAM_BOT_TOKEN");
const secret = async (k: string) => (await sql`select value from xmas.secrets where key = ${k}`)[0]?.value as string | undefined;
const setSecret = (k: string, v: string) => sql`insert into xmas.secrets values (${k}, ${v}) on conflict (key) do update set value = excluded.value`;
async function tg(method: string, body: Row) {
  const r = await fetch(`https://api.telegram.org/bot${bot}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000) });
  const j = await r.json(); if (!j.ok) throw new Error(`Telegram: ${j.description}`); return j.result;
}
async function telegram() {
  if (!bot) return;
  try {
    const mark = await hash(bot);
    if ((await secret("bot_mark")) !== mark) {
      const me = await tg("getMe", {}); await tg("setWebhook", { url: `${SELF}/telegram`, secret_token: await secret("webhook"), allowed_updates: ["message"] });
      await setSecret("bot_name", me.username); await setSecret("bot_mark", mark); await event("telegram", `Bot @${me.username} connected`);
    }
    const chat = await secret("chat"); if (!chat) return;
    for (const a of await sql`select key, body from xmas.alerts where sent_at is null and attempts < 20 order by created_at limit 8`) {
      try { await tg("sendMessage", { chat_id: chat, text: a.body, link_preview_options: { is_disabled: true } }); await sql`update xmas.alerts set sent_at = now(), attempts = attempts + 1 where key = ${a.key}`; }
      catch (e) { await sql`update xmas.alerts set attempts = attempts + 1, last_error = ${String((e as Error).message).slice(0, 200)} where key = ${a.key}`; }
    }
  } catch (e) { await log("telegram", e); }
}
const use = async (kind: string, token: string) => (await sql`update xmas.tokens set used_at = now() where hash = ${await hash(token)} and kind = ${kind} and used_at is null and expires_at > now() returning hash`).length === 1;
const issue = async (kind: string, minutes: number) => { const t = random(); await sql`insert into xmas.tokens (hash, kind, expires_at) values (${await hash(t)}, ${kind}, now() + make_interval(mins => ${minutes}))`; return t; };

async function webhook(req: Request) {
  if (!same(req.headers.get("x-telegram-bot-api-secret-token") ?? "", (await secret("webhook")) ?? "-")) return json({}, 401);
  const m = (await req.json())?.message, text = String(m?.text ?? ""), chat = String(m?.chat?.id ?? "");
  if (m?.chat?.type !== "private") return json({});
  if (text.startsWith("/start ")) {
    if (await use("pair", text.slice(7).trim())) { await setSecret("chat", chat); await event("telegram", "Your phone is connected for alerts"); await tg("sendMessage", { chat_id: chat, text: "🎄 Connected. You'll get XMAS launch alerts here.\n\nSend /admin any time for a sign-in link, /status for the latest, or paste the $XMAS contract address to put it on the site." }); }
    else await tg("sendMessage", { chat_id: chat, text: "That connection link is no longer valid." });
    return json({});
  }
  if (chat !== (await secret("chat"))) return json({});
  if (text === "/admin") await sendLogin();
  else if (text === "/status") { const s = (await sql`select * from xmas.state`)[0] as Row, c = (await sql`select * from xmas.config`)[0] as Row; await tg("sendMessage", { chat_id: chat, text: `Bitcoin block ${s.facts.height}\n${Math.max(0, c.target_block - s.facts.height)} to go\nStage: ${s.stage.replace(/_/g, " ")}${s.halt ? `\n🛑 ${s.reason}` : ""}\n${c.armed ? "Armed" : "Not armed"}` }); }
  else if (text === "/remove") {
    await sql`update xmas.config set original_mint = null, etchy_pair = null, etchy_pair_note = null, armed = false, updated_at = now()`; await event("config", "Contract address removed by Telegram");
    await tg("sendMessage", { chat_id: chat, text: "Removed. The address leaves the site within seconds. Send the right one whenever you're ready." });
  } else {
    // An address on its own, or a pump.fun link that ends in one.
    const mint = text.trim().match(/^(?:https:\/\/(?:www\.)?pump\.fun\/(?:coin\/)?)?([1-9A-HJ-NP-Za-km-z]{32,44})(?:[/?#]\S*)?$/)?.[1];
    if (mint && isAddress(mint)) await publish(chat, mint);
  }
  return json({});
}
/** Puts the original $XMAS address on the site, but only once Pump.fun's own account for it can be read. */
async function publish(chat: string, mint: string) {
  const say = (t: string) => tg("sendMessage", { chat_id: chat, text: t, link_preview_options: { is_disabled: true } });
  const c = (await sql`select * from xmas.config`)[0] as Row;
  if (c.original_mint === mint) { await say(`That address is already on ${SITE}`); return; }
  if (c.original_mint) { await say(`The site already shows a different address:\n${c.original_mint}\n\nSend /remove first if that one is wrong.`); return; }
  if (mint === c.rune_mint) { await say("That's the Rune token's address, not the original $XMAS."); return; }
  let p: Awaited<ReturnType<typeof pairStatus>> | null = null;
  for (let i = 0; i < 9; i++) { try { p = await pairStatus(mint); } catch (e) { await log("contract address", e); } if (p?.curve) break; await new Promise((r) => setTimeout(r, 2000)); }
  if (!p?.curve) { await say("I can't find that coin on Pump.fun yet, so it isn't on the site. If you just launched, send it again in a few seconds."); return; }
  // The launch wallet is the wallet that created the original coin.
  const done = await sql`update xmas.config set original_mint = ${mint}, wallet = coalesce(wallet, ${p.curve.creator}), etchy_pair = null, etchy_pair_note = null, armed = false, updated_at = now() where original_mint is null returning wallet`;
  if (!done.length) return;
  const pair = { mint, ...p };
  // A check already running may write its older answer over this one, so put it back until it sticks.
  for (let i = 0; i < 3; i++) { await sql`update xmas.state set facts = facts || ${sql.json({ pair } as never)} where id = 1`; if (i === 0) await say(`✅ Live on ${SITE}\n${mint}\n\nCreated by wallet:\n${p.curve.creator}\n${done[0].wallet === p.curve.creator ? "Saved as your launch wallet." : "⚠️ This isn't the launch wallet in your settings."}\n\n${p.ok === true ? "Pump.fun's rules allow it as the pair for the Rune token." : `⚠️ Pairing: ${Object.values(p.checks).filter((x) => x.ok !== true).map((x) => x.text).join(" ")}`}\n\nWrong coin? Send /remove`); await new Promise((r) => setTimeout(r, 3000)); }
  await event("config", "Contract address added by Telegram", mint, `https://pump.fun/coin/${mint}`);
}
async function sendLogin() {
  const chat = await secret("chat"); if (!bot || !chat) return false;
  const n = (await sql`select count(*)::int as n from xmas.tokens where kind = 'login' and created_at > now() - interval '10 minutes'`)[0].n; if (n >= 4) return false;
  await tg("sendMessage", { chat_id: chat, text: `Sign in to the XMAS dashboard. Works once, for 10 minutes. If you didn't ask for this, ignore it.\n${SITE}/admin/enter#${await issue("login", 10)}`, link_preview_options: { is_disabled: true } }); return true;
}

/* What visitors may see. Nothing private leaves here. */
async function publicState() {
  const s = (await sql`select * from xmas.state`)[0] as Row, c = (await sql`select * from xmas.config`)[0] as Row, x = s.facts as Row, f = toFacts(c, x);
  const rightPair = f.runeMintLive && Boolean(f.originalMint) && f.runeQuote === f.originalMint, at = STAGES.indexOf(s.stage);
  const reason: Record<string, string> = { emergency_stop: "The team has paused the launch.", name_taken: "The name XMAS was etched by someone else. The launch has stopped while the team decides what to do.", pair_rejected: "The original $XMAS wasn't accepted as the trading pair. The launch has stopped rather than use another pair.", wrong_pair: "The launch has stopped because the trading pair could not be verified.", over_budget: "The team has paused the launch.", data_conflict: "Bitcoin data sources disagree. The launch waits until they match.", bad_transaction: "The launch has stopped while the team checks a transaction." };
  const tx = (t: Row | null, sig: string | null) => t?.ok === true && sig ? `https://solscan.io/tx/${sig}` : null, id = at >= 8 ? f.etchy?.runeId ?? null : null;
  return {
    stage: s.stage, halted: s.halt ? reason[s.halt] ?? "The launch is paused." : null, reached: s.reached, checkedAt: s.checked_at, height: x.height ?? null, target: c.target_block,
    scannedTo: x.scannedTo ?? null, etchedId: x.etchedId ?? null,
    original: f.originalMint && x.pair?.mint === f.originalMint && x.pair?.curve ? { mint: f.originalMint, url: `https://pump.fun/coin/${f.originalMint}`, quote: x.pair.curve.quoteMint === WSOL ? "SOL" : null } : null,
    pair: { pump: f.pumpPair, etchy: f.etchyPair },
    rune: rightPair && !s.halt ? { mint: c.rune_mint, ticker: c.rune_ticker, url: `https://pump.fun/coin/${c.rune_mint}`, etchyUrl: x.etchy?.url ?? null, id, bridge: at >= 9, holderRewards: x.curve?.holderReward ?? null, feeBps: x.curve?.creatorFeeBps ?? null } : null,
    links: { reserving: tx(x.reservationTx, c.reservation_sig), launching: tx(x.launchTx, c.launch_sig), rune_confirmed: id ? `https://ordinals.com/rune/${c.rune_name}` : null },
  };
}
async function adminState() {
  const [s, c, events, logs, alerts, runs, name, chat] = await Promise.all([sql`select * from xmas.state`, sql`select * from xmas.config`, sql`select * from xmas.events order by at desc limit 40`, sql`select * from xmas.logs order by at desc limit 25`, sql`select key, created_at, sent_at, attempts, last_error from xmas.alerts order by created_at desc limit 20`, sql`select * from xmas.dry_runs order by at desc limit 1`, secret("bot_name"), secret("chat")]);
  const st = s[0] as Row, cfg = c[0] as Row, fresh = Boolean(st.checked_at && Date.now() - new Date(st.checked_at).getTime() < 180_000);
  const list = checklist(toFacts(cfg, st.facts), { wallet: cfg.wallet, balanceSol: st.facts.balance ?? null, devBuySol: Number(cfg.dev_buy_sol), telegram: Boolean(bot && chat), ticker: cfg.rune_ticker, workerFresh: fresh, dryRunPassed: Boolean(runs[0]?.passed) });
  return { state: st, config: cfg, checklist: list, canArm: ready(list) && !st.halt && !cfg.stopped, events, logs, alerts, dryRun: runs[0] ?? null, bot: name ?? null, chat: Boolean(chat), fresh };
}
const num = (v: unknown, max: number) => { const n = Number(v); if (v === "" || v === null || !Number.isFinite(n) || n < 0 || n > max) throw new Bad(`Enter a number from 0 to ${max}.`); return n; };
class Bad extends Error {}
async function action(b: Row) {
  const c = (await sql`select * from xmas.config`)[0] as Row, sig = (v: unknown) => { const s = String(v ?? "").trim().replace(/^https:\/\/solscan\.io\/tx\//, ""); if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s)) throw new Bad("That isn't a Solana transaction signature."); return s; };
  switch (b.type) {
    case "save": {
      const v = b.values as Row, p: Row = {}, spending = ["reservation_limit_sol", "total_limit_sol", "dev_buy_sol", "wallet", "original_mint"].some((k) => k in v);
      for (const k of ["original_mint", "rune_mint", "wallet"]) if (k in v) { const s = String(v[k] ?? "").trim(); if (s && !isAddress(s)) throw new Bad("That isn't a valid Solana address."); p[k] = s || null; }
      if ("rune_ticker" in v) { const s = String(v.rune_ticker ?? "").trim().replace(/^\$/, ""); if (s && !/^[A-Za-z0-9]{1,13}$/.test(s)) throw new Bad("Use 1 to 13 letters or numbers for the ticker."); p.rune_ticker = s || null; }
      if ("dev_buy_sol" in v) p.dev_buy_sol = num(v.dev_buy_sol, 100); if ("reservation_limit_sol" in v) p.reservation_limit_sol = num(v.reservation_limit_sol, 100);
      if ("total_limit_sol" in v) p.total_limit_sol = v.total_limit_sol === "" || v.total_limit_sol === null ? null : num(v.total_limit_sol, 200);
      if (p.original_mint && p.original_mint === (p.rune_mint ?? c.rune_mint)) throw new Bad("The two tokens need different addresses.");
      if ("original_mint" in p && p.original_mint !== c.original_mint) Object.assign(p, { etchy_pair: null, etchy_pair_note: null });
      if (!Object.keys(p).length) throw new Bad("Nothing to save.");
      // Changing anything about money or the pair takes the launch off its armed state.
      if (spending) p.armed = false;
      await sql`update xmas.config set ${sql({ ...p, updated_at: new Date() })}`; await event("config", "Settings changed", Object.keys(p).filter((k) => k !== "armed").join(", ").replace(/_/g, " ")); break;
    }
    case "etchy_pair": { const ok = b.value === null ? null : Boolean(b.value), note = String(b.note ?? "").trim().slice(0, 300); if (!c.original_mint) throw new Bad("Add the original $XMAS address first."); if (ok !== null && !note) throw new Bad("Write down who at Etchy answered and where."); await sql`update xmas.config set etchy_pair = ${ok}, etchy_pair_note = ${note || null}, armed = false`; await event("pair", ok === null ? "Etchy's answer cleared" : ok ? "Etchy accepts the pair" : "Etchy refused the pair", note); break; }
    case "arm": { if (!(await adminState()).canArm) throw new Bad("Every checklist item has to pass before you can arm."); await sql`update xmas.config set armed = true`; await event("control", "Launch armed"); break; }
    case "disarm": await sql`update xmas.config set armed = false`; await event("control", "Launch disarmed"); break;
    case "stop": await sql`update xmas.config set stopped = true, armed = false`; await event("control", "Emergency stop pressed"); break;
    case "resume": await sql`update xmas.config set stopped = false`; await event("control", "Emergency stop cleared"); break;
    case "reservation": { if (c.stopped) throw new Bad("The emergency stop is on."); const s = sig(b.sig); if (!c.wallet) throw new Bad("Add the launch wallet first, so the payment can be checked."); if (c.reservation_sig && c.reservation_sig !== s && !b.replace) throw new Bad("A reservation is already recorded. A second one could mean paying twice."); await sql`update xmas.config set reservation_sig = ${s}, reservation_confirmed = false`; await event("transaction", "Reservation payment recorded", null, `https://solscan.io/tx/${s}`); break; }
    case "reservation_confirmed": { const note = String(b.note ?? "").trim().slice(0, 300); if (!c.reservation_sig) throw new Bad("Record the reservation payment first."); if (!note) throw new Bad("Write down where Etchy shows it as confirmed."); await sql`update xmas.config set reservation_confirmed = true, reservation_note = ${note}`; await event("reservation", "Reservation confirmed by you", note); break; }
    case "launch": { if (c.stopped) throw new Bad("The emergency stop is on."); if (!c.armed) throw new Bad("Arm the launch first."); if (!c.reservation_confirmed) throw new Bad("The reservation isn't confirmed yet."); const s = sig(b.sig), m = String(b.mint ?? "").trim(); if (!isAddress(m) || m === c.original_mint) throw new Bad("Enter the new Rune token's address."); if (c.launch_sig && c.launch_sig !== s) throw new Bad("A launch is already recorded. Only one is allowed."); await sql`update xmas.config set launch_sig = ${s}, rune_mint = ${m}`; await event("transaction", "Launch transaction recorded", m, `https://solscan.io/tx/${s}`); break; }
    case "undo": { const k = b.what === "launch" ? { launch_sig: null, rune_mint: null, armed: false } : { reservation_sig: null, reservation_confirmed: false, reservation_note: null, armed: false }; await sql`update xmas.config set ${sql(k)}`; await event("control", `Cleared the recorded ${b.what === "launch" ? "launch" : "reservation"}`); break; }
    case "dry_run": { const r = dryRun(c.target_block), ok = r.every((x) => x.steps.every((y) => y.ok)); await sql`insert into xmas.dry_runs (passed, result) values (${ok}, ${sql.json(r as never)})`; await event("dry run", ok ? "Dry run passed" : "Dry run failed"); break; }
    case "test_alert": await alert(`test:${Date.now()}`, "🔔 Test alert from the XMAS dashboard. If you can read this, alerts work."); await telegram(); break;
    case "check_now": break;
    default: throw new Bad("Unknown action.");
  }
  if (!["test_alert", "dry_run"].includes(b.type)) await tick().catch(() => {});
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/^.*\/xmas-launch/, "") || "/";
  try {
    if (req.method === "GET" && path === "/state") return json(await publicState());
    if (req.method !== "POST" && path !== "/admin/state") return json({ error: "Not found" }, 404);
    if (path === "/tick") { if (!same(req.headers.get("x-xmas-key") ?? "", (await secret("cron")) ?? "-")) return json({ error: "Not allowed" }, 401); return json(await tick()); }
    if (path === "/telegram") return await webhook(req);
    if (path === "/login/request") { await sendLogin(); return json({ ok: true }); }
    if (path === "/login/verify") { const t = String((await req.json())?.token ?? ""); if (!(await use("login", t))) return json({ error: "This sign-in link has expired or was already used." }, 401); await event("sign-in", "Dashboard sign-in"); return json({ session: await issue("session", 720) }); }
    if (path.startsWith("/admin/")) {
      const t = (req.headers.get("x-xmas-session") ?? ""); const ok = t && (await sql`select 1 from xmas.tokens where hash = ${await hash(t)} and kind = 'session' and used_at is null and expires_at > now()`).length;
      if (!ok) return json({ error: "Sign in first." }, 401);
      if (path === "/admin/state") return json(await adminState());
      if (path === "/admin/signout") { await use("session", t); return json({ ok: true }); }
      if (path === "/admin/action") { await action(await req.json()); return json(await adminState()); }
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof Bad) return json({ error: e.message }, 400);
    await log(path, e); return json({ error: "Something went wrong on the server. It's in the error log." }, 500);
  }
});
