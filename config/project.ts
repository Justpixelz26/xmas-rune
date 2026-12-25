/**
 * Fixed facts about XMAS. Everything that changes during the launch (contract addresses,
 * limits, reservation, launch) is set in the private dashboard at /admin, not here.
 */
export const config = {
  name: "XMAS",
  runeName: "XMAS",
  siteUrl: "https://xmasrune.com",
  /** The launch watcher: a Supabase function. This address is public; its private routes need a sign-in. */
  watcherUrl: "https://harmxnfiqagbovciczpb.supabase.co/functions/v1/xmas-launch",
  bitcoin: {
    /** First block in which the Runes protocol accepts the name XMAS. */
    targetBlock: 981_707,
    /** Block at which four-letter Rune names began to open. Start of the progress bar. */
    fourLetterStartBlock: 980_000,
    averageBlockSeconds: 600,
  },
  social: {
    /** Full URL, for example https://x.com/yourhandle */
    xUrl: "https://x.com/xmasetchy" as string,
  },
};
