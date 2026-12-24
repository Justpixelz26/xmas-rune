"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { config } from "@/config/project";
import { deriveStage, fmt, progress, STAGE_COPY, STAGES, type Stage, type Status } from "@/lib/launch";
import { useStatus } from "@/lib/useStatus";
import { Countdown, compact, minutesPerBlock, useCountdown } from "./Countdown";
import { Contract, Links } from "./Contract";
import StringLights from "./StringLights";
import type { StoneScene } from "./stoneScene";

const T = config.bitcoin.targetBlock;
const CONCEPTS = [
  { id: "native", title: "Bitcoin Native", body: "Targeting the four-letter XMAS Rune name on Bitcoin.", alt: "Three snow-topped stone blocks in a chain, the middle one carved with a Bitcoin sign" },
  { id: "etchy", title: "Powered by Etchy", body: "Bringing Bitcoin Runes to Solana through Etchy and Pump.fun.", alt: "An amber stone and a red stone joined by a stone bridge" },
  { id: "rewards", title: "BTC Holder Rewards", body: "Creator fees allocated toward rewarding holders in Bitcoin.", note: "This is the planned allocation. It runs through Etchy and starts only after launch.", alt: "A red stone chest carved with an X, filled with gold coins" },
];

function ago(ms: number) {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "under a minute ago" : m === 1 ? "1 minute ago" : m < 120 ? `${m} minutes ago` : `${Math.round(m / 60)} hours ago`;
}

export default function Experience({ initial }: { initial: Status }) {
  const { status, preview } = useStatus(initial);
  const left = useCountdown(status);
  const real = deriveStage(status);
  const stage: Stage = preview && (STAGES as readonly string[]).includes(preview) ? (preview as Stage) : real;
  const at = STAGES.indexOf(stage);
  const unlocked = at > 0;
  const traded = at >= 3;
  const remaining = status.height === null ? null : Math.max(0, T - status.height);

  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), slot = useRef<HTMLDivElement>(null), slot2 = useRef<HTMLDivElement>(null);
  const scene = useRef<StoneScene | null>(null);
  const [ready, setReady] = useState(false);
  const [docked, setDocked] = useState(false);
  /** "before" until the unlock is seen, then the sequence plays, then "after". */
  const [phase, setPhase] = useState<"before" | "playing" | "after">("before");
  const settled = useRef(false);

  // 3D stone. The page is complete without it: a still of the same logo sits in its slot.
  useEffect(() => {
    let gone = false, s: StoneScene | null = null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("./stoneScene").then(async ({ StoneScene }) => {
      if (gone || !canvas.current) return;
      try {
        s = new StoneScene(canvas.current, still);
        scene.current = s; await s.load();
        if (gone) return;
        (window as unknown as { __xmas?: unknown }).__xmas = s;
        setReady(true);
      } catch (e) { console.warn("3D stone unavailable, showing the still", e); s?.dispose(); scene.current = null; }
    }).catch(() => {});
    return () => { gone = true; s?.dispose(); scene.current = null; };
  }, []);

  // Scroll: orbit the stone, fly into its X, travel through the inside, come back out.
  useEffect(() => {
    if (!ready || !scene.current || !root.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const s = scene.current, el = root.current;
    const place = () => {
      const second = el.dataset.place === "2";
      const b = (second ? slot2 : slot).current!.getBoundingClientRect();
      const y = second ? b.top + b.height / 2 : Number(slot.current!.dataset.y);
      const h = Math.min(b.height, b.width * 1.36);
      s.setSlot({ x: b.left + b.width / 2, y, h });
    };
    const measure = () => {
      const st = el.querySelector<HTMLElement>(".stage")!.getBoundingClientRect(), b = slot.current!.getBoundingClientRect();
      slot.current!.dataset.y = String(b.top - st.top + b.height / 2 - (Number(gsap.getProperty(slot.current!, "y")) || 0));
      s.resize(); place();
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el.querySelector(".stage")!); ro.observe(slot.current!);
    const mm = gsap.matchMedia(el);

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const dive = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: ".hero-track", start: "top top", end: "bottom bottom", scrub: .7 } });
      dive
        .to(".flank-l", { xPercent: -30, autoAlpha: 0, duration: .22, ease: "power2.in" }, 0.02)
        .to(".flank-r", { xPercent: 30, autoAlpha: 0, duration: .22, ease: "power2.in" }, 0.02)
        .to(".hud", { y: 70, autoAlpha: 0, duration: .2, ease: "power2.in" }, 0.02)
        .to(".hero-track .lights", { yPercent: -60, autoAlpha: 0, duration: .3 }, .1)
        .to(s.v, { swing: -.40, pitch: .15, duration: .36, ease: "sine.inOut" }, 0)
        .to(s.v, { swing: 0, pitch: 0, duration: .40, ease: "sine.inOut" }, .36)
        .to(s.v, { dive: 1, duration: .72, ease: "power1.in" }, .18)
        .fromTo(".night-img", { scale: 1 }, { scale: 1.5, duration: .9, ease: "power2.in" }, 0)
        .to(s.v, { snow: 0, duration: .25 }, .45)
        .fromTo(".inside", { autoAlpha: 0 }, { autoAlpha: 1, duration: .16 }, .80)
        .fromTo(".inside-arrive", { scale: 1.7 }, { scale: 1, duration: .22, ease: "power2.out" }, .80);

      gsap.fromTo(".inside-img", { scale: 1.12 }, { scale: 1.7, ease: "none", immediateRender: false, scrollTrigger: { trigger: ".about", start: "top bottom", end: "bottom bottom", scrub: .7 } });
      gsap.utils.toArray<HTMLElement>(".concept").forEach((c, i) => {
        const art = c.querySelector(".concept-art"), copy = c.querySelector(".concept-copy"), dir = i % 2 ? -1 : 1;
        gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: c, start: "top 92%", end: "bottom 8%", scrub: .6 } })
          .fromTo(art, { y: 90, scale: .78, rotate: dir * -5 }, { y: 0, scale: 1, rotate: 0, duration: .4, ease: "power2.out" })
          .to(art, { y: -50, scale: 1.09, rotate: dir * 3, duration: .4, ease: "power1.in" }, .6)
          .fromTo(copy, { y: 46 }, { y: -46, duration: 1 }, 0);
      });

      // Leave through the dark at the end of the tunnel, back into the night.
      // Each layer has one owner, so a fast flick can't leave two tweens fighting over it.
      const exit = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: ".exit", start: "top bottom", end: "bottom bottom", scrub: .5 }, onUpdate: () => {
        const two = exit.progress() > .5;
        if (s.second !== two) { s.second = two; el.dataset.place = two ? "2" : "1"; place(); }
      } });
      exit
        .fromTo(".inside-pull", { scale: 1 }, { scale: 5.6, duration: .6, ease: "power2.in" }, 0)
        .fromTo(".inside-exit", { autoAlpha: 1 }, { autoAlpha: 0, duration: .22 }, .56)
        .fromTo(".night", { scale: 1 }, { scale: .67, duration: .5, ease: "power2.out" }, .5)
        .fromTo(s.v, { snowBack: 0 }, { snowBack: 1, duration: .3 }, .6);
      gsap.fromTo(s.v, { yaw: .42 }, { yaw: -.28, ease: "none", scrollTrigger: { trigger: ".path", start: "top 90%", end: "bottom bottom", scrub: .7 } });
    });
    mm.add("(prefers-reduced-motion: reduce)", () => {
      ScrollTrigger.create({ trigger: ".about", start: "top 60%", endTrigger: ".path", end: "top 60%", onToggle: (t) => gsap.set(".inside", { autoAlpha: t.isActive ? 1 : 0 }) });
      ScrollTrigger.create({ trigger: ".path", start: "top 60%", end: () => ScrollTrigger.maxScroll(window) + 10, onToggle: (t) => { s.second = t.isActive; el.dataset.place = t.isActive ? "2" : "1"; place(); } });
    });
    const onScroll = () => { setDocked(scrollY > innerHeight * .35); if (el.dataset.place === "2") place(); };
    addEventListener("scroll", onScroll, { passive: true });
    gsap.ticker.add(onScroll);

    // Look around the stone by hand.
    let down: { x: number; y: number } | null = null;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse") s.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      if (down) { s.turn((e.clientX - down.x) / 260, (e.clientY - down.y) / 420); down = { x: e.clientX, y: e.clientY }; }
    };
    const start = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; s.release = false; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
    const end = () => { down = null; s.release = true; };
    const grips = [slot.current!, slot2.current!];
    addEventListener("pointermove", move, { passive: true });
    grips.forEach((g) => { g.addEventListener("pointerdown", start); g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end); });
    return () => {
      mm.revert(); ro.disconnect(); gsap.ticker.remove(onScroll); removeEventListener("scroll", onScroll); removeEventListener("pointermove", move);
      grips.forEach((g) => { g?.removeEventListener("pointerdown", start); g?.removeEventListener("pointerup", end); g?.removeEventListener("pointercancel", end); });
      ScrollTrigger.getAll().forEach((t) => t.kill());
    };
  }, [ready]);

  // The X warms slightly as the block gets close.
  useEffect(() => { if (scene.current && phase === "before" && !unlocked) gsap.to(scene.current.v, { glow: .26 * Math.pow(progress(status.height), 10), duration: 2, overwrite: "auto" }); }, [status.height, phase, ready, unlocked]);

  // Unlock. Plays once, when the page sees the target block. A later visit goes straight to the result.
  useEffect(() => {
    if (!unlocked) { settled.current = status.height !== null; return; }
    if (phase !== "before") return;
    const s = scene.current, live = settled.current && preview !== stage;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!live || !s || calm || scrollY > innerHeight * .4) { setPhase("after"); if (s) gsap.set(s.v, { glow: 1 }); return; }
    setPhase("playing");
    gsap.killTweensOf(s.v, "glow");
    const tl = gsap.timeline({ onComplete: () => setPhase("after") });
    tl.to(s.v, { push: 1, duration: 4.2, ease: "power2.inOut" }, 0)
      .to(".countdown", { autoAlpha: 0, y: 18, filter: "blur(8px)", duration: .9, ease: "power2.in" }, .2)
      .to(s.v, { glow: .55, duration: 1.3, ease: "power2.in" }, .3)
      .to(s.v, { glow: 1.35, duration: .35, ease: "power4.out" }, 1.6)
      .fromTo(s.v, { pulse: .02 }, { pulse: 1.05, duration: 2.1, ease: "power1.out" }, 1.6)
      .set(s.v, { pulse: 0 })
      .fromTo(s.v, { burst: 0 }, { burst: 7.4, duration: 7.4, ease: "none" }, 1.6)
      .fromTo(".unlocked-title", { autoAlpha: 0, clipPath: "inset(0 50% 0 50%)" }, { autoAlpha: 1, clipPath: "inset(-10% -2% -10% -2%)", duration: 1.5, ease: "expo.out" }, 2.0)
      .fromTo(".unlocked-note", { autoAlpha: 0 }, { autoAlpha: 1, duration: 1 }, 2.9)
      .to(s.v, { glow: 1, duration: 2.4, ease: "sine.inOut" }, 3)
      .to(s.v, { push: .45, duration: 3.4, ease: "sine.inOut" }, 5.4)
      .set(s.v, { burst: -1 });
    return () => { tl.progress(1); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, ready]);
  useEffect(() => { if (ready && phase === "after" && scene.current) scene.current.v.glow = 1; }, [ready, phase]);

  const pct = progress(status.height);
  const statusText = unlocked ? STAGE_COPY[stage].short : left?.zero ? "Awaiting Bitcoin block" : status.height === null ? (status.stale ? "Bitcoin data unavailable" : "Reading Bitcoin") : "Awaiting unlock";
  const runeId = status.runeId ?? config.rune.id;
  const foreign = status.nameTaken && !config.reservation.confirmed;

  return (
    <div ref={root} className={`xmas ${ready ? "is-3d" : ""} ${unlocked ? "is-unlocked" : ""} ${traded ? "is-traded" : ""}`} data-place="1">
      <a className="skip" href="#about">Skip to what XMAS is</a>
      <div className="night" aria-hidden="true"><div className="night-img" /></div>
      <canvas ref={canvas} className="gl" aria-hidden="true" />
      <div className="inside" aria-hidden="true"><div className="inside-exit"><div className="inside-pull"><div className="inside-arrive"><div className="inside-img" /></div></div><div className="inside-shade" /></div></div>

      <header className={`bar ${docked ? "bar-docked" : ""}`}>
        <a href="#top" className="mark" aria-label="XMAS, back to the top"><img src="/art/stone-small.webp" alt="" width={68} height={96} /><span>XMAS</span></a>
        <p className={`docked ${docked ? "show" : ""}`} aria-hidden={!docked}>
          {unlocked ? STAGE_COPY[stage].short : left && !left.zero ? <>About {compact(left)}<span> to block {fmt(T)}</span></> : statusText}
        </p>
        <nav aria-label="Main">
          {traded && config.launch.pumpFunUrl
            ? <a className="btn btn-small" href={config.launch.pumpFunUrl} target="_blank" rel="noopener noreferrer">Trade</a>
            : <a className="navlink" href="#path">Launch status</a>}
          {config.social.xUrl && <a className="navlink" href={config.social.xUrl} target="_blank" rel="noopener noreferrer" aria-label="XMAS on X"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M18.900 1.200h3.680l-8.040 9.190L24 22.850h-7.410l-5.800-7.580-6.640 7.580H.470l8.600-9.830L0 1.150h7.590l5.240 6.930zM17.610 20.640h2.040L6.490 3.240H4.300z" /></svg></a>}
        </nav>
      </header>
      {preview && <p className="preview" role="status">Preview of a future state. This is not live data.</p>}

      <main id="top">
        <section className="hero-track" aria-label="Countdown">
          <div className="stage">
            <StringLights side="left" /><StringLights side="right" />
            <h1 className="headline">
              <span className="flank flank-l">Christmas <br />is etched </span>
              <span className="flank flank-r">in <br className="wide" />Bitcoin.<span className="lede">{unlocked ? `Unlocked at Bitcoin block ${fmt(T)}.` : "The countdown to the XMAS Rune."}</span></span>
            </h1>
            <div ref={slot} className="slot"><img src="/art/stone.webp" width={684} height={974} alt="The XMAS Rune stone, carved with an X and wearing a Santa hat" draggable={false} fetchPriority="high" /></div>
            <div className="hud">
              <div className={`clock phase-${phase}`}>
                {phase !== "after" && !(status.stale && status.height === null) && <Countdown left={left} />}
                {unlocked && (
                  <div className="unlocked" role="status">
                    <p className="unlocked-title">{stage === "live" ? "XMAS Rune is live" : traded ? "$XMAS is trading" : stage === "reserved" ? "XMAS Rune reserved" : "XMAS Rune Unlocked"}</p>
                    <p className="unlocked-note">{stage === "awaiting_reservation" ? "The name can now be etched. That doesn't mean it's ours yet." : STAGE_COPY[stage].body}</p>
                  </div>
                )}
              </div>
              {!unlocked && !(status.stale && status.height === null) && <p className="estimate">{left?.zero ? <strong>Awaiting Bitcoin block.</strong> : <>Estimated time, at {minutesPerBlock} minutes per block. Each new block corrects it.</>}</p>}
              {traded && config.launch.contractAddress && <div className="hero-trade"><Contract /><Links /></div>}
              <div className="ledger">
                <div className="track" role="progressbar" aria-label="Progress to the target block" aria-valuemin={config.bitcoin.fourLetterStartBlock} aria-valuemax={T} aria-valuenow={status.height ?? config.bitcoin.fourLetterStartBlock}>
                  <i style={{ transform: `scaleX(${pct})` }} /><b style={{ left: `${pct * 100}%` }} />
                </div>
                <dl>
                  <div><dt>Current Bitcoin block</dt><dd>{status.height === null ? <span className="wait">{status.stale ? "Unavailable" : "Reading"}</span> : fmt(status.height)}</dd></div>
                  <div><dt>Target block</dt><dd>{fmt(T)}</dd></div>
                  <div><dt>Blocks remaining</dt><dd>{remaining === null ? <span className="wait">{status.stale ? "Unavailable" : "Reading"}</span> : fmt(remaining)}</dd></div>
                  <div className="cell-status"><dt>Unlock status</dt><dd aria-live="polite">{statusText}</dd></div>
                </dl>
                {status.stale && <p className="stale" role="status">{status.height === null ? "Bitcoin data can't be reached right now. Trying again every 20 seconds." : `Live data paused. Showing the last verified block${status.verifiedAt ? `, checked ${ago(status.verifiedAt)}` : ""}.`}</p>}
              </div>
            </div>
          </div>
        </section>

        <section className="about" id="about" aria-labelledby="about-h">
          <h2 id="about-h">Three things are carved into XMAS</h2>
          {CONCEPTS.map((c) => (
            <article className="concept" key={c.id}>
              <div className="concept-art"><img src={`/art/${c.id}.webp`} alt={c.alt} width={1100} height={860} fetchPriority="low" decoding="async" /></div>
              <div className="concept-copy"><h3>{c.title}</h3><p>{c.body}</p>{c.note && <p className="note">{c.note}</p>}</div>
            </article>
          ))}
        </section>
        <div className="exit" aria-hidden="true" />

        <section className="path" id="path" aria-labelledby="path-h">
          <div className="path-stone"><div ref={slot2} className="slot slot-2"><img src="/art/stone.webp" width={684} height={974} alt="" loading="lazy" draggable={false} /></div></div>
          <div className="path-copy">
            <h2 id="path-h">From open name to live Rune</h2>
            <ol>
              {STAGES.map((k, i) => (
                <li key={k} className={i < at ? "past" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}>
                  <svg viewBox="0 0 28 34" aria-hidden="true"><path className="f1" d="M6 3 19 1 14 15 3 17z" /><path className="f2" d="M19 1 25 12 14 15z" /><path className="f3" d="M25 12 26 25 14 15z" /><path className="f4" d="M3 17 14 15 15 33 5 29z" /><path className="f5" d="M14 15 26 25 15 33z" /></svg>
                  <div><h3>{STAGE_COPY[k].title}{i === at && <em>Now</em>}</h3><p>{STAGE_COPY[k].body}</p></div>
                </li>
              ))}
            </ol>
            {foreign && at < 3 && <p className="foreign">The name XMAS is now taken or being reserved. It isn&apos;t confirmed as this project&apos;s.</p>}
            <div className="official">
              {traded && config.launch.contractAddress
                ? <><Contract />{runeId && stage === "live" && <p>Bitcoin Rune ID <strong>{runeId}</strong></p>}<Links /></>
                : <><h3>No contract address yet</h3><p>$XMAS hasn&apos;t launched. The full address and trading links will appear here once the launch is verified. Any address you see before then is not ours.</p><Links primary={false} /></>}
            </div>
          </div>
        </section>
      </main>
      <footer>
        <p>XMAS plans to launch through Etchy on Pump.fun. This site only reads public data. It never asks for a wallet, a signature or a payment.</p>
        <p>Block data from <a href="https://mempool.space" target="_blank" rel="noopener noreferrer">mempool.space</a></p>
      </footer>
    </div>
  );
}
