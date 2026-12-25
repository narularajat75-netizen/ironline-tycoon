# Ironline Tycoon: Rail Empire — Economy Model & Mathematical Specification

> **Owner:** `@economy-balancer`  
> **Implementation:** [`src/economy/math.ts`](file:///home/antigravity/rail-empire/src/economy/math.ts) (pure TypeScript, zero dependency on `src/data/gameData.ts`)  
> **Unit Tests:** [`tests/economyMath.test.ts`](file:///home/antigravity/rail-empire/tests/economyMath.test.ts)  
> **Last Updated:** 2026-12-25

---

## 1. Core Design Goals & Unit Conventions

1. **Zero Dead-Zones in the First 5 Minutes:** Guaranteed instant-gratification beats at **5s**, **20s**, **60s**, and **3m**.
2. **O(1) Closed-Form Bulk Upgrades:** Every `x1` / `x10` / `x100` / `MAX` cost calculation executes in constant time using geometric series — **zero loops**, zero frame drops even at level `10,000+`.
3. **Pure & Decoupled:** [`math.ts`](file:///home/antigravity/rail-empire/src/economy/math.ts) imports only type contracts from [`src/core/types.ts`](file:///home/antigravity/rail-empire/src/core/types.ts). All data definitions and state objects are passed as arguments.
4. **Unit Convention:** Every `*Pct` parameter (`discountPct`, `factoryBonusPct`, `managerValuePct`, `managerSpeedPct`) is a **decimal fraction**, matching `ActiveEvent.upgradeDiscount` in `types.ts`:
   - `0.15` = `+15%` (or `15%` discount)
   - `0.40` = `40%` discount
   - `1.00` = `+100%` (`×2.0` multiplier)
5. **Defensive Numerical Integrity:** Every exported function guards against `NaN`, `±Infinity`, negative cash, negative elapsed time, zero/negative growth rates (`growth === 1` and `growth <= 0`), and `Number.MAX_VALUE` overflow.

---

## 2. First 5 Minutes Pacing Curve (Zero Dead-Zones)

Reference baseline for **Oakridge Valley — Track 1** (`baseCost = $15`, `costGrowth = 1.12`, `baseIncomePerTrip = $4`, `baseSpeed = 0.40` lengths/s, starter cash `$20`):

| Beat | Target Milestone | Track 1 State | Fleet Trains | Cash / Sec (baseline) | Next Action Payoff |
|---|---|---|---:|---:|---|
| **0s** | First tap & visual train departure | Lv 1 | 1 | `$1.60/s` (manual/overdrive `$2.56/s`) | Instant steam chug + `$4` pop |
| **5s** | First upgrade purchased (`$17`) | Lv 2 | 1 | `$3.60/s` | Immediate speed boost (`1.12×`) |
| **20s** | **2nd visible train spawns** (`Lv 5`) | Lv 5–10 | 2–3 | `$20.6–$67.9/s` | Double/triple trains racing onscreen |
| **60s** | Track 2 unlocked + Lv 25 milestone (`1.5×`) | Lv 25+ | 4 | `$379/s+` | First Factory + first Auto-Dispatch manager |
| **3m** | All 4 Oakridge tracks active + Surge event | Lv 50+ | 6+ | `$1.6K–$6K/s` | Redrock Canyon unlock clearly in sight |
| **8–15m** | Region 2 (Redrock) scaling + first IPO preview | Mixed | 20–40 total | `$50K–$250K/s` | Reaching `$1M` run cash unlocks first IPO share |

---

## 3. Closed-Form Bulk Upgrade Math (`O(1)`, Zero Loops)

### 3.1 Forward Cost: `calcBulkCost(baseCost, growth, currentLevel, count, discountPct)`

For buying `n` consecutive levels starting at `currentLevel = L` with clamped discount `d ∈ [0, 0.75]` and discounted base cost `c_0 = baseCost * (1 - d)`:

- **When `|growth - 1| < 1e-12` (or invalid `growth <= 0`):**
  $$C(L, n) = \left\lceil c_0 \cdot n - 10^{-9} \right\rceil$$
- **When `growth ≠ 1`:**
  $$C(L, n) = \left\lceil c_0 \cdot g^L \cdot \frac{g^n - 1}{g - 1} - 10^{-9} \right\rceil$$
  For near-unit growth rates (`|g - 1| < 1e-4`), the numerator switches to $\operatorname{expm1}(n \cdot \operatorname{log1p}(g - 1))$ to eliminate catastrophic cancellation. For standard tycoon growth rates (`1.07–1.25`), `Math.pow(g, n) - 1` avoids `log1p` amplification drift at high levels and matches naive iterative summation exactly.

The `-1e-9` epsilon ensures exact mathematical integers (e.g., `100.00000000000001`) do not round up by `$1`.

### 3.2 Inverse Affordability: `calcMaxAffordable(baseCost, growth, currentLevel, cash, discountPct)`

Let `startCost = c_0 * g^L` and `arg = (cash * (g - 1)) / startCost + 1`:

- **When `|growth - 1| < 1e-12`:**
  $$n_{\max} = \min\left(10^6, \left\lfloor \frac{\text{cash}}{c_0} \right\rfloor\right)$$
- **When `growth > 1`:**
  $$n_{\max} = \left\lfloor \frac{\ln(\text{arg})}{\operatorname{log1p}(g - 1)} \right\rfloor$$
- **Overflow-safe Log-Space Fallback (for huge `cash`, e.g. `1e308`):**
  $$n_{\max} = \left\lfloor \frac{\ln(\text{cash}) + \ln(g - 1) - \ln(c_0) - L \cdot \operatorname{log1p}(g - 1)}{\operatorname{log1p}(g - 1)} \right\rfloor$$
- **Single-step O(1) Rounding Reconciliation:** Verifies `n_max` against `calcBulkCost`'s `ceil()` rounding with at most one `if / else if` check (no loop).

### 3.3 Upgrade Quote UX: `calcUpgradeQuote(..., mode: BulkMode)`

- Modes: `1 | 10 | 100 | 'MAX'`.
- When `mode === 'MAX'` and `count === 0` (player cannot afford even 1 level), returns `{ count: 1, totalCost: costOfOne, affordable: false }` so disabled UI buttons always show the next real price instead of `$0`.

---

## 4. Track Income, Speed & Visible Fleet Scaling

### 4.1 Trip Payout: `calcTrackIncomePerTrip(...)`

$$\text{TripIncome} = B \cdot \left(L \cdot M_{\text{lvl}}(L)\right) \cdot T \cdot M_{\text{region}} \cdot (1 + F) \cdot (1 + V_{\text{mgr}}) \cdot M_{\text{prestige}} \cdot M_{\text{event}} \cdot M_{\text{boost}} \cdot M_{\text{vip}}$$

Where:
- `B`: `baseIncomePerTrip`
- `L`: Track level (`0` returns `$0`)
- `M_lvl(L)`: Milestone power-spike multiplier:
  - Lv `1–24`: `1.0×`
  - Lv `25–49`: `1.5×`
  - Lv `50–99`: `2.0×`
  - Lv `100–149`: `3.0×`
  - Lv `150–199`: `4.0×`
  - Lv `200+`: `+1.0×` every 50 levels (capped at `20×`)
- `T`: Active visible train count on the track (`1..25`)
- `M_region`: Region multiplier (`baseIncomeMultiplier`)
- `F`: Sum of unlocked regional factory cargo bonuses (`decimal fraction`)
- `V_mgr`: Sum of active regional + global `cargo_value` manager bonuses (`decimal fraction`)
- `M_prestige`: Output of `calcPrestigeMultiplier(prestigeShares)`
- `M_event`: Active event multiplier (`0..10`, defaults to `1` if invalid/NaN)
- `M_boost`: Active rewarded ad/boost multiplier (`2.0×` when active, clamped `0..10`, invalid defaults to `1`)
- `M_vip`: `2.0×` when VIP Rail Pass is active, else `1.0×`

> [!IMPORTANT]
> **`trainCount` is already factored into `calcTrackIncomePerTrip`.** To compute steady-state `cash / sec`, multiply `calcTrackIncomePerTrip(...) * calcTrackSpeed(...)` directly — **do not** multiply by `trainCount` a second time.

### 4.2 Track Speed: `calcTrackSpeed(baseSpeed, level, managerSpeedPct, overdriveActive)`

$$\text{Speed} = \min\left(4.0,\; \text{baseSpeed} \cdot \left(1 + \min(1.5, 0.18 \cdot \ln(L))\right) \cdot \left(1 + \min(5.0, S_{\text{mgr}})\right) \cdot M_{\text{od}}\right)$$

- `M_od`: `1.6×` during manual tap / steam overdrive, else `1.0×`.
- **Hard ceiling:** `4.0` track lengths/sec guarantees trains remain crisp and readable at 60–120 FPS with zero visual tunneling.
- Sample level speed factors: Lv 1 `1.00×`, Lv 5 `1.29×`, Lv 10 `1.41×`, Lv 25 `1.57×`, Lv 50 `1.70×`, Lv 100 `1.83×`, Lv 500 `2.12×`.

### 4.3 Visible Trains per Track: `calcTrainsForLevel(level)`

Starts at **1 train** and adds a new visible locomotive at exact thresholds, capped at **25 trains/track** (so 16 tracks visually sustain `100–400` active locomotives cleanly):

| Trains | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Min Level** | 1 | 5 | 10 | 20 | 35 | 50 | 75 | 100 | 125 | 150 | 175 | 200 | 230 |

| Trains | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 (MAX) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Min Level** | 260 | 290 | 325 | 360 | 400 | 440 | 480 | 525 | 575 | 625 | 675 | 750 |

Lookup uses binary search over `TRAIN_MILESTONE_LEVELS` (`<= 5` comparisons, zero allocations).

---

## 5. Region Unlock Gates (4 Regions) & Recommended Curve

| # | Region ID | Locomotive Class | Unlock Cost | Income Mult (`M_region`) | Typical Track `costGrowth` | Target First Reach |
|---:|---|---|---:|---:|---:|---|
| 1 | `oakridge` | `steam` | `$0` (Starter) | `1×` | `1.12 – 1.13` | `0s` |
| 2 | `redrock` | `diesel` | `$75K` | `15×` | `1.13 – 1.14` | `~4–6 min` |
| 3 | `alpine` | `electric` | `$25M` | `250×` | `1.14 – 1.15` | `~18–25 min` (or post-IPO #1) |
| 4 | `neotokyo` | `maglev` | `$12B` | `5,000×` | `1.15 – 1.16` | Post-IPO #2+ |

Factory synergy recommendation (2 factories per region, `8` total):
- **Base bonus per level:** `+0.10` to `+0.25` (`+10%` to `+25%` additive cargo value per level).
- **Cost growth:** `1.22 – 1.28` (steeper than tracks so upgrading factories creates periodic high-impact choices vs dumping everything into Track 1).

---

## 6. The 12 Managers (Role Balancing Matrix)

All 12 managers map to the 6 `ManagerRole` types in `types.ts`:

| Role | Count | Scope | Recommended `bonusPerRank` | Max Rank | Stacking Cap / Behavior |
|---|---:|---|---:|---:|---|
| `auto_dispatch` | 4 | 1 per Region | `1` (unlocks auto) | 1 | Eliminates manual tap requirement for that region |
| `speed_boost` | 2 | Regional / Global | `0.12 – 0.15` (`+12–15%`) | 5 | Capped at `+5.0` (`+500%`) |
| `cargo_value` | 2 | Regional / Global | `0.25 – 0.35` (`+25–35%`) | 5 | Additive within `managerValuePct` |
| `upgrade_discount` | 2 | Regional / Global | `0.03 – 0.05` (`3–5%` off) | 5 | Combined w/ event dip, hard-capped at `0.75` (`75%` off) |
| `offline_cap` | 1 | Global | `2` (`+2h`/rank) | 5 | Hard-capped at `+48h` extra |
| `surge_chance` | 1 | Global | `0.04` (`+4%`/rank) | 5 | Hard-capped at `+0.50` (`+50%`) |

---

## 7. Dynamic Market Events (Counter-Cyclical Gameplay)

| Event Type | `incomeMultiplier` | `upgradeDiscount` | Typical Duration | Strategic Hook |
|---|---:|---:|---:|---|
| `none` | `1.00×` | `0.00` | — | Steady-state baseline |
| `surge` | `2.50× – 4.00×` | `0.00` | `25 – 45s` | Pop overdrive + 2× boost for huge cash spike |
| `dip` | `0.65×` | `0.25 – 0.40` | `30 – 45s` | **Buy-discount opportunity!** Hold cash briefly, bulk-buy `x10`/`MAX` cheaply |
| `golden_express` | `5.00×` | `0.00` | `15 – 20s` | Rare high-juice bonus train event |

Combined discount (`managers + event`) is strictly clamped to **`MAX_DISCOUNT_PCT = 0.75`** so upgrades can never become free or yield negative prices.

---

## 8. IPO / Rail Baron Prestige Formula

### 8.1 Earning Shares: `calcPendingIpoShares(runCash, currentShares, threshold)`

Default threshold: `DEFAULT_IPO_THRESHOLD = $1,000,000` (`1e6`).

$$\text{PendingShares} = \left\lfloor \sqrt{\frac{\max(0, \text{runCash})}{\text{threshold}}} \right\rfloor$$

**Why `runCash` does NOT subtract `currentShares`:**
In [`src/core/types.ts`](file:///home/antigravity/rail-empire/src/core/types.ts), `runCash` **resets to `0` on every IPO prestige**. Subtracting `currentShares` from a reset counter would create an insurmountable dead-zone wall right after the player's first IPO (e.g., earning `1` share grants `1.1×` speed, yet subtracting `1` would require `4×` more cash just to earn the next `1` share).

Instead, `floor(sqrt(runCash / threshold))` per run is **mathematically self-stabilizing**:
- If Run `k` has share count $s_k$ and earns $c \cdot M_{\text{prestige}}(s_k)$ cash, then new shares earned scale as $\Delta s \propto \sqrt{s_k}$.
- Solving $s_{k+1} - s_k = \alpha \sqrt{s_k}$ yields **quadratic growth** $s_k = O(k^2)$ across runs — never exponential runaway, and every single IPO feels immediately faster and rewarding!
- `currentShares` is validated and used as overflow protection so `currentShares + pendingShares <= Number.MAX_SAFE_INTEGER`.

Reference IPO cash requirements (per single run):

| Shares Earned | 1 | 3 | 5 | 10 | 25 | 50 | 100 |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`runCash` Needed** | `$1M` | `$9M` | `$25M` | `$100M` | `$625M` | `$2.5B` | `$10B` |

### 8.2 Prestige Multiplier: `calcPrestigeMultiplier(shares)`

$$M_{\text{prestige}}(s) = (1 + 0.10 \cdot s) \cdot M_{\text{milestone}}(s)$$

Each IPO share adds **+10% multiplicative** value, amplified by soft milestone tiers:

| Shares Owned | Tier Name | Milestone Mult | Example Total Mult |
|---:|---|---:|---:|
| `0` | Independent Line | `1.00×` | `1.00×` |
| `1` | First Float | `1.00×` | `1.10×` |
| `10` | Seed Series | `1.10×` | `2.20×` |
| `50` | Regional Merger | `1.25×` | `7.50×` |
| `100` | National Rail Syndicate | `1.50×` | `16.50×` |
| `500` | Continental Monopoly | `2.00×` | `102.00×` |
| `1,000` | Global Rail Baron | `2.50×` | `252.50×` |
| `10,000` | Orbital Freight Trust | `3.50×` | `3,503.50×` |

---

## 9. Offline Earnings (8h Free / 24h VIP)

`calcOfflineEarnings(cashPerSec, elapsedSec, vipActive, extraCapHours)` returns `{ cappedSec, maxCapSec, earned, wasCapped }`:

- **Base Cap:** `8 hours` (`28,800s`) free, `24 hours` (`86,400s`) VIP Rail Pass.
- **Manager Extra Cap:** Clamped to `[0, 48]` hours.
- **Offline Efficiency:** `0.75` (`75%` of active steady-state `cash / sec`, encouraging active play without punishing away time).
- **Anti-Exploit Clamps:**
  - `elapsedSec < 0` (device clock rollback) -> `cappedSec = 0, earned = 0, wasCapped = false`.
  - `elapsedSec = NaN` or `Infinity` (tampered clock header) -> `cappedSec = 0, earned = 0, wasCapped = false`.
  - `elapsedSec > maxCapSec` -> clamped strictly to `maxCapSec`, `wasCapped = true`.

---

## 10. Money Formatting Rules (`formatMoney`)

- Compact suffixes below `1e30`: `''`, `'K'`, `'M'`, `'B'`, `'T'`, `'Qa'`, `'Qi'`, `'Sx'`, `'Sp'`, `'Oc'`.
- Scientific notation at or above `1e30`: e.g. `$1.00e30`, `$2.45e42` (plus sign stripped for compact mobile HUD fit).
- Rollover guard: values like `999_999.9` promote cleanly to `$1.00M` rather than `$1000.0K`.
- Safety: `NaN` -> `'$0'`, `+Infinity` -> `'∞'`, `-Infinity` -> `'-∞'`, negatives formatted as `'-$1.25K'`.

---

## 11. Anti-Exploit & Safety Matrix

| Threat / Edge Case | Guard in `src/economy/math.ts` |
|---|---|
| `NaN` / `undefined` / `Infinity` inputs | Sanitized to safe non-negative floor or `Number.MAX_VALUE` ceiling |
| `discountPct > 1` or stacked past `100%` | Clamped to `[0, 0.75]` (`MAX_DISCOUNT_PCT`) |
| `growth === 1` or `growth <= 0` | Linear branch (`c0 * n`), zero division by zero |
| `elapsedSec < 0` or `elapsedSec = Infinity` | Clock-rollback / spoof returns `$0` offline payout |
| Runaway track speed at Lv 1,000+ | Log curve + hard cap `4.0` track lengths/sec |
| Massive `cash` (`1e300+`) in `MAX` buy | Log-space inverse formula + `MAX_BULK_COUNT = 1_000_000` |
| Over-spawning trains harming 60 FPS budget | Hard cap `25` trains per track (`400` max across 16 tracks) |
| Post-IPO dead-zone wall | Per-run `floor(sqrt(runCash / threshold))` with safe integer headroom cap |
