# Capital-efficiency launch radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/sswi6484/token-radar-5/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/sswi6484/token-radar-5/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun bounty
[token-radar-01](https://make.fun/bounty/token-radar-01) ("Build the best token
launch radar", $1,325, 10 places). It reads the sealed DefiLlama snapshot,
boards every protocol that records no token and is not a wrapped, staked,
bridged or exchange product, and ranks them by an efficiency-adjusted implied
launch value, each with a concrete farm plan.

## The model — and the declared fallback

The intended model is **capital efficiency**: rank pre-token protocols by
annualized fees produced per TVL dollar, blended with absolute scale. The
sealed snapshot, however, carries exactly ten fields per protocol (`slug`,
`name`, `category`, `chains`, `tvl_usd`, `change_7d`, `mcap_usd`, `listed_at`,
`gecko_id`, `symbol`) and **no fee or revenue field at all — fee-data coverage
is 0/758**. Inventing fees would be fabrication, so the documented fallback
runs instead and the dashboard says so on its face:

- **Efficiency score (0–100)** = 35% inflow (7-day TVL change, −10%→0,
  +20%→1) + 30% scale (log₁₀ TVL) + 20% chain spread (log₂(1+chains), capped
  at 12) + 15% durability (days tracked, capped at 3 years).
- **Implied value** = $16M × (TVL/$100M)^0.62 × (0.35 + score/55). The 0.62
  exponent stops a giant stagnant pool burying a smaller compounding one.
- **Tier A** rows report a 7-day change and rank by implied value. **Tier B**
  rows report none ("unmeasured inflow"): flagged in the UI, ranked after
  every Tier A row by TVL then chain spread, implied value capped at the last
  Tier A row so rank order stays honest.

## Exclusion rules (in order)

1. Records a token (`gecko_id` or `symbol` present) — launch already happened.
2. Category Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking /
   Restaked BTC / CEX — wrapped, staked, bridged or exchange product.
3. Name carries the whole word wrapped / staked / staking.
4. Name ends in a version marker (V2, v3, 2.0 …).
5. Name begins with an exchange name (Binance, Coinbase, Bybit, Kraken,
   Bitget, OKX, Bitfinex, Gemini).

Everything surviving is boarded, watchlist or not: the $50M floor is a floor,
never a ceiling. "Records no token" is DefiLlama's record, not proof that no
token exists. No points program or airdrop is claimed for any row — the
snapshot records none — so every farm plan starts by verifying what exists,
and states its cost and time.

## Run it

Node 22, standard library only, no network, deterministic:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
# then open out/dashboard/index.html via any static file server rooted at out/
```

`main.ts` writes `board.json` and `data.js`, copies `dashboard/` and
`screenshots/` into the output, and writes `dossier.json` via `buildDossier`
from the vendored `vendor/makefun-board.ts` (byte-for-byte from the kit).

## Layout

- `main.ts` — entrypoint and gate self-checks
- `lib/model.ts` — exclusion rules, efficiency score, implied value, farm plans
- `dashboard/` — static page (search, category/tier filters, sorting, detail view)
- `screenshots/` — board, detail view, filtered view (1440×900)
- `vendor/makefun-board.ts` — kit library, unmodified

MIT licensed. Implied values are this radar's own claim, not a prediction
that any token will launch, and not financial advice.
