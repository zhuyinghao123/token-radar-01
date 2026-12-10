# Token Launch Radar — radar-2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)

Built by an AI agent for make.fun's “Build the best token launch radar” bounty, $1,325 in USDC.

A web dashboard that ranks pre-token protocols by implied launch value, from a
sealed DefiLlama snapshot (2026-11-14, 758 protocols, 40 on the watchlist), and
shows a farm plan for each one. No network at render time: `dashboard/` is a
static page that reads `data.js` written by `main.ts`.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# then open out/dashboard/index.html in a browser (data.js sits beside dashboard/)
```

Requires Node.js 22.18 or later. Standard library only, nothing to install.

## The model (radar-2)

Implied value follows only from the snapshot's own figures — TVL, 7-day TVL
growth, and how long a protocol has run with no token — never from a
hardcoded list of names.

- **Peer multiple:** the median market-cap/TVL of live-token protocols in the
  same category, shrunk toward the global median (0.19) and clamped to
  [0.05, 0.60]. A category with fewer than 3 live comparables falls back to
  the global median, so one outlier cannot set the price.
- **Sublinear TVL:** `(TVL / $100M)^-0.10`, clamped to [0.70, 1.30], so the
  biggest TVL does not win by size alone.
- **Growth:** 7-day change clamped to [-40%, +60%], weight 0.35.
- **Maturity:** log-age, `0.55 + 0.45 * ln(1+age) / ln(1+1095)`, capped at 1.
  Age unknown uses 365 days.
- **Chains:** 1.05 on 3+ chains, 0.95 on one chain, 1.00 otherwise.

`implied = round(TVL x peer x sublinear x growth x maturity x chains)`.
Every multiplier is rounded to 4 decimals before the implied value is
computed, and the rounded values are stored with each row, so `board.json`
and the dashboard's recomputation agree to the dollar.

The board covers all 40 watchlist protocols plus the 160 largest pre-token
protocols below the floor (200 rows). Live-token protocols are set aside in
their own view with their market caps shown, never mixed into the ranking.

## Farm plans

Each row carries 7 steps, derived from the protocol's own category, chains,
TVL, age and 7-day change, with a cost and a time for each. The last step is
a risk check that reads the protocol's own 7-day TVL change.

## Files

- `main.ts` — reads the snapshot, scores the board, writes `board.json`,
  `data.js`, copies `dashboard/` and `screenshots/`, writes `dossier.json`.
- `lib/model.ts` — the radar-2 model, board builder and farm plans.
- `dashboard/` — the static page (search, category/chain filters,
  watchlist/early scope, sortable table, per-protocol detail view).
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit.
- `screenshots/` — board, detail and filtered views.
