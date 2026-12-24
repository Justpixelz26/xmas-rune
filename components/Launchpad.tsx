"use client";
import { fmt, STAGE_COPY, STAGES, type Launch, type Stage } from "@/lib/launch";
import { config } from "@/config/project";
import { Contract, FollowX, Out } from "./Contract";

const LINK_TEXT: Partial<Record<Stage, string>> = { reserving: "View the reservation payment", launching: "View the launch transaction", rune_confirmed: "View the Rune" };
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function Steps({ stage, launch }: { stage: Stage; launch: Launch }) {
  const at = STAGES.indexOf(stage), last = at === STAGES.length - 1;
  return (
    <ol>
      {STAGES.map((k, i) => {
        const now = i === at, done = i < at || (now && last), link = done || now ? launch.links[k] : null;
        return (
          <li key={k} className={now ? "now" : done ? "past" : "next"} aria-current={now ? "step" : undefined}>
            <svg viewBox="0 0 28 34" aria-hidden="true"><path className="f1" d="M6 3 19 1 14 15 3 17z" /><path className="f2" d="M19 1 25 12 14 15z" /><path className="f3" d="M25 12 26 25 14 15z" /><path className="f4" d="M3 17 14 15 15 33 5 29z" /><path className="f5" d="M14 15 26 25 15 33z" /></svg>
            <div>
              <h3>{STAGE_COPY[k].title}{now && <em>{launch.halted ? "Stopped" : last ? "Done" : "Now"}</em>}</h3>
              {(now || i === at + 1 || done) && <p>{STAGE_COPY[k].body}{k === "verifying_name" && launch.scannedTo ? ` Read up to block ${fmt(launch.scannedTo)}.` : ""}</p>}
              {i > 0 && (done || now) && launch.reached[k] && <p className="stamp">Reached {when(launch.reached[k]!)}</p>}
              {link && <a className="proof" href={link} target="_blank" rel="noopener noreferrer">{LINK_TEXT[k]}</a>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function Tokens({ launch }: { launch: Launch }) {
  const { original, rune } = launch;
  return (
    <div className="official">
      {original ? <div className="token"><Contract mint={original.mint} label="Original $XMAS, on Solana" /><div className="links"><Out href={original.url}>Buy $XMAS</Out><FollowX /></div></div>
        : <div className="token"><h3>No contract address yet</h3><p>The original $XMAS hasn&apos;t launched. Its full address and trading link will appear here once they&apos;re verified on-chain. Any address you see before then is not ours.</p><div className="links"><FollowX /></div></div>}
      {rune && (
        <div className="token">
          <Contract mint={rune.mint} label={`XMAS Rune token${rune.ticker ? `, $${rune.ticker}` : ""}, on Solana`} />
          <dl className="facts">
            <div><dt>Trading pair</dt><dd>Original $XMAS</dd></div>
            <div><dt>Bitcoin Rune ID</dt><dd>{rune.id ?? "Not confirmed yet"}</dd></div>
            <div><dt>Bridge</dt><dd>{rune.bridge ? "Open" : "Not open yet"}</dd></div>
          </dl>
          <div className="links"><Out href={rune.url}>Trade the Rune token</Out>{rune.etchyUrl && <Out href={rune.etchyUrl} quiet>View on Etchy</Out>}</div>
        </div>
      )}
    </div>
  );
}

function Route({ on, off, text }: { on: boolean; off: string; text: string }) {
  return <div className={`route ${on ? "on" : ""}`}><svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6H120" /></svg><span>{on ? text : off}</span></div>;
}
export function Ecosystem({ launch }: { launch: Launch }) {
  const { original, rune } = launch;
  const Node = ({ id, name, children, alt }: { id: string; name: string; children: React.ReactNode; alt: string }) => <div className="node"><img src={`/art/node-${id}.webp`} width={380} height={430} alt={alt} loading="lazy" /><h3>{name}</h3><p>{children}</p></div>;
  return (
    <section className="eco" id="ecosystem" aria-labelledby="eco-h">
      <h2 id="eco-h">Two separate tokens, joined by one pair</h2>
      <div className="chain">
        <Node id="sol" name="SOL" alt="A dark stone carved with SOL">What you use to buy the original $XMAS.</Node>
        <Route on={Boolean(original)} off="Opens at launch" text="Trading on Pump.fun" />
        <Node id="xmas" name="Original $XMAS" alt="A red stone carved with an X">The first token, on Solana. It isn&apos;t backed by Bitcoin. It&apos;s meant to be what the Rune token trades against.</Node>
        <Route on={Boolean(rune)} off="Not trading yet" text="Pair verified on-chain" />
        <Node id="rune" name="XMAS Rune" alt="An amber stone carved with an X">A second Solana token with its own address, launched through Etchy. Backed by its Bitcoin Rune only once that&apos;s confirmed.</Node>
        <Route on={Boolean(rune?.bridge)} off="Bridge not open yet" text="Bridge open" />
        <Node id="btc" name="Bitcoin" alt="An amber stone carved with a Bitcoin sign">Where the four-letter XMAS Rune is etched.</Node>
      </div>
      <p className="eco-note">The two tokens can&apos;t be swapped one for one, and each has its own price.</p>
    </section>
  );
}
export function Rewards({ launch }: { launch: Launch }) {
  const { rune } = launch, read = rune?.holderRewards ?? null;
  return (
    <section className="rewards" id="rewards" aria-labelledby="rew-h">
      <div>
        <h2 id="rew-h">What Rune token holders would earn</h2>
        <p className={`reward-state ${read ? "on" : ""}`}>
          {read === null ? "This is the plan. Nothing is being paid." : read ? `Holder rewards are switched on for this token${rune!.feeBps ? `, funded by a ${rune!.feeBps / 100}% fee on trades` : ""}. We read this from Pump.fun's on-chain settings.` : "Holder rewards are not switched on for this token."}
        </p>
      </div>
      <dl>
        <div><dt>Holding on Solana</dt><dd>Paid in the original $XMAS<p>Pump.fun pays holder rewards in the token a coin is paired with. That&apos;s the original $XMAS, if the pairing is accepted{launch.pair.pump && launch.pair.etchy ? ", and it has been" : ""}.</p></dd></div>
        <div><dt>Holding on Bitcoin</dt><dd>Paid in BTC<p>Etchy pays holders on the Bitcoin side in BTC. This needs the Rune confirmed and the bridge open first.</p></dd></div>
      </dl>
    </section>
  );
}
export const targetText = fmt(config.bitcoin.targetBlock);
