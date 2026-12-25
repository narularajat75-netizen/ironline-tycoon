# Ironline Tycoon: Rail Empire — Locked Game Design Document (GDD)

> **Status:** LOCKED — Pre-Production v1.0  
> **Owner:** `@game-designer`  
> **Authoritative Data Module:** [`src/data/gameData.ts`](../src/data/gameData.ts)  
> **Shared Type Contracts:** [`src/core/types.ts`](../src/core/types.ts)  
> **Visual Anchor:** [`docs/VISUAL_STYLE_GUIDE.md`](./VISUAL_STYLE_GUIDE.md)

---

## 1. High Concept & Pillars

**Ironline Tycoon: Rail Empire** is an ultra-addictive, **one-handed portrait (9:16)** single-player Train & Logistics Business Tycoon designed for instant dopamine, tactile feedback, and zero-lag mobile play at `60–120 FPS`.

### Core Design Pillars
1. **10-Second Hook:** No wall-of-text tutorials. The game opens directly onto Oakridge Valley with **Old Brass No. 4** chugging out of the sunlit timber depot hauling Timber & Grain. First delivery drops flying gold coins arching straight into the top Cash pill, and tapping anywhere on the rails fires wheel sparks, puffs, and **Overdrive** speed boosts.
2. **One-Handed Thumb-Zone Mastery:** Top HUD displays wealth & status; center 44–48% is the live interactive diorama; bottom 38–42% holds `x1 | x10 | x100 | MAX` bulk controls, compact upgrade cards, and the 6-tab bar (`Tracks | Factory | Crew | Goals | IPO | Shop`).
3. **Escalating Industrial Fantasy:** Progress from brass steam engines in rural meadows through roaring canyon diesels and high-voltage alpine bullets to neon plasma maglev corridors in Neo-Tokyo.
4. **Always One Meaningful Action Away:** Short 2–5 min Contracts, surging market events, fast manager automation (first Yardmaster within 2–3 minutes), and rewarding Rail Baron IPO prestige cycles.

---

## 2. First 10 Seconds & 30-Second Core Loop

### First 10-Second Onboarding Flow
| Time | Player Sees & Feels | Design Goal |
|---|---|---|
| `0.0s` | Live Oakridge diorama loads (`< 1.5s`). Track 0 (`Pinecrest Local`) is **already unlocked** with 1 train rolling out. | Zero friction, immediate life on screen. |
| `1.5s` | First tap on diorama sparks wheels, kicks Overdrive gauge, compresses steam puff VFX, triggers whistle/haptic pulse. | Establish tactile tap-to-boost verb without words. |
| `3.6s` | Old Brass No. 4 arrives: `+$12` floating text + flying Bezier coins arc into Cash pill (`1.0 → 1.14 → 1.0`). | Deliver instant reward feedback. |
| `6.0s` | First Track upgrade card (`$15` base) illuminates emerald green in thumb zone. | Guide player into first spend & growth spike. |
| `10.0s` | Player is actively bouncing between boosting rails and buying upgrades. | Hook locked. |

### 30-Second Core Loop
```mermaid
flowchart LR
    A["Dispatch Trains (Auto / Tap)"] --> B["Deliver Cargo & Flying Coins"]
    B --> C["Tap-to-Boost Overdrive"]
    C --> B
    B --> D["Upgrade Tracks, Trains & Factories"]
    D --> E["Hire Managers & Complete Contracts"]
    E --> F["Unlock Regions / Rail Baron IPO"]
    F --> A
```

---

## 3. World & Regions (4 Distinct Tiers)

All 4 regions contain **4 Tracks** (`slotIndex: 0..3`, 16 total) and **3 Factories** (12 total). **Only `oak_t0` (Oakridge Track 0) starts unlocked (`unlockCost: 0`).**

| # | Region ID | Name | Loco Class | Unlock Cost | Base Income Mult | Primary Cargo | Theme |
|---|---|---|---|---:|---:|---|---|
| 1 | `oakridge` | Oakridge Valley | `steam` | `$0` | `1×` | Timber & Grain | Sunlit morning meadow, timber depot, brass steam |
| 2 | `redrock` | Redrock Canyon | `diesel` | `$150,000` | `25×` | Iron Ore & Fuel | Golden-hour mesas, steel trestles, teal diesel |
| 3 | `alpine` | Alpine Express | `electric` | `$25,000,000` | `650×` | Precision Cryo & Tech | Glacial peaks, chalet station, cobalt bullet |
| 4 | `neotokyo` | Neo-Tokyo Megacity | `maglev` | `$5,000,000,000` | `18,000×` | Quantum Chips & Photonics | Twilight cyberpunk skyline, glass viaduct, maglev |

### 3.1 Tracks Roster (16 Total)

*Authoritative Trip Formula Anchor:* Base trip revenue before levels, factories, managers, events, boosts, and IPO shares is `track.baseIncomePerTrip * region.baseIncomeMultiplier`.

#### Oakridge Valley (`oakridge`, `steam`, `1×`)
| Slot | ID | Track Name | Loco Name | Unlock Cost | Base Cost | Growth | Base Trip | Speed | Cap |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|
| 0 | `oak_t0` | Pinecrest Local | Old Brass No. 4 | `$0` | `$15` | `1.14` | `12` | `0.28` | `8` |
| 1 | `oak_t1` | Millbrook Branch | Meadow Hopper | `$180` | `$140` | `1.15` | `48` | `0.34` | `16` |
| 2 | `oak_t2` | Timberline Loop | Ironbark 2-8-0 | `$1,800` | `$1,200` | `1.155` | `210` | `0.40` | `28` |
| 3 | `oak_t3` | Valley Trunk Line | Oakridge Sovereign | `$14,000` | `$9,500` | `1.16` | `950` | `0.46` | `48` |

#### Redrock Canyon (`redrock`, `diesel`, `25×`)
| Slot | ID | Track Name | Loco Name | Unlock Cost | Base Cost | Growth | Base Trip | Speed | Cap |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|
| 0 | `red_t0` | Copper Trestle Run | Dustrunner D-12 | `$25,000` | `$12,000` | `1.15` | `140` | `0.38` | `32` |
| 1 | `red_t1` | Mesa Switchback | Canyon Hauler | `$140,000` | `$95,000` | `1.155` | `480` | `0.43` | `56` |
| 2 | `red_t2` | Sunbaked Pipeline | Redrock Twin-V16 | `$950,000` | `$680,000` | `1.16` | `1,500` | `0.48` | `90` |
| 3 | `red_t3` | Gorge Express | Mojave Titan | `$6,500,000` | `$4,800,000` | `1.17` | `4,200` | `0.52` | `140` |

#### Alpine Express (`alpine`, `electric`, `650×`)
| Slot | ID | Track Name | Loco Name | Unlock Cost | Base Cost | Growth | Base Trip | Speed | Cap |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|
| 0 | `alp_t0` | Chalet Commuter | Edelweiss E-200 | `$3,500,000` | `$2,200,000` | `1.16` | `1,600` | `0.54` | `110` |
| 1 | `alp_t1` | Glacier Viaduct | Frostbolt AC | `$28,000,000` | `$18,000,000` | `1.165` | `5,200` | `0.59` | `175` |
| 2 | `alp_t2` | Matterhorn Tunnel | Nordic Arrow | `$185,000,000` | `$125,000,000` | `1.17` | `14,500` | `0.64` | `260` |
| 3 | `alp_t3` | Summit Bullet Line | Alpine Valkyrie | `$1,200,000,000` | `$850,000,000` | `1.18` | `36,000` | `0.70` | `380` |

#### Neo-Tokyo Megacity (`neotokyo`, `maglev`, `18,000×`)
| Slot | ID | Track Name | Loco Name | Unlock Cost | Base Cost | Growth | Base Trip | Speed | Cap |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|
| 0 | `neo_t0` | Harbor Skyrail | Pulse Pod M-01 | `$750,000,000` | `$450,000,000` | `1.17` | `18,000` | `0.72` | `320` |
| 1 | `neo_t1` | Shinjuku Loop | Neon Vector | `$5,200,000,000` | `$3,600,000,000` | `1.175` | `58,000` | `0.82` | `480` |
| 2 | `neo_t2` | Bayfront Tube | Hyperion Flux | `$42,000,000,000` | `$28,000,000,000` | `1.18` | `165,000` | `0.92` | `720` |
| 3 | `neo_t3` | Orbital Spire Line | Zero-G Sovereign | `$320,000,000,000` | `$210,000,000,000` | `1.19` | `420,000` | `1.05` | `1,050` |

### 3.2 Factories Roster (12 Total)

Each factory grants an **additive `%` cargo value bonus per level** to every track inside its region (`baseBonusPct` is stored in `src/data/gameData.ts` as a decimal fraction, e.g., `0.15` = `+15%`):
\[\text{RegionFactoryMult} = 1 + \sum_{f \in \text{region}} f.\text{level} \cdot f.\text{baseBonusPct}\]

| Region | ID | Factory Name | Cargo Type | Unlock Cost | Base Cost | Growth | Bonus / Lv |
|---|---|---|---|---:|---:|---:|---:|
| `oakridge` | `oak_sawmill` | Oakridge Sawmill | Timber | `$200` | `$120` | `1.42` | `+15%` |
| `oakridge` | `oak_grain_mill` | Valley Grain Mill | Grain | `$2,200` | `$1,100` | `1.45` | `+22%` |
| `oakridge` | `oak_foundry` | Ironline Foundry | Iron Castings | `$18,000` | `$9,000` | `1.48` | `+35%` |
| `redrock` | `red_smelter` | Mesa Ore Smelter | Refined Ore | `$90,000` | `$65,000` | `1.45` | `+25%` |
| `redrock` | `red_refinery` | Canyon Fuel Refinery | Diesel Fuel | `$650,000` | `$480,000` | `1.48` | `+35%` |
| `redrock` | `red_forge` | Copperbridge Forge | Alloy Rails | `$4,500,000` | `$3,600,000` | `1.50` | `+50%` |
| `alpine` | `alp_hydro` | Glacier Hydro Turbine | Clean Power | `$18,000,000` | `$12,000,000` | `1.46` | `+30%` |
| `alpine` | `alp_cryolab` | Summit Cryo Lab | Superconductors | `$135,000,000` | `$95,000,000` | `1.49` | `+45%` |
| `alpine` | `alp_optics` | Edelweiss Optics Plant | Precision Glass | `$980,000,000` | `$720,000,000` | `1.52` | `+60%` |
| `neotokyo` | `neo_fab` | Shibuya Quantum Fab | Quantum Chips | `$4,000,000,000` | `$2,800,000,000` | `1.48` | `+40%` |
| `neotokyo` | `neo_photonics` | Bayfront Photonics Array | Laser Arrays | `$32,000,000,000` | `$22,000,000,000` | `1.51` | `+55%` |
| `neotokyo` | `neo_fusion` | Kanto Fusion Core | Zero-Loss Flux | `$250,000,000,000` | `$180,000,000,000` | `1.54` | `+75%` |

---

## 4. Rail Managers (12 Total)

Players hire **Clara Vance** (`$250`) within the first **2–3 minutes** to unlock automated dispatch in Oakridge Valley. Subsequent managers reward region expansion and strategic global boosts across all 6 `ManagerRole` types.

| # | ID | Name | Title | Scope | Role | Bonus / Rank | Hire Cost | Max Rank |
|---:|---|---|---|---|---|---:|---:|---:|
| 1 | `mgr_clara` | Clara Vance | Oakridge Yardmaster | `oakridge` | `auto_dispatch` | `1` (auto) | `$250` | `5` |
| 2 | `mgr_hank` | Hank Mercer | Stoke Foreman | `oakridge` | `speed_boost` | `+12%` | `$1,800` | `10` |
| 3 | `mgr_marta` | Marta Lind | Timber Broker | `oakridge` | `cargo_value` | `+20%` | `$7,500` | `10` |
| 4 | `mgr_diego` | Diego Reyes | Mesa Dispatcher | `redrock` | `auto_dispatch` | `1` (auto) | `$85,000` | `5` |
| 5 | `mgr_tessa` | Tessa Boone | Diesel Turbine Tech | `redrock` | `speed_boost` | `+14%` | `$380,000` | `10` |
| 6 | `mgr_arjun` | Arjun Patel | Freight Economist | `global` | `upgrade_discount` | `-4%` | `$1,200,000` | `8` |
| 7 | `mgr_lukas` | Lukas Keller | Alpine Controller | `alpine` | `auto_dispatch` | `1` (auto) | `$16,000,000` | `5` |
| 8 | `mgr_nina` | Nina Berg | High-Voltage Director | `alpine` | `cargo_value` | `+25%` | `$72,000,000` | `10` |
| 9 | `mgr_omar` | Omar Haddad | Night Shift CFO | `global` | `offline_cap` | `+0.5h` | `$180,000,000` | `6` |
| 10 | `mgr_kenji` | Kenji Sato | Maglev Ops Lead | `neotokyo` | `auto_dispatch` | `1` (auto) | `$3,200,000,000` | `5` |
| 11 | `mgr_hana` | Hana Kuroda | Plasma Logistics Lead | `neotokyo` | `speed_boost` | `+16%` | `$18,000,000,000` | `10` |
| 12 | `mgr_zoe` | Zoe Chen | Market Strategist | `global` | `surge_chance` | `+8%` | `$65,000,000` | `10` |

*Design Notes:*
- `auto_dispatch` managers automatically dispatch unlocked tracks in their region upon rank 1; higher ranks trim dispatch turnaround cooldown.
- `offline_cap` (`Omar Haddad`) adds `+0.5h` extra offline accumulation cap per rank (`+3h` max at rank 6) on top of the locked `8 hrs` (free) / `24 hrs` (VIP) base caps.
- `upgrade_discount` (`Arjun Patel`) stacks safely with Market Dip discounts and is clamped inside the economy layer (`<= 60%` max combined discount) so upgrade costs never invert.

---

## 5. Retention & Meta-Progression Systems

### 5.1 Active Rotating Contracts (2–5 Minute Sessions)
8 contracts cycle continuously in the `Goals` tab, rewarding `rewardCashMult × current cash/sec` (subject to a starter minimum floor) plus hard-currency Gems.

| ID | Title | Metric | Target | Cash Mult (`× cash/sec`) | Gems |
|---|---|---|---:|---:|---:|
| `ctr_first_haul` | Timber Run | `deliveries` | `15` | `45×` | `10` |
| `ctr_overdrive_sparks` | Full Steam Ahead | `taps` | `40` | `35×` | `8` |
| `ctr_yard_expansion` | Yard Upgrades | `upgrades` | `12` | `55×` | `12` |
| `ctr_fleet_builder` | Rolling Stock | `trains` | `8` | `70×` | `15` |
| `ctr_express_boom` | Revenue Surge | `earnings` | `$25,000` | `60×` | `18` |
| `ctr_century_haul` | Century Freight | `deliveries` | `100` | `120×` | `25` |
| `ctr_tap_frenzy` | Overdrive Master | `taps` | `150` | `90×` | `20` |
| `ctr_baron_scale` | Tycoon Logistics | `upgrades` | `50` | `180×` | `35` |

### 5.2 7-Day Daily Login Streak
Resets calendar check against UTC `YYYY-MM-DD` with anti clock-rollback validation (`lastMonotonicMark`).

| Day | Label | Gems | Cash Payout (`sec × cash/sec`) | 2× Boost Bonus |
|---:|---|---:|---:|---:|
| 1 | Welcome Bonus | `15` | `180s` | — |
| 2 | Express Fuel | `25` | `300s` | `15m` |
| 3 | Brass Dividend | `40` | `600s` | — |
| 4 | Overdrive Pass | `55` | `900s` | `30m` |
| 5 | Syndicate Grant | `75` | `1,200s` | — |
| 6 | Golden Freight | `100` | `1,800s` | `45m` |
| 7 | Rail Baron Chest | `200` | `3,600s` | `60m` |

### 5.3 Live Market Events
Triggered periodically in the Event/Streak Ribbon; `surge_chance` manager (`Zoe Chen`) increases positive event weight:
- **Viral Cargo Surge (`surge`):** High-demand freight boom — `2.5×–3.0×` revenue multiplier for `45–60s` with emerald ribbon glow.
- **Market Dip (`dip`):** Temporary rate dip (`0.7×` revenue) paired with a massive **`25%–35%` upgrade discount** for `35–45s`, turning dips into exciting buying windows!
- **Golden Express (`golden_express`):** Rare VIP spike — `5.0×` revenue multiplier for `25s` with cyan/gold particle trails.

### 5.4 Rail Baron IPO Prestige System
- **Threshold (`PRESTIGE_THRESHOLD`):** `$1,000,000` cumulative `runCash`.
- **Action:** Take the railway empire public (**IPO Merger**), resetting `runCash`, tracks, factories, and regional unlocks back to Oakridge Track 0 while **preserving Gems, Daily Streak, Entitlements, and earned Managers** (or granting permanent **IPO Shares**).
- **Multiplier:** Each IPO Share grants a permanent compounding/additive revenue multiplier (`economy-balancer` owns exact curve formula), letting returning runs blast into Redrock, Alpine, and Neo-Tokyo faster each cycle.

### 5.5 Offline Earnings
- **Standard Free Cap (`OFFLINE_CAP_FREE_SEC`):** `8 hours` (`28,800s`).
- **VIP Pass Cap (`OFFLINE_CAP_VIP_SEC`):** `24 hours` (`86,400s`).
- Anti clock-rollback enforcement compares wall clock against `SaveStateV1.lastMonotonicMark`; only positive elapsed time is credited.
- On return, an optional rewarded-ad / VIP claim button doubles offline revenue without ever punishing free players.

### 5.6 30-Day Multi-Region Progression Pacing
| Horizon | Player Milestone |
|---|---|
| **Session 1 (0–10 min)** | Oakridge tracks 0–2 unlocked, Sawmill & Grain Mill online, Clara hired (`auto_dispatch`), first 2–3 contracts claimed. |
| **Day 1–2** | All 4 Oakridge tracks active, Hank & Marta hired, first `$150K` milestone unlocks **Redrock Canyon**. |
| **Day 3–7** | First **Rail Baron IPO** at `$1M runCash`, Day 7 Chest claimed, Diego & Arjun hired, rapid push toward **Alpine Express** (`$25M`). |
| **Week 2–3** | Multiple IPO cycles, Alpine electric bullet fleet automated, Zoe driving Viral Cargo Surges, pushing into **Neo-Tokyo Megacity** (`$5B`). |
| **Week 4 (Day 30)** | Orbital Spire Maglev lines buzzing across all 4 regions, high-rank global managers, prestige leaderboard & repeat seasonal mastery. |

---

## 6. Controls, Bulk Modes & Economy Fairness
- **Bulk Toggle:** `x1 | x10 | x100 | MAX` persists across track and factory cards so late-game upgrades require zero tedious tapping.
- **Rewarded Ads / Shop:** Strictly additive accelerators (2× revenue boost, offline double, instant warp, VIP 24h cap, No-Ads). No paywalls block Oakridge → Neo-Tokyo progression.
- **Integrity & Save Safety:** Local-first save with monotonic `revision` CRDT counter, checksum verification, and edge-sharded cloud sync.
