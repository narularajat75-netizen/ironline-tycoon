# Economy pacing simulator

Headless progression model for Ironline Tycoon. It reads live costs, income, managers, offline rules, and rewarded-ad boosts from `src/` and does not change game files.

## Run

```bash
node --experimental-strip-types tools/sim/run.ts
node --experimental-strip-types tools/sim/run.ts --overlay tools/sim/recommended.json
```

Results and SVG charts land in `tools/sim/output/`.

## Profiles

- **Active:** 90-minute first sitting, then four 20-minute sessions a day. Taps often. No ads.
- **Casual:** 12-minute first sitting, then three ~10-minute check-ins a day. Collects offline earnings. No ads.
- **Ad-watcher:** same cadence as Casual, plus 2× boost, double offline, and instant surge.

The simulator buys the best affordable income upgrade, saves toward the next district when that unlock is close, claims dailies and contracts, and waits to IPO until Neo-Tokyo is open so district times stay comparable.

Recommended number changes live in `tools/sim/recommended.json` and `docs/economy-report.md`.
