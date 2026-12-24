# XMAS Rune countdown

A read-only site that counts down to Bitcoin block 981,707, when the Rune name XMAS unlocks.

## Update the launch

Edit `config/project.ts` and redeploy. Nothing else needs to change.

| When this happens | Fill in |
| --- | --- |
| X account is ready | `social.xUrl` |
| Our reservation is verified | `reservation.confirmed: true` |
| Token is live on Pump.fun | `launch.contractAddress`, `launch.pumpFunUrl`, `launch.etchyUrl` |
| Rune is final on Bitcoin | Nothing. The ID is read from Etchy by the contract address |

The server checks that the contract address is a real Solana mint, and that Etchy reports a confirmed Rune named XMAS for it, before the page moves to those stages. If a check can't run, set that section's `confirmed` to `true` (and fill in `rune.id` for the Rune).

## Preview a state

Add `?preview=` with `unlock`, `awaiting_reservation`, `reserved`, `launched`, `live`, `zero` or `stale`. The page labels itself as a preview.

## Run

`npm install`, then `npm run dev`. Needs Node 22.
