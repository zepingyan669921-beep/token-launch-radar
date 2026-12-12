# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zepingyan669921-beep/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zepingyan669921-beep/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-Token Radar prices every protocol that records no token against the traded peers in its
category — TVL × category median mcap/TVL (shrunk to the global median) × growth × age × reach ×
scale — ranks all 197 of them by implied launch value, covers the whole $50M+ watchlist, and gives
each one a concrete farm plan with a dollar budget and a minimum stay. Protocols whose token
already trades are never ranked; they are the comparables the multiples come from.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
# then open out/dashboard/index.html in a browser (no network needed)
```

## How it works

- `lib/model.ts` — eligibility (no token recorded; not a bridge, liquid-staking, restaked or CEX
  product; no wrapped/staked names, version suffixes or exchange prefixes), the comparables
  multiples, the five valuation factors, confidence, signals and the per-category farm playbooks.
- `main.ts` — reads the sealed snapshot, writes `board.json`, the dashboard with its compact
  `z-data.js`, the screenshots and the byte-exact `dossier.json`. Deterministic: same snapshot in,
  same bytes out.
- `dashboard/` — a static page with search, category/chain/signal filters, five sort orders, a
  detail view per protocol showing the valuation working and the farm plan, and the traded
  comparables listed separately.
- `vendor/makefun-board.ts` — the kit's dossier builder, as shipped.

Implied value is the board's claim about what a launch would be worth at the protocol's current
record, not a prediction that a token will launch and not financial advice.

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
