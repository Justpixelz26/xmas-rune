/**
 * Everything about the XMAS launch lives here. Fill a field in, redeploy, done.
 *
 * The site never invents a stage. It moves past "unlocked" only when a field
 * below says so, or when the server verifies it on-chain.
 */
export const project = {
  name: "XMAS",
  ticker: "$XMAS",
  runeName: "XMAS",
  siteUrl: "https://xmas-rune.vercel.app",

  bitcoin: {
    /** First block in which the Runes protocol accepts the name XMAS. */
    targetBlock: 981_707,
    /** Block at which four-letter Rune names began to open. Start of the progress bar. */
    fourLetterStartBlock: 980_000,
    averageBlockSeconds: 600,
  },

  /** Set confirmed to true only when our reservation of the name is verified. */
  reservation: { confirmed: false, proofUrl: "" },

  launch: {
    /** Solana contract address. The server checks that it exists on Solana before showing it as live. */
    contractAddress: "",
    /** Set to true to vouch for the launch by hand if the Solana check can't run. */
    confirmed: false,
    pumpFunUrl: "",
    etchyUrl: "",
  },

  rune: {
    /** Bitcoin Rune ID in BLOCK:TX form. Optional: once the contract address is set, the server reads it from Etchy. */
    id: "",
    /** Set to true to vouch for the ID above by hand if the Etchy check can't run. */
    confirmed: false,
  },

  social: {
    /** Full URL, for example https://x.com/yourhandle */
    xUrl: "",
  },
} as const satisfies ProjectConfig;

interface ProjectConfig {
  name: string; ticker: string; runeName: string; siteUrl: string;
  bitcoin: { targetBlock: number; fourLetterStartBlock: number; averageBlockSeconds: number };
  reservation: { confirmed: boolean; proofUrl: string };
  launch: { contractAddress: string; confirmed: boolean; pumpFunUrl: string; etchyUrl: string };
  rune: { id: string; confirmed: boolean };
  social: { xUrl: string };
}
export const config: ProjectConfig = project;
