/** Faceted bulbs on a drooping wire. Drawn in the same flat facets as the stone. */
const TONES = {
  amber: ["#FFD27A", "#FFB43C", "#E8860F", "#FF9D1F"],
  red: ["#FF6A5E", "#DE2329", "#8E0D12", "#C2171D"],
  snow: ["#FFFDF8", "#F5EADB", "#CDBBA4", "#E9DAC6"],
} as const;
type Tone = keyof typeof TONES;

const at = (t: number, p: number[][]) => {
  const u = 1 - t, [a, b, c] = p;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
};
function Bulb({ x, y, tone, tilt, i }: { x: number; y: number; tone: Tone; tilt: number; i: number }) {
  const [a, b, c, d] = TONES[tone];
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt})`}>
      <circle className="bulb-glow" cy="15" r="30" fill={`url(#g-${tone})`} style={{ animationDelay: `${-((i * 1.37) % 6)}s` }} />
      <path d="M-3.4 0h6.8v5h-6.8z" fill="#2B211A" />
      <path d="M-3.4 5h6.8L7 13 0 11.500-7 13z" fill={a} />
      <path d="M-7 13 0 11.500V29z" fill={b} />
      <path d="M7 13 0 11.500V29z" fill={d} />
      <path d="M7 13 3.500 18 0 29z" fill={c} />
    </g>
  );
}
const ORDER: Tone[] = ["amber", "red", "amber", "snow", "amber", "red"];

export default function StringLights({ side }: { side: "left" | "right" }) {
  const swags = [[[-10, 26], [150, 150], [330, -14]], [[-14, 210], [66, 190], [92, 78]]];
  let n = side === "left" ? 0 : 2;
  return (
    <svg className={`lights lights-${side}`} viewBox="0 0 340 300" aria-hidden="true">
      <defs>
        {(Object.keys(TONES) as Tone[]).map((t) => (
          <radialGradient key={t} id={`g-${t}`}><stop offset="0" stopColor={TONES[t][1]} stopOpacity=".62" /><stop offset=".35" stopColor={TONES[t][1]} stopOpacity=".17" /><stop offset="1" stopColor={TONES[t][1]} stopOpacity="0" /></radialGradient>
        ))}
      </defs>
      {swags.map((p, k) => (
        <g key={k}>
          <path d={`M${p[0]}Q${p[1]} ${p[2]}`} fill="none" stroke="#3A2A1E" strokeWidth="2.2" />
          {(k ? [.24, .58, .9] : [.13, .29, .45, .61, .77, .92]).map((t, i) => { const [x, y] = at(t, p); n++; return <Bulb key={i} x={x} y={y} i={n} tone={ORDER[n % 6]} tilt={((n * 37) % 22) - 11} />; })}
        </g>
      ))}
    </svg>
  );
}
