# XMAS

The XMAS Rune countdown, launch tracker and private launch dashboard.

- Public site (read-only): `/`
- Private dashboard: `/admin`
- Watcher: Supabase Edge Function `xmas-launch`, with its own `xmas` database schema

There are two separate tokens. The original $XMAS launches on Pump.fun first. The XMAS Rune token launches through Etchy later and must be paired with the original. If that pair isn't accepted, the launch stops. There is no fallback pair.

## What is automatic

The watcher reads each Bitcoin block, looks for an XMAS etching from block 981,707 on, checks the original token against Pump.fun's pair rules, checks recorded transactions, and sends Telegram alerts.

It can't reserve, launch or spend. It holds no wallet key. You sign in your own wallet on etchy.fun, then record the transaction in the dashboard. Every step on the public site comes from a check or from a step you recorded.

The only Etchy addresses used are `etchy.fun` and `api.etchy.fun`.

## Post the contract address

Paste the $XMAS address, or its pump.fun link, to the Telegram bot. It checks the coin on Pump.fun, then the address appears below the stone within seconds. `/remove` takes it down. The wallet that created the coin becomes the launch wallet if none is set.

## Launch stops

The launch halts and alerts you when someone else etches the name, the pair is refused, a spending limit is passed, a transaction fails or wasn't signed by the launch wallet, or the new token has the wrong pair. Emergency stop halts it by hand.

## Environment variables

Set these on the Supabase Edge Function, never on Vercel or in this repo.

| Name | Needed | Purpose |
| --- | --- | --- |
| `XMAS_TELEGRAM_BOT_TOKEN` | Yes | Alerts and dashboard sign-in |
| `XMAS_SOLANA_RPC_URL` | No | A private Solana RPC. The public one is used without it |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase. The website needs none.

## Deploy

1. Apply `supabase/migrations`.
2. Deploy `supabase/functions/xmas-launch` with JWT checking off. It does its own checks.
3. Set the Telegram token, and pair your phone with a one-time `/start` link.
4. Schedule a `POST /tick` every minute with the `x-xmas-key` header.
5. Deploy the site to Vercel. The watcher address and X link are in `config/project.ts`.

## Test

`npm test` runs the rune maths, etching detection, pair rules and every dry-run scenario. The dashboard's dry run uses the same scenarios and touches no network or wallet.

Add `?preview=` and a step name, such as `ready` or `bridge_enabled`, to see a state on the public site. The page labels it as a preview.
