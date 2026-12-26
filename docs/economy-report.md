# Ironline Tycoon economy pacing report

This report measures how long three player types take to reach each district on the **live** economy, then proposes a replacement number set. Game source was left unchanged so the UI/map work on PR #2 can land separately. The proposed values live only here and in [`tools/sim/recommended.json`](../tools/sim/recommended.json).

Re-run the model with:

```bash
node --experimental-strip-types tools/sim/run.ts
node --experimental-strip-types tools/sim/run.ts --overlay tools/sim/recommended.json
```

## What was simulated

The simulator uses the live formulas in `src/economy/math.ts` and the live tables in `src/data/gameData.ts`, `src/core/SaveStore.ts`, `src/game/GameEngine.ts`, and `src/monetization/catalog.ts`.

| Rule | Live value used |
|---|---|
| Starter cash | `$25` |
| First track | Oakridge `oak_t0` at level 1, already auto-dispatching |
| District prices | Redrock `$150K`, Alpine `$25M`, Neo-Tokyo `$5B` |
| Track income | `baseIncomePerTrip × level × milestone × trains × region mult × factories × managers × boosts` |
| Offline | 75% efficiency, 8 hour free cap |
| Rewarded ads | 2× for 4 hours (cap 6/day), double offline, 3× surge for 3 minutes |
| Prestige | `$1M` run cash for the first IPO share; districts reset on IPO |

Player profiles:

- **Active:** 90 minutes at launch, then four 20-minute sessions a day. Taps often. No ads.
- **Casual:** 12 minutes at launch, then three check-ins a day of about 10 minutes. Collects offline cash. No ads.
- **Ad-watcher:** same check-ins as Casual, plus every rewarded placement.

Dead zones are waits **during a session** when nothing is affordable: more than 60 seconds in the first 10 minutes of play, or more than 10 minutes later. Offline gaps are not counted as dead zones.

Targets used for a strong idle curve:

- First upgrade in under 10 seconds
- A meaningful buy or unlock about every 15–30 seconds in the first 10 minutes
- Second district (Redrock) in about 20–40 minutes for an active player
- Last district (Neo-Tokyo) in about 3–7 days

## Live findings

The live curve is far too fast. Starter cash already covers the first `$18` upgrade, so the first buy is instant. After that, cheap track levels, large contract payouts, tap cash, and district multipliers of `25× / 650× / 18,000×` push income up faster than costs.

| Milestone | Active | Casual | Ad-watcher | Target |
|---|---:|---:|---:|---|
| First upgrade | 0s | 0s | 0s | under 10s |
| Clara hired | 37s | 1.8m | 1.6m | first manager in a few minutes |
| Millbrook unlocked | 29s | 1.6m | 1.4m | early second track |
| Sawmill unlocked | 16s | 46s | 42s | early factory |
| Redrock | **40s** | **74s** | **54s** | 20–40 min |
| Alpine | **77s** | **4.1m** | **2.6m** | after Redrock, still day 1 |
| Neo-Tokyo | **3.5m** | **7.4m** | **5.1m** | 3–7 days |
| First IPO | 3.5m | 7.5m | 5.2m | after the empire is built |

![Live milestone times](economy-charts/live-milestones.svg)

![Live cash per second](economy-charts/live-cps.svg)

Other live problems:

- **No session dead zones**, because something cheap is almost always affordable. The first 10 minutes are a blur of buys, not a 15–30 second choice rhythm. Median gap between purchases is 1.2s active and 3.5s casual, which is just the buy delay.
- **Docs and data disagree.** `docs/ECONOMY_MODEL.md` still talks about Redrock at `$75K` in 4–6 minutes and Neo-Tokyo at `$12B`. The locked GDD and `gameData.ts` use `$150K / $25M / $5B`. Even the GDD’s “Day 1–2 / Week 2–3” pacing is much slower than the live numbers.
- **Day-1 daily cash** pays `180 × cash/sec` and can be claimed on first launch, which dumps a few minutes of income into a `$15–$180` early shop.
- **Contracts** pay `35–180 × cash/sec`. During a Golden Express or overdrive spike, one claim can skip a district gate.
- **Tap cash** pays about `1.2 × cash/sec` per tap, and double that in overdrive. An active tapper roughly doubles income.
- **2× for 4 hours, six times a day**, can cover a full day. Combined with double offline, an ad-watcher barely plays a different game from a casual player on the live curve because both finish in minutes.
- **IPO at `$1M`** arrives in minutes. Prestige resets districts, so a player who floats early has to reopen Redrock, Alpine, and Neo-Tokyo.

The live game does **not** have long “nothing to buy” waits. The pacing failure is the opposite: every district arrives before the player has time to care about the previous one.

## Recommended pacing

With the overlay in `tools/sim/recommended.json`:

| Milestone | Active | Casual | Ad-watcher | Target |
|---|---:|---:|---:|---|
| First upgrade | 0s | 0s | 0s | under 10s |
| Clara hired | 1.6m | 4.1m | 1.7m | first manager in a few minutes |
| Millbrook unlocked | 3.1m | 5.6m | 1.5m | early second track |
| Sawmill unlocked | 68s | 2.3m | 45s | early factory |
| Redrock | **20.1m** | 8.0h | 10.5m | 20–40 min active |
| Alpine | 6.0h | 1.0d | 8.0h | later day 1 / day 2 |
| Neo-Tokyo | **3.25d** | **4.00d** | 1.67d | 3–7 days |
| First IPO | 3.25d | 4.00d | 1.67d | after Neo-Tokyo |

![Recommended milestone times](economy-charts/recommended-milestones.svg)

![Recommended cash per second](economy-charts/recommended-cps.svg)

Active Redrock at 20.1 minutes and Neo-Tokyo at 3.25 days sit inside the requested bands. Casual Neo-Tokyo at 4.00 days also sits inside 3–7 days. Casual Redrock lands on the first return visit at 8 hours, which is the right shape for a player who only opens the game for 12 minutes at launch.

Ad-watcher still reaches Neo-Tokyo in 1.67 days. That is the intended reward for watching ads, but it is faster than the 3-day floor. If ads should stay inside the same 3–7 day window, shorten the 2× boost further or pay double-offline at 1.5× instead of 2×.

Remaining gap: the first 10 minutes still offer a buy more often than every 15–30 seconds (median 7.7s active, 11.4s casual). The recommended curve removes the instant district rush. A later pass can lift early Oakridge costs a little more if the shop should feel less clicky. No session dead zone longer than 60 seconds early or 10 minutes later showed up on the recommended run.

## Concrete number changes

Apply these in `gameData.ts`, daily/contract tables, manager rank cost, offline efficiency, and the rewarded-ad catalog. Full per-id values are in `tools/sim/recommended.json`.

### Districts

| District | Live unlock | Recommended unlock | Live income mult | Recommended mult |
|---|---:|---:|---:|---:|
| Oakridge | `$0` | `$0` | `1×` | `1×` |
| Redrock | `$150,000` | `$4,800,000` | `25×` | `2.2×` |
| Alpine | `$25,000,000` | `$1,400,000,000` | `650×` | `5.5×` |
| Neo-Tokyo | `$5,000,000,000` | `$2,400,000,000,000` | `18,000×` | `12×` |

The live district prices look large, but live income reaches them in minutes. The recommended prices only work together with the lower multipliers and steeper upgrade curves.

### Starter line and upgrade curve

| Knob | Live | Recommended |
|---|---:|---:|
| Starter cash | `$25` | `$28` |
| `oak_t0` base cost | `$15` | `$18` |
| `oak_t0` growth | `1.14` | `1.322` |
| `oak_t0` trip income | `12` | `2` |
| `oak_t0` speed | `0.28` | `0.26` |
| Oakridge track growth | `1.14–1.16` | `1.308–1.326` |
| Later track growth | `1.15–1.19` | `1.318–1.346` |
| Clara hire | `$250` | `$2,400` |
| Manager rank cost growth | `2.4×` | `2.05×` |
| IPO threshold | `$1,000,000` | `$80,000,000` |
| Offline efficiency | `0.75` | `0.55` |

Oakridge trip income has to fall because live level, train, and milestone scaling already multiply a `$12` trip into thousands of cash per second within a minute.

### Factories, contracts, dailies, ads

- Oakridge factory unlocks move to `$1,400 / $18,000 / $280,000`, with smaller per-level bonuses (`+8% / +10% / +10%`) so factories stay useful without replacing track upgrades.
- Contract cash multipliers drop from `35–180×` cash/sec to `5–14×`, and several targets rise so the first claims are not instant district skips.
- Day-1 daily cash drops from `180s` of income to `35s`. Later days stay helpful without replacing a play session.
- 2× rewarded boost drops from **4 hours** to **10 minutes**, daily cap 6 → 4. Instant surge drops from 3 minutes to 75 seconds, daily cap 8 → 3. Double offline stays 2×.

### Engine notes that numbers alone cannot fix

These live in `GameEngine.ts` and should be changed in a later gameplay PR, not in this one:

1. Pay contract cash from unboosted cash/sec so a Golden Express cannot multiply a claim.
2. Tick the 2× boost timer while the player is offline. Today the leftover boost is still on the save when they return, so offline cash can be paid at 2× and then doubled again by the offline ad.
3. Soften tap cash. `1.2 × cash/sec` per tap is a second income stream, not a small bonus.

## How to read the recommended curve

An active player still buys the first Oakridge upgrade immediately, hires Clara in about two minutes, and opens Redrock around the 20-minute mark. Alpine is a same-day goal. Neo-Tokyo is a multi-day goal. A casual player who checks in three times a day still sees a new district on later visits and reaches Neo-Tokyo on day 4. An ad-watcher gets there sooner, which is the point of the rewarded placements, but the live 4-hour 2× boost should not come back or the 3–7 day last-district target disappears again.
