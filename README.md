# XMAS Rune countdown

A read-only site that counts down to Bitcoin block 981,707, when the Rune name XMAS unlocks.

## Update the launch

Edit `config/project.ts` and redeploy. Nothing else needs to change.

| When this happens | Fill in |
| --- | --- |
| X account is ready | `social.xUrl` |
| Our reservation is verified | `reservation.confirmed: true` |
| Token is live on Pump.fun | `launch.contractAddress`, `launch.pumpFunUrl`, `launch.etchyUrl` |
| Rune is final on Bitcoin | `rune.id` (BLOCK:TX) |

The server checks that the contract address is a real Solana mint, and that ordinals.com lists the same Rune ID, before the page moves to those stages. If a check can't run, set that section's `confirmed` to `true`.

## Preview a state

Add `?preview=` with `unlock`, `awaiting_reservation`, `reserved`, `launched`, `live`, `zero` or `stale`. The page labels itself as a preview.

## Run

`npm install`, then `npm run dev`. Needs Node 22.
