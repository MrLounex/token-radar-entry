# Token Launch Radar

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/MrLounex/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/MrLounex/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Which protocols that record no token would be worth the most if they launched one —
and what should a small wallet actually do to farm each of them? This entry reads the
sealed DefiLlama snapshot, ranks the pre-token universe by an implied launch value
calibrated on the live tokens in the same snapshot, and hands in an offline dashboard
(board, per-protocol detail, filters, live-token comparables, calibration table) plus a
six-step farm plan with costs and time for every row.

## Universe

The board is every watchlist slug (the floor, never a ceiling) plus every protocol
below the $50M floor that passes the same screen the house applied above it: records
no token (`mcap_usd`, `gecko_id`, `symbol` all null), category is not Bridge, Canonical
Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX, no version marker in the
name, no whole word wrapped/staked/staking, and no exchange-name prefix. Above-floor
protocols the house left off the watchlist stay off — the screen that removed them (a
parent protocol DefiLlama records) is not in the snapshot's ten fields, so re-adding
them would rank other protocols' products. Protocols whose token already trades are
never ranked; they calibrate the model and appear in the dashboard's comparables view.

## Ranking methodology (`comps-radar-2`)

No hardcoded names and no outside data. For each category, the multiple is calibrated
from live-token comparables in the same snapshot:

- ratio = `mcap_usd / tvl_usd` for live protocols in the category (wrapped/staked/bridge/CEX
  categories excluded — they price a parent token, not a launch), winsorized to [0.01, 2.5];
- category median shrunk toward the global median in log space with weight `n/(n+6)`,
  clamped to [0.03, 1.20]. One wild comparable barely moves a category; fifteen move it a lot.

Then, per protocol:

```
implied = TVL × category_multiple
        × (1 + 0.40 × clamp(change_7d, −40, 60) / 100)     momentum, damped
        × (0.70 + 0.30 × (1 − exp(−age_days / 540)))        maturity, saturating
        × min(1.12, 1 + 0.03 × log2(chain_count))           distribution breadth
```

Unknown age counts as 270 days and unreported growth as flat; both widen an explicit
uncertainty band and lower a confidence grade (A/B/C) instead of pretending to
knowledge. A separate 0–100 farm-priority signal (value density, momentum, low
dilution, open pre-token window, breadth) answers "where is farming least crowded" —
deliberately not the same question as rank. The dashboard recomputes every row's
implied value in the page and checks it against `board.json`.

Farm plans are derived from each protocol's own record: a category playbook (curator
vault, lending supply/borrow, DEX stable pool, perps hedge, RWA mint, …), the cheapest
sensible chain the protocol already runs on, capital sized by TVL tier ($60–$300), a
weekly cadence across at least four weeks, a hold period by age (30–60 days), a
category-specific risk step, and claim safety. Every step states cost and time.

## Run

Node 22+, standard library only, no network:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

This writes `out/board.json` (ranked rows with implied value, band, signal and farm
steps), `out/data.js`, copies `dashboard/` and `screenshots/` into `out/`, and writes
`out/dossier.json` with `buildDossier` from `vendor/makefun-board.ts`. Two runs on the
same snapshot produce identical bytes. Open `out/dashboard/index.html` in a browser —
it renders fully offline. `board.json`, `data.js` and `dossier.json` at the repo root
are the same outputs from the sealed snapshot, kept for inspection.

## Structure

- `main.ts` — entry point: snapshot in, board + dashboard data + dossier out
- `lib/model.ts` — screen, comparables calibration, scoring, farm plans, gate self-check
- `vendor/makefun-board.ts` — make.fun dossier library (unmodified)
- `dashboard/` — `index.html`, `app.css`, `app.js` (no network, no framework)
- `screenshots/` — board, detail view, filtered view (1280×800)
- `board.json` / `data.js` / `dossier.json` — generated outputs for the sealed snapshot

An implied value is this entry's estimate of what a token would be worth if the
protocol's record stayed as it is — not a price, and not a prediction that a token
will launch. "Records no token" is what the snapshot says, not proof none exists.

MIT licensed.
