# Ironline Tycoon: Rail Empire — Rival Memo #2: Launch-Day Conversion & Ethical Ad-Revenue Polish

> **Author:** `@market-rival-analyst`  
> **Date:** 2026-12-25  
> **Milestone:** Launch Readiness — Phase 6/7 Polish & Week 1–2 Live-Ops  
> **Status:** Ready for Launch Polish Sprint (pending Dev's live store/pricing verification pass)  
> **Target Product:** *Ironline Tycoon: Rail Empire* (`com.ironlinestudio.railempire`) — Portrait 9:16 One-Handed Train & Logistics Tycoon  
> **Companion Docs:** [`RIVAL_MEMO_1.md`](./RIVAL_MEMO_1.md) • [`MONETIZATION_AND_BILLING.md`](./MONETIZATION_AND_BILLING.md) • [`AD_REVENUE_LAUNCH_PLAYBOOK.md`](./AD_REVENUE_LAUNCH_PLAYBOOK.md) • [`SCALE_ARCHITECTURE_1B.md`](./SCALE_ARCHITECTURE_1B.md)

---

> [!IMPORTANT]
> **Evidence & Sandbox Disclosure**  
> Live web browsing is **not directly available** in this sandbox environment. Every claim in this memo is explicitly tagged so Dev knows what is verified locally vs. what needs a quick live browser spot-check:
> - **`[Codebase Verified]`** — Checked directly against live files in `/home/antigravity/rail-empire/` (`catalog.ts`, `AdRevenueManager.ts`, `math.ts`, `gameData.ts`, `GameUI.ts`, `worker.ts`, `ECONOMY_MODEL.md`, `GDD.md`).
> - **`[Market Knowledge]`** — Established mobile tycoon/idle competitive teardowns, player-sentiment patterns, and ad-mediation mechanics through mid-2026.
> - **`[Planning Model]`** — Illustrative unit-economics formulas and LTV comparisons anchored to our documented `AdRevenueManager.ts` eCPM benchmarks (`$18.00` T1 / `$6.50` T2 / `$1.80` T3).
> - **`[Verify Live]`** — Time-sensitive store prices, current Play/App Store local PPP tiers, competitor ad frequencies, GST/VAT display pricing, and seasonal event schedules for Dev's live check in **Section 7**.

---

## Executive Thesis: Why "Player Love First" Wins Launch Day LTV

On Launch Day, *Train Station 2*, *Pocket Trains*, *Tiny Rails*, and *Idle Miner Tycoon* all run variations of the **Friction → Monetize Relief** playbook: wait timers, forced interstitials, pop-up offer stacks, fuel walls, or deceptive "No Ads" bundles that still demand 30-second videos for routine boosts.

That playbook extracts short-term Day-1 ad pennies while **torpedoing D7/D30 retention, star ratings, and organic App Store/Play conversion**.

*Ironline Tycoon: Rail Empire* beats every rival on Launch Day with the **Joy → Opt-In Acceleration → Trust Conversion** flywheel:
1. **Zero forced interstitials, zero banners, zero app-open ads** `[Codebase Verified]` — protects early ratings (`4.6+` target) and organic word-of-mouth.
2. **High-intent opt-in Rewarded Video** (`boost_2x_4h`, `double_offline`, `instant_surge`, `free_gems_ad`) that feels like pulling a golden lever rather than paying a toll.
3. **Radical Purchase Honesty** — `no_ads_pass` truly converts eligible boosts to **instant 1-tap claims**, `vip_rail_baron_monthly` grants a verified **`2.0×` permanent multiplier + `24h` offline cap** (vs a generous `8h` free baseline), and **fair PPP pricing** unlocks massive conversion volume in India and Tier-2/Tier-3 markets.
4. **Live-Ops Without Bloat** — cosmetic seasonal liveries, one clean `mystery_cargo_crate` A/B test, and zero-P2W shard-local alliance leaderboards running on our existing Cloudflare Worker architecture.

---

## 1. Launch-Day Conversion & Ad-UX Competitive Scorecard

| Dimension | Train Station 2 `[Market Knowledge]` | Pocket Trains `[Market Knowledge]` | Tiny Rails `[Market Knowledge]` | Idle Miner Tycoon `[Market Knowledge]` | **Ironline Tycoon (Launch)** `[Codebase Verified]` |
|---|---|---|---|---|---|
| **Forced Interstitials / Pop-Ups** | Rare/low, compensated by heavy offer pop-ups & passes `[Verify Live]` | Minimal/none; gentle optional ads `[Verify Live]` | Reported frequent interruptions for free players `[Verify Live]` | Banner/pop-up offer fatigue; interstitials in some flows `[Verify Live]` | **Zero.** `zeroForcedAdsEnforced: true` in `AdRevenueManager.ts` |
| **First 5-Minute Hook** | Timed dispatch waits begin quickly; multi-step UI tutorials | Slow route setup + fuel depletion risk | Sluggish early train speed before upgrades/taps | Crisp juice, fast first shaft→elevator loop | **0s rolling train** (`oak_t0`), first upgrade `~5–6s`, 2nd train `~20s`, first factory/manager `~60–180s` |
| **Opt-In Rewarded Ad Value** | Event/container boosts & speed-ups (ties into heavy gacha) | Bux / crate bonuses & speed boosts | Time/speed boosts & cash bonuses | 2× idle boost (stackable), barrier skips, ad-boost cash | **4 crisp, honest placements** (`+4h 2×`, `2× offline`, `3× Surge 3m`, `+15 Gems`) |
| **"No Ads" Pass Integrity** | N/A (heavy pass/gem economy) | N/A (older Bux model) | Often gated behind VIP/bundle terms `[Verify Live]` | Multiple overlapping packs; ad perks still require care `[Verify Live]` | **Lifetime `$6.99` ref** → instant 1-tap claims for `boost_2x_4h`, `double_offline`, `instant_surge` + 150 Gems |
| **Free Offline Fairness** | Job timers cap session rhythm | Generous calm pacing, fuel limit | Moderate offline accumulation `[Verify Live]` | Low free idle boost without ad upkeep | **`8h` full sleep-friendly free cap** (`24h` with VIP), `75%` efficiency |
| **Currency Purity & Odds** | Multi-currency event soup + RNG loco containers | Cash/Coins + Bux + Parts | Coins + Gems + Cards | Cash + Super Cash + Event/Research/Manager tokens | **Cash + Gems + permanent IPO Shares**; zero RNG lootboxes in launch store |
| **Localized PPP Readiness** | Mature regional pricing `[Verify Live]` | Flat older Bux tiers `[Verify Live]` | Standard store auto-tiers `[Verify Live]` | Aggressive localized bundles `[Verify Live]` | **Needs launch polish fix** — swap hardcoded USD in `GameUI.ts` to live `LocalizedProduct.formattedPrice` *(Section 4.3)* |

---

## 2. Player-Love-First Opt-In Rewarded Ad Hooks (Higher Retention + Higher Total LTV)

### 2.1 Why Opt-In Beats Forced Interstitials on Total LTV

Forced interstitials create a deceptive mirage: higher Day-0 impressions/DAU, followed by steep Day-1 to Day-7 drop-off, lower ad-network completion quality, angry 1-star reviews that spike paid-UA CPI, and **destroyed IAP conversion** (burned-out players uninstall before trusting a `$2.99` or `$6.99` purchase).

By contrast, Ironline's opt-in model keeps players **happy, retained, and eagerly tapping reward videos** — pulling up **both** ad impressions per retained cohort **and** IAP share of LTV.

#### Illustrative D30 Cohort LTV Comparison (`[Planning Model]`, Tier-1 Blend `$18.00` RV / `$10.00` Interstitial eCPM)

| Metric (Per 1,000 Installs, 30-Day Window) | Forced-Interstitial Rival Pattern | **Ironline Player-Love-First Model** | Why Ironline Wins |
|---|---:|---:|---|
| **D1 / D7 / D30 Retention** | `34% / 9% / 2.2%` | **`44% / 15% / 5.0%`** | No ad rage-quits; 8h free offline cap + warm diorama |
| **Avg Active Player-Days (D0–D30)** | `2.6 days` | **`4.1 days`** | `+58%` more sessions to monetize organically |
| **Ad Views / Active Day (Format Mix)** | `2.5 Interstitial + 1.2 RV` | **`3.2 Opt-In RV (0 Interstitial)`** | High-intent completion rate (`≥ 85%` target) |
| **30-Day Ad Revenue / Install** | `~$0.121` *(2.6 × [$0.025 + $0.022])* | **`~$0.236`** *(4.1 × $0.0576)* | Nearly **2× ad LTV** despite zero forced ads |
| **30-Day Net IAP Revenue / Install** | `~$0.14` *(low trust, pop-up fatigue)* | **`~$0.34`** *(No-Ads + Starter + VIP)* | Trusted brand converts calm spenders |
| **App Store / Play Rating Target** | `3.8 – 4.2★` *(ad complaints)* | **`4.6 – 4.8★`** *(organic ASO boost)* | Lower blended CPI multiplies net margin |
| **Total D30 Gross-to-Net Cohort LTV** | **`~$0.26 / install`** | **`~$0.58 / install`** | **~2.2× total LTV** + compounding organic installs |

> *Formulas used:* `D30 Ad LTV = Avg Active Days × Views/Day × (eCPM / 1000)`. Values above are **illustrative planning scenarios** for studio decision-making, not guaranteed launch actuals. Track live cohort curves in Firebase + `AdRevenueManager.ts` ILRD starting Day 1.

### 2.2 Optimizing Our 4 Launch-Day Rewarded Placements (`catalog.ts` `[Codebase Verified]`)

| Placement ID | Reward & Rules (`catalog.ts`) | Target Share | Rival Pattern We Beat | Launch-Day "Player Love" UX Trigger |
|---|---|---:|---|---|
| **`boost_2x_4h`** | `+4h` of `2×` revenue (stacks to `24h`), `15s` cd, `6/day`, **No-Ads Instant** | **40%** | *IMT* forces short 2× refresh churn & nag buttons | Show a clean amber pill next to the Top HUD multiplier when `< 30m` remains (`"2× Boost: 18m left — Tap to top up +4h"`). **Never** flash red or lock income. |
| **`double_offline`** | `2×` offline earnings (`8h` free / `24h` VIP), event-gated, **No-Ads Instant** | **28%** | *Tiny Rails* / *IMT* hold tiny `2h` offline caps hostage | On the welcome-back sheet, show **base claim as a bold, honest button** (`"Collect $42.5K"`) alongside an emerald **opt-in** button (`"Watch Ad → $85.0K"` or `"Instant 2× (No-Ads)"`). Zero tiny "skip" text! |
| **`instant_surge`** | `3×` Cargo Surge for `3 min`, `300s` cd, `8/day`, **No-Ads Instant** | **18%** | *TS2* requires gem timers to rush dispatch fleets | Surface a shimmering brass whistle chip during **factory/track milestones** or right after a natural `dip` event ends: *"Lines primed — Sound the 3× Cargo Surge!"* |
| **`free_gems_ad`** | `+15 Gems` (`75/day` max), `120s` cd, `5/day`, Sponsor view even w/ No-Ads | **14%** | *TS2* drips 1–2 gems behind cluttered event ladders | Keep politely inside the **Shop tab** with honest daily counter (`"5/5 left today · Reset 00:00 UTC"`). Frame as *"Fund a free Manager upgrade"* rather than a slot machine. |

**Anti-Fatigue Guardrails (`AdRevenueManager.ts` `[Codebase Verified]`):**
- Minimum **`10s` global spacing** between completed rewarded videos (`DEFAULT_MIN_GLOBAL_SPACING_SEC = 10`).
- Soft **`12`-ad session fatigue cap** (`DEFAULT_SESSION_FATIGUE_CAP = 12`) so marathon players never feel milked.
- Automatic **`00:00 UTC` daily cap rollover** + strict `format: 'rewarded'` enforcement.

**Launch-Day Micro-Polish Tip:** If `AdMob` fails to fill (no network / airplane mode / EEA UMP consent declined), gracefully show `"No video ready — try again shortly"` and **never** break the flow, **never** penalize offline claim, and silently retain `double_offline` availability if the player reconnects within the same claim card.

---

## 3. First 5-Minute Joy & Reward Cadence (Zero Dead-Zones, Zero Ambush)

Unlike *Tiny Rails* (slow crawl) or *OpenTTD* (steep wall of signals), *Ironline Tycoon* must lock emotional joy **before** introducing a single monetization option. Every beat below aligns with [`GDD.md`](./GDD.md), [`ECONOMY_MODEL.md`](./ECONOMY_MODEL.md), and [`gameData.ts`](../src/data/gameData.ts) (`oak_t0` Old Brass No. 4, `oak_t1` Millbrook Branch, `oak_sawmill`, `mgr_clara` Clara Vance):

| Timestamp | Player Sees & Does | Visual / Audio Juice | Joy / Reward Beat | Monetization / Ad Touchpoint |
|---|---|---|---|---|
| **0:00 – 0:05** | App opens straight onto live sunlit **Oakridge Valley** diorama (`< 1.5s`). `oak_t0` (*Pinecrest Local* — **Old Brass No. 4**) is already chugging. | Ambient pine ridges, drifting steam puffs, brass whistle chime on first tap. | First tap triggers **1.6× Overdrive** wheel sparks; first trip drops flying Bezier coins arching into the Cash pill (`1.0 → 1.14 → 1.0`). | **NONE.** Pure diorama wonder. No UMP/ATT pop-up collision on frame 0 *(UMP only if legally required before ads)*. |
| **0:05 – 0:20** | First track upgrade card (`$15` base) glows emerald in the lower thumb zone. Tap `×1` upgrade → reach **Lv 5**! | Ascending pentatonic coin chime; upgrade card pulse. | **2nd visible locomotive spawns** on the track! Double trains passing each other = instant dopamine spike. | **NONE.** Zero pop-ups, zero badges on Shop tab yet. |
| **0:20 – 1:00** | Push `oak_t0` toward Lv 25 milestone (`1.5×` income spike); unlock **`oak_t1` (*Millbrook Branch*)** (`$180` unlock) & test `×10` bulk toggle. | Multi-track bustle, crisp `tabular-nums` cash/sec climb, exact `+$X/s` delta previews. | First **Contract claim** pops (`+cash / +gems`); player realizes zero energy/fuel gates exist! | **NONE.** Shop remains silently accessible in tab 6. |
| **1:00 – 2:30** | Unlock **`oak_sawmill`** (`$200` unlock, `+15%/lv` Timber bonus) & hire **`mgr_clara` (Clara Vance, Yardmaster)** (`$250` — Oakridge `auto_dispatch`). | Brass bell rings; Clara portrait badge lights up; trains auto-dispatch smoothly! | **Classic tycoon magic trick:** *manual hustle → automation*. Player sees factory + track synergy click. | **Optional subtle ribbon (non-blocking):** Gentle Shop pill appears showing **`boost_2x_4h` ("Free 2× Boost Ready")** — *no modal!* |
| **2:30 – 3:30** | Experience first live **`surge` / `golden_express`** ticker event (or `dip` `-40%` upgrade discount!). | Golden horizon glint, roaring whistle, rapid coin arcs (pooled zero-GC VFX). | First **iOS ATT Soft Pre-Prompt** *(iOS only, ONLY after player has dispatched & felt joy!)* — zero coercion, zero bribes. | **Soft ATT card** (`"Keep Ironline Free & Fair"`) per `AD_REVENUE_LAUNCH_PLAYBOOK.md` Section 4.2. |
| **3:30 – 5:00** | All early Oakridge loops humming (`oak_t2` *Timberline Loop* / `mgr_hank` Stoke Foreman in sight); Redrock Canyon teased on region switcher. | Rising empire cash/sec; smooth 60–120 FPS; clear progress bar to `$1M` first IPO share. | **Peak launch-session satisfaction!** Player feels smart, rich, and eager to return after dinner/work. | **Subtle Shop reveal:** `starter_express` (`$2.99` ref — Brass Heritage Livery + 300 Gems + 24h 2×) highlighted politely **inside Shop tab** *(max 1 non-blocking ribbon, never a full-screen ambush)*. |

> [!TIP]
> **Why holding monetization offers until `3:30–5:00` wins:** Industry teardowns of *Egg, Inc.* and *Idle Miner Tycoon* show `[Market Knowledge]` that players who hit an emotional automation beat (*Clara Vance* + *2nd/3rd visible train*) before seeing a `$2.99` Starter offer convert at dramatically higher rates **with half the uninstalls** compared to cold-start paywall modals.

---

## 4. VIP Fairness, No-Ads Forever "Instant Claim" & Launch-Day Shop UI Polish

### 4.1 `vip_rail_baron_monthly` (`$4.99 / mo` ref) — Built for Commuters, Not Hostages
- **Exact Verified Grants (`catalog.ts` & `math.ts` `[Codebase Verified]`):**
  - **`2.0×` permanent revenue** (`VIP_PERMANENT_REVENUE_MULT = 2` in `catalog.ts`, `ECONOMY_CONSTANTS.VIP_INCOME_MULT = 2.0` in `src/economy/math.ts` line 37).
  - **`24h` offline earnings cap** vs generous **`8h` free baseline** (`FREE_OFFLINE_CAP_HOURS = 8`, `VIP_OFFLINE_CAP_HOURS = 24`).
  - **`40 Gems/day`** (up to `1,200 Gems / 30 days`) + **`100` welcome Gems** on activation.
  - **Cancel-Anytime Dignity:** Canceling VIP **never** deletes unlocked regions, tracks, factories, managers, or earned IPO shares — it simply reverts the passive cap to `8h` and multiplier to `1.0×`.
- **Stale Doc Drift Caught `[Codebase Verified]`:** [`docs/ECONOMY_MODEL.md`](./ECONOMY_MODEL.md) line 94 still mentions `1.5×` for `M_vip`, whereas live code (`src/economy/math.ts:37`, `catalog.ts:17`) and `MONETIZATION_AND_BILLING.md` enforce **`2.0×`**. `@economy-balancer` should update that doc line to `2.0×` so zero team confusion leaks into store screenshots or marketing copy!

### 4.2 `no_ads_pass` (`$6.99` Lifetime ref) — The Anti-Bait-and-Switch Killer
Competitors lose 5-star reviews when "Remove Ads" only turns off *forced* ads and keeps forcing 30-second videos for `2×` income. Ironline turns that weakness into our **#1 highest-trust conversion headline**:
- **Headline Value Prop:** **"No-Ads Forever — Instant 1-Tap Claims"**
- **Exactly What Becomes Instant (`instantWithNoAds: true`):**
  1. `boost_2x_4h` (`+4h` of `2×`, up to `24h` stack) — **Instant 1-Tap!**
  2. `double_offline` (`2×` welcome-back payout on `8h` or `24h`) — **Instant 1-Tap!**
  3. `instant_surge` (`3×` Cargo Surge for `3 min`) — **Instant 1-Tap!**
- **Plus:** **`150` bonus Gems** + restorable forever across devices via Apple/Google account.
- **Transparent Exception Copy (Trust Wins!):** Spell out plainly on the card why `free_gems_ad` (`+15 Gems`, `5/day`) stays sponsor-backed: *"Bonus Free Gem dispatches stay sponsor-supported to keep the economy fair for everyone."* Players respect honest math far more than hidden fine print.
- **Pull-Forward LTV Math (`[Planning Model]`):** At `$6.99` gross (`~$5.94` net after 15% Small Business fee):
  - Replaces **`~330` T1 rewarded views** (`$18.00` eCPM) on Day 1!
  - Replaces **`~914` T2 rewarded views** (`$6.50` eCPM) on Day 1!
  - Replaces **`~3,300` T3 rewarded views** (`$1.80` eCPM) — proving why regional PPP pricing is essential for India & global launch!

### 4.3 Concrete Launch-Day Polish Fixes Spotted in `src/ui/GameUI.ts` `[Codebase Verified]`

Auditing [`src/ui/GameUI.ts`](../src/ui/GameUI.ts) lines 972–1114 surfaced **four high-impact conversion & store-review fixes** before shipping:

| Line(s) in `GameUI.ts` | Issue Found Today | Why It Matters on Launch Day | Recommended Fix |
|---|---|---|---|
| `1044`, `1071`, `1088`, `1105` | Hardcodes USD `$${*.referencePriceUsd.toFixed(2)}` on all 6 SKU buttons. | Breaks **India (`₹`) / Brazil (`R$`) / EU (`€`) / JP (`¥`) PPP pricing** and risks **Apple/Google Store Review rejection** (must display live store-localized price!). | Bind `this.billing.getLocalizedPrice(productId)` → render `LocalizedProduct.formattedPrice` from StoreKit 2 / Play Billing 8+/9.2.1 (fallback to USD only in web sandbox). |
| `1023` | Displays `Est. Ad Rev: $0.XXXX (N views)` directly inside the player-facing Shop card! | Exposes internal developer revenue telemetry to real players — breaks diorama immersion and looks unprofessional on screenshots. | Gate `revStats` strictly behind `isSandbox \|\| debugFlag` (never show to live production players). |
| `1055–1073` | VIP Rail Baron card omits `vipDef.disclosureText` inline next to the subscription button. | **Apple Guideline 3.1.2** strictly requires billing period, auto-renewal, and cancel-anytime disclosure on the subscription screen itself. | Render a clean, muted `11px` disclosure footnote from `vipDef.disclosureText` directly below the VIP subscribe button. |
| `1075–1107` | `no_ads_pass` and `starter_express` render only the 1-line `tagline`, omitting their `valueBullets`. | Hides our biggest differentiator (**Instant 1-Tap Claim + 150 Gems**, and **Brass Heritage Livery + 24h 2× + 300 Gems**)! | Render compact 2–3 bullet micro-chips (`Instant 2× Boost`, `Instant 2× Offline`, `Instant 3× Surge`, `+150 Gems`) from `product.valueBullets` directly inside the card. |

*Owner:* `@ui-ux-designer` + `@monetization-billing-dev` (`P0` before final store archive).

---

## 5. India & Global Geo-Tier Monetization Tips (Fair PPP Pricing!)

Global train & logistics tycoons win massive organic scale in **India (`IN`), Indonesia (`ID`), Brazil (`BR`), and the Philippines (`PH`)**, where **USD FX conversion creates brutal paywalls**. In India, `$6.99` converts nominally to `~₹590–₹699` — higher than many monthly streaming subscriptions — driving near-zero conversion and pushing players toward frustration.

### 5.1 Suggested Fair PPP Regional Price Tiers (`[Planning Model]` + `[Verify Live]`)

> **Important:** Configure exact local prices inside **App Store Connect** (Price Points / Equalized Overrides) and **Google Play Console** (Per-Country Local Pricing). Always verify local tax inclusivity (`18% GST` in India, VAT in EU/UK are included in displayed store prices) and round to culturally clean endings (`₹49 / ₹99 / ₹199`, `R$9,90`, etc.).

| SKU (`catalog.ts`) | US / T1 Ref (`USD`) | **India (`IN`, PPP ~28–33%)** | Brazil (`BR`, PPP ~38–45%) | SE Asia (`ID` / `PH` Ref) | Strategic Role in Market |
|---|---:|---:|---:|---:|---|
| **`starter_express`** *(one-time)* | `$2.99` | **`₹89` – `₹99`** | `R$6,90 – R$7,90` | `Rp15.000` / `₱49` | Impulse "first train livery" icebreaker (UPI-friendly under ₹100!) |
| **`vip_rail_baron_monthly`** *(P1M)* | `$4.99 / mo` | **`₹149` – `₹199 / mo`** | `R$11,90 – R$14,90` | `Rp29.000` / `₱99` | Core commuter retention subscription (24h cap + 2× permanent) |
| **`no_ads_pass`** *(lifetime)* | `$6.99` | **`₹199` – `₹249`** | `R$16,90 – R$19,90` | `Rp39.000` / `₱129` | Trust anchor; pulls forward `~1,100+` T3 RV impressions on Day 1! |
| **`gems_small`** *(200 Gems)* | `$1.99` | **`₹49` – `₹59`** | `R$4,90` | `Rp9.000` / `₱29` | Pocket-change micro top-up (below snack price) |
| **`gems_medium`** *(1,100 Gems)* | `$9.99` | **`₹249` – `₹299`** | `R$22,90 – R$24,90` | `Rp59.000` / `₱179` | Mid-core value anchor (`+10%` bonus gems) |
| **`gems_mega`** *(6,500 Gems)* | `$49.99` | **`₹1,299` – `₹1,499`** | `R$119,90 – R$129,90` | `Rp299.000` / `₱899` | Whale ceiling (`+30%` bonus gems; still fair local anchor) |

### 5.2 Four India & Global Execution Tips That Beat Rivals
1. **Price Under `₹100` for the First Purchase (`starter_express`):** On Google Play India, UPI / Paytm / Google Pay micro-payments convert **dramatically better** below the psychological `₹99` barrier `[Market Knowledge]`. Pairing **`₹99` Starter Express** with an iconic **Brass Heritage Steam Livery** turns free commuters into proud paying fans.
2. **Double Down on `Play Billing 8+ / 9.2.1` Pending Payment Handling:** India and Brazil use local cash/UPI/Pix payment rails that frequently emit `Purchase.PurchaseState.PENDING` before settling `[Codebase Verified in MONETIZATION_AND_BILLING.md]`. Keep the UI calm (*"Payment confirming — your train will pull in shortly!"*) with zero duplicate-charge risk.
3. **Never Arbitrage-Block, Instead Prevent Abuse Cleanly:** Apply PPP pricing fairly per store region **without** locking players out of devices; server-side validation (`/v1/validate-receipt`) tracks `platform`, `productId`, and `idempotencyKey` normally.
4. **Tailor Ad Mediation & eCPM Floors by Geo Tier (Day 14–30):** Follow `AD_REVENUE_LAUNCH_PLAYBOOK.md` — split mediation groups into **T1 (`$18.00` target)**, **T2 (`$6.50` target)**, and **T3 (`$1.80` target)** once impressions hit scale, adding strong APAC/India demand bidders (Unity Ads, Liftoff/Vungle, Mintegral, InMobi `[Verify Live]`) alongside Google Bidding to maximize T3 fill rate (`≥ 95%`). Note also: in T3, **rewarded video IS a beloved currency generator** — never throttle `free_gems_ad` unnecessarily in India!

---

## 6. Post-Launch Week-1 & Week-2 Live-Ops Roadmap

Our live-ops calendar follows the **Anti-Bloat Mandate**: **zero new currencies, zero FOMO battle-pass burnout, zero hot-path latency spikes**.

| Window | Initiative | Mechanics & Ethical Guardrails | Primary KPI Target | Assigned Owners |
|---|---|---|---|---|
| **Week 1 (Days 1–4)** | **Launch Telemetry, SSV & Shop Polish Verification** | Verify `GET /v1/admob-ssv` ECDSA verification, UMP consent fill, localized store prices across T1/T2/T3, and zero forced-ad invariant. Monitor D1 retention, RV completion (`≥ 85%`), and crash rate (`< 0.1%`). | Baseline locked; `0` P0 billing/ad bugs | `@monetization-billing-dev` • `@qa-security-tester` |
| **Week 1 (Days 4–7)** | **Seasonal Express Liveries #1 (Cosmetic Only!)** | Ship **3 deterministic, zero-RNG festive locomotive liveries** matching our 4-region palette: (1) *Festival Lantern Steam* (Oakridge), (2) *Monsoon Jade Diesel* (Redrock), (3) *Solstice Frost Bullet* (Alpine). Earn 1 via a fun 7-day community delivery goal (`free!`) + offer 2 as direct-buy cosmetics (Gems or `~$1.99` ref, zero lootboxes, zero P2W stats). | `+10–15%` D3–D7 return delight; viral diorama screenshots | `@environment-train-artist` • `@game-designer` • `@ui-ux-designer` |
| **Week 1–2 (Days 5–14)** | **A/B Test: `mystery_cargo_crate`** *(already stubbed in `AdRevenueManager.ts`!)* | Run clean **50/50 cohort split** (new installs + D2+ returning players): Control (`4` launch placements) vs Variant (**+ `mystery_cargo_crate`** floating depot whistle crate — `10m` cooldown, `4/day` cap, `instantWithNoAds: false`, **published transparent odds**: e.g., `60%` 15m Cash · `25%` 30m Cash · `10%` 10 Gems · `5%` 25 Gems + 60s 2× Surge). Disappears cleanly if ignored! | **`+12–20%` RV views/DAU** with **neutral-or-positive D7 retention** | `@ad-revenue-specialist` • `@economy-balancer` • `@ui-ux-designer` |
| **Week 2 (Days 8–14)** | **Follow-Up Micro-Test (Optional): `manager_express_rush`** | Only if `mystery_cargo_crate` passes D7 guardrail! Activate `manager_express_rush` (`15m` cooldown, `3/day` cap, **`instantWithNoAds: true`**) inside the Managers drawer for engaged mid-session players. | Extra `no_ads_pass` perceived value + power-user satisfaction | `@ad-revenue-specialist` • `@game-designer` |
| **Week 2 (Days 10–14)** | **Alliance Leaderboards v1 (Shard-Local, Zero-P2W!)** | Launch cozy **50-player Regional Rail Alliances** ("Oakridge Guild", "Redrock Express") built cleanly on our **Cloudflare Worker FNV-1a shard architecture** *(detailed below)*. Reward **shared milestone livery crests & bragging rights** — **never** gate tracks, managers, or huge gem payouts behind whale rankings. | `+8–12%` D14 retention; organic invite loops | `@hyper-scale-architect` • `@core-gameplay-dev` • `@ui-ux-designer` |

### 6.1 Alliance Leaderboards Architecture (Extending `edge-worker/worker.ts` Safely)

Per [`SCALE_ARCHITECTURE_1B.md`](./SCALE_ARCHITECTURE_1B.md), `/v1/sync` must **never** be slowed down by global sorting or hot-key locks. Alliance Leaderboards bolt on cleanly **off the hot path**:

```mermaid
flowchart LR
    Client["Client (90s Batch Sync)"] -->|"POST /v1/sync (Existing)"| Worker["Cloudflare Worker<br/>FNV-1a Shard 0..1023"]
    Worker -->|"Hot Path (<1ms logic)"| D1["Sharded D1 / DynamoDB<br/>(SaveStateV1)"]
    Worker -->|"ctx.waitUntil() Async"| Rollup["Weekly Score Delta<br/>(capped / anti-cheat verified)"]
    Rollup -->|"Alliance Cohort Bucket<br/>(50 players / shard-local)"| DO["Alliance Durable Object<br/>(1 DO per 50-player Guild)"]
    Client -->|"Lazy Pull ONLY when<br/>Leaderboard Tab Opened"| Read["GET /v1/leaderboard?allianceId=...<br/>(Edge Cached 30s–60s)"]
    Read --> DO
```

**Why This Beats *Train Station 2* Guild Wars:**
1. **Fair 50-Player Brackets (Zero Whale Crushing):** Assign players to a **shard-local cohort** (`shardId = hash(playerId) % 1024`) grouped by **IPO tier** (`0 IPO`, `1–2 IPO`, `3+ IPO`) and **active play week**, so a brand-new free commuter never races a day-one mega-whale.
2. **Co-op First, Competitive Second:** Every player's deliveries fill a **shared Alliance Depot Bar** (unlocks a free weekend **Cosmetic Track Pennant** or **1-hour Global 1.5× Train Parade** for the whole 50-player squad!). That sparks friendly encouragement instead of toxic pay-to-win resentment.
3. **Zero Cost / Zero Lag at Scale:** Uses `ctx.waitUntil()` to emit verified weekly `lifetimeCash` / `totalDeliveries` deltas off the `/v1/sync` critical path, and caches `GET /v1/leaderboard` at Cloudflare's edge (`Cache-Control: public, max-age=60, stale-while-revalidate=120`) — players only query it when they intentionally open the Goals/Alliance view!
4. **Anti-Cheat Protected:** Score contributions are clamped strictly by the existing `ANTICHEAT_MAX_CASH_DELTA_PER_SEC` and `ANTICHEAT_MAX_DELIVERIES_PER_SEC` checks already wired in [`edge-worker/worker.ts`](../edge-worker/worker.ts).

---

## 7. Pre-Ship Action Table & Dev's Live Verification Checklist

### 7.1 Concrete Team Action Table (Assigned Before Launch + Week 1–2)

| Priority | Action Item | Owner | Target Window | Verification Gate |
|---|---|---|---|---|
| **P0** | Replace hardcoded USD prices (`GameUI.ts` lines 1044, 1071, 1088, 1105) with live `LocalizedProduct.formattedPrice` | `@monetization-billing-dev` + `@ui-ux-designer` | Pre-Submit | Localized `₹ / R$ / € / ¥` render cleanly in sandbox/TestFlight/Internal Track |
| **P0** | Hide dev `Est. Ad Rev` string (`GameUI.ts:1023`) in production builds | `@ui-ux-designer` | Pre-Submit | Zero internal telemetry visible on live Shop tab |
| **P0** | Add Apple Guideline 3.1.2 `disclosureText` to VIP card + compact `valueBullets` to `no_ads_pass` & `starter_express` cards | `@ui-ux-designer` | Pre-Submit | Exact perks + auto-renew disclosure readable on `375×812` |
| **P1** | Fix stale `1.5×` VIP note in `docs/ECONOMY_MODEL.md:94` → `2.0×` | `@economy-balancer` | Pre-Submit | Docs 100% aligned with `math.ts:37` & `catalog.ts:17` |
| **P1** | Configure fair PPP price overrides in App Store Connect & Play Console (India `₹49–₹1,499` grid) | `@aso-release-manager` + Dev | Pre-Submit | Live store check shows tax-inclusive local endings |
| **P1** | Ship **3 Seasonal Express Liveries** (zero-RNG, 1 free milestone + 2 direct-buy) | `@environment-train-artist` + `@game-designer` | Week 1 (D4–D7) | Atlas stays `< 4 MB` delta; cosmetic toggles cleanly |
| **P1** | Run **`mystery_cargo_crate` 50/50 A/B test** w/ published drop odds | `@ad-revenue-specialist` + `@economy-balancer` | Week 1–2 | Positive RV/DAU lift & neutral/positive D7 retention |
| **P2** | Mount `GET /v1/leaderboard` + per-alliance Durable Object prototype (`50`-player fair brackets) | `@hyper-scale-architect` + `@core-gameplay-dev` | Week 2 (D10–D14) | `0ms` impact on `/v1/sync` latency; edge cached 60s |

### 7.2 Dev's Live Browser Verification Checklist (`[Verify Live]`)

Because live web browsing is unavailable in this sandbox, Dev should run a quick 10-minute browser pass before final Store Connect / Play Console price lock:

- [ ] **India / Brazil / SE Asia Live Competitor Pricing:** Inspect live IAP price sheets for *Train Station 2*, *Idle Miner Tycoon*, and *Egg, Inc.* on Google Play India (`gl=IN`) and Brazil (`gl=BR`) to confirm our `₹89–₹99` Starter Express and `₹199–₹249` No-Ads Pass hit the exact sweet spot vs rivals.
- [ ] **India UPI / Tax Display Check:** Verify Play Console & App Store Connect tax-inclusive display prices (`18% GST`) for every SKU in `catalog.ts` (`starter_express` should display cleanly at or below `₹99`).
- [ ] **Competitor Interstitial Cadence (Fresh Install):** Run 5 minutes of *Tiny Rails* and *Idle Miner Tycoon* on a fresh device/profile to capture screenshot proof for our anti-forced-ad ASO positioning copy (*"Zero Forced Ads — Every Video Is Optional"*).
- [ ] **AdMob Mediation Demand Partners (T3/India):** Confirm latest recommended India/APAC bidding adapters inside AdMob Console (e.g., Unity Ads, Liftoff/Vungle, Mintegral, InMobi) and verify `app-ads.txt` lines match active bidders.
- [ ] **App Review Check on `free_gems_ad` Messaging:** Confirm Store Review screenshots show crystal-clear distinction between *"Instant 1-Tap Boosts"* and *"Sponsor-supported Free Gems"* on `no_ads_pass`.

---

*Prepared by `@market-rival-analyst` — Ironline Tycoon: Rail Empire Studio Team.*
