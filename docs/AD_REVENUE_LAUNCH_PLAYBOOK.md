# Ironline Tycoon: Rail Empire — Ad Revenue Launch Playbook

> **Owner:** `@ad-revenue-specialist`  
> **App ID / Bundle ID:** `com.ironlinestudio.railempire`  
> **Source Modules:** [`AdRevenueManager.ts`](../src/monetization/AdRevenueManager.ts) • [`catalog.ts`](../src/monetization/catalog.ts) • [`BillingService.ts`](../src/monetization/BillingService.ts) • [`worker.ts`](../edge-worker/worker.ts)  
> **Ad Template:** [`store-assets/app-ads.txt`](../store-assets/app-ads.txt)  
> **Policy Mandate:** **Player-Love-First — ZERO forced interstitials, pop-ups, app-open ads, or banners.** 100% opt-in Rewarded Video only.

---

## 1. Ethical Ad Revenue Architecture (Zero Forced Ads)

*Ironline Tycoon: Rail Empire* treats player attention as a scarce, high-value asset. Industry data on idle/tycoon games consistently shows that forced interstitials spike D1–D7 churn while degrading review ratings and LTV. Our v1.0 launch runs **exclusively opt-in Rewarded Video placements** that players willingly tap for clear, generous utility:

| Placement ID | Reward | Cooldown | Daily Cap | Instant w/ No-Ads Pass? | Expected Share of Ad Impressions |
|---|---|---:|---:|---|---:|
| `boost_2x_4h` | +4h of 2× revenue (stacks to 24h) | 15s | 6 / day | Yes | **40%** |
| `double_offline` | 2× offline earnings claim (8h free / 24h VIP) | 0s (event-gated) | Uncapped | Yes | **28%** |
| `instant_surge` | 3× Cargo Surge for 3 minutes | 300s (5m) | 8 / day | Yes | **18%** |
| `free_gems_ad` | +15 Free Gems (up to 75/day) | 120s (2m) | 5 / day | No (protects gem economy) | **14%** |

**Post-Launch A/B Test Candidates** *(defined in [`AdRevenueManager.ts`](../src/monetization/AdRevenueManager.ts) as `OPTIONAL_AB_PLACEMENTS`, not yet in `catalog.ts`)*:
- **`mystery_cargo_crate`**: Subtle floating depot whistle crate (10m cooldown, 4/day cap) — tests **+12–20% impressions/DAU** with zero interruption.
- **`manager_express_rush`**: Optional 30m manager/boost prep skip inside the Managers drawer (15m cooldown, 3/day cap) — tests mid-session monetization of power users.

**Runtime Fatigue Guards** enforced by [`AdRevenueManager`](../src/monetization/AdRevenueManager.ts):
- Per-placement cooldowns & UTC daily caps (`00:00 UTC` rollover).
- Minimum **10s global spacing** between consecutive completed rewarded videos.
- Soft **12-ad session fatigue cap** to keep long play sessions joyful and ad-burn-free.
- `zeroForcedAdsEnforced: true` invariant baked into the telemetry snapshot.

---

## 2. AdMob + Mediation Setup (Google Bidding + Hybrid Waterfall)

For launch **today**, start with **Google AdMob Mediation** as primary (fastest store launch, native UMP consent, built-in Google Bidding, direct SSV support). Once daily impressions cross **50K/day**, evaluate A/B testing **AppLovin MAX** or **Unity LevelPlay** as the primary mediation shell.

### 2.1 Recommended Launch-Day Stack

```mermaid
flowchart TD
    APP["Ironline Tycoon Client<br/>(AdMobRewardedAdAdapter + AdRevenueManager)"] --> UMP["Google UMP Consent (GDPR/CPRA)<br/>+ iOS ATT Soft Pre-Prompt"]
    UMP --> MED["AdMob Mediation Auction<br/>(Rewarded Video ONLY)"]

    subgraph BID["Real-Time Bidding (Zero Latency Penalty)"]
        B1["Google Bidding (AdMob)"]
        B2["AppLovin Bidding"]
        B3["Unity Ads Bidding"]
        B4["Meta Audience Network"]
        B5["Liftoff (Vungle) / Mintegral"]
    end

    subgraph WF["Targeted Hybrid Waterfall Floors (Optional Fallback)"]
        W1["High Floor: $25+ eCPM (T1 iOS/Android)"]
        W2["Mid Floor: $12–$15 eCPM"]
        W3["All-Price Backfill (Auto eCPM)"]
    end

    MED --> BID
    BID -->|"If no bid beats floor"| WF
    MED -->|"onPaidEvent (ILRD)"| ILRD["AdRevenueManager.handleAdMobPaidEvent()"]
    MED -->|"Reward Earned Callback"| SSV["Cloudflare Worker<br/>POST /v1/admob-ssv"]
```

### 2.2 Exact Ad Unit Naming Convention (AdMob Console)

Create **8 Rewarded Ad Units** total (**4 iOS + 4 Android**), strictly format **Rewarded**:

| Platform | Placement ID | Recommended Console Name | `catalog.ts` Placeholder to Replace |
|---|---|---|---|
| iOS | `boost_2x_4h` | `ironline_ios_rv_boost_2x_4h` | `ca-app-pub-REPLACE_ME/ios-boost-2x-4h` |
| iOS | `double_offline` | `ironline_ios_rv_double_offline` | `ca-app-pub-REPLACE_ME/ios-double-offline` |
| iOS | `instant_surge` | `ironline_ios_rv_instant_surge` | `ca-app-pub-REPLACE_ME/ios-instant-surge` |
| iOS | `free_gems_ad` | `ironline_ios_rv_free_gems` | `ca-app-pub-REPLACE_ME/ios-free-gems` |
| Android | `boost_2x_4h` | `ironline_and_rv_boost_2x_4h` | `ca-app-pub-REPLACE_ME/android-boost-2x-4h` |
| Android | `double_offline` | `ironline_and_rv_double_offline` | `ca-app-pub-REPLACE_ME/android-double-offline` |
| Android | `instant_surge` | `ironline_and_rv_instant_surge` | `ca-app-pub-REPLACE_ME/android-instant-surge` |
| Android | `free_gems_ad` | `ironline_and_rv_free_gems` | `ca-app-pub-REPLACE_ME/android-free-gems` |

> **Reward Settings in Console:** Set every ad unit reward amount to `1`, reward item to `ironline_reward`, and **enable Server-Side Verification (SSV)** with your Cloudflare Worker callback URL once deployed (see Section 5).

### 2.3 Mediation Group Configuration (Day 1 vs Day 30)

1. **Day 1 (Launch Lean — Bidding First):**
   - Enable **Google Bidding** (default) + link **AppLovin**, **Unity Ads**, **Liftoff (Vungle)**, and **Mintegral** bidding adapters.
   - Keep **one single hybrid Mediation Group** per platform targeting all 4 rewarded ad units.
   - Disable **frequency capping** in AdMob console (our client [`AdRevenueManager`](../src/monetization/AdRevenueManager.ts) already enforces stricter, fairer per-placement caps + 10s spacing).
   - Enable **eCPM floor: Google-optimized (All prices)** on Day 1 to guarantee **95%+ fill rate** while cold-starting buyer demand.
2. **Day 14–30 (Yield Optimization):**
   - Split mediation groups into **Geo Tier-1** (`US, CA, UK, AU, DE, JP, KR, CH, NO, SE`), **Tier-2**, and **Tier-3**.
   - Add 2–3 manual waterfall line items ONLY where partner bidding isn't supported in a key geo (e.g., high floor \$25, mid floor \$12), keeping total waterfall calls <= 5 so ad preloading stays instant (<1.5s).
   - Turn on **ILRD (`onPaidEvent`)** forwarding to Firebase Analytics / MMP to optimize UA campaigns on **tROAS**.
   - Optional **AppLovin MAX / Unity LevelPlay A/B test** at 50K+ daily impressions: run a 50/50 split on new installs measuring **ARPDAU + Fill Rate + D7 Retention**.

---

## 3. eCPM Benchmarks, ARPDAU Model & Revenue Math

### 3.1 Realistic Rewarded Video eCPM Benchmarks (Mobile Tycoon / Idle)

> All figures below are **planning benchmarks** (USD per 1,000 completed impressions) reflecting blended iOS + Android casual/idle games with Google Bidding + 3–4 mediation bidders. Sandbox default in [`AdRevenueManager.ts`](../src/monetization/AdRevenueManager.ts) is **`$18.00` (T1)**.

| Geo Tier | Representative Markets | Day-1 Cold Start eCPM | Day-30 Mediated eCPM | iOS / Android Range | Default in `AdRevenueManager` |
|---|---|---:|---:|---:|---:|
| **Tier 1 (T1)** | US, CA, UK, AU, DE, JP, KR, CH, NO, SE | \$11.00 – \$16.00 | **\$18.00 – \$26.00** | iOS: \$20–\$30 · And: \$13–\$20 | **`$18.00`** |
| **Tier 2 (T2)** | FR, ES, IT, NL, PL, BR, MX, TW, SG, AE | \$4.00 – \$6.00 | **\$6.50 – \$9.50** | iOS: \$7–\$12 · And: \$4.5–\$7.5 | **`$6.50`** |
| **Tier 3 (T3)** | IN, ID, PH, VN, TH, EG, NG, PK, RoW | \$1.00 – \$1.60 | **\$1.80 – \$2.80** | iOS: \$2.2–\$3.8 · And: \$1.2–\$2.2 | **`$1.80`** |

**Blended Global Mix Assumption (typical organic + paid launch):** 35% T1 / 30% T2 / 35% T3 → blended eCPM ≈ **\$8.88** *(T1-heavy paid UA mix 70/20/10 → **\$14.08**)*.

### 3.2 ARPDAU Model (Rewarded-Only vs Rewarded + IAP Hybrid)

| Scenario | Avg Opt-In RV Views / DAU | Blended eCPM | Rewarded Ad ARPDAU | IAP ARPDAU (catalog.ts SKUs) | Total Blended ARPDAU |
|---|---:|---:|---:|---:|---:|
| **Conservative (Global Organic, D1)** | 2.4 | \$6.50 | **\$0.0156** | \$0.0300 | **\$0.0456** |
| **Base Case (Global Mix, D30 Mediated)** | 3.2 | \$8.88 | **\$0.0284** | \$0.0650 | **\$0.0934** |
| **Tier-1 Target (US/UK/CA/AU/JP Focus)** | 3.5 | \$18.00 | **\$0.0630** | \$0.1400 | **\$0.2030** |
| **High-Engagement + A/B Placements** | 4.3 | \$18.00 | **\$0.0774** | \$0.1800 | **\$0.2574** |

> *Notes on IAP synergy:* Our [`no_ads_pass`](../src/monetization/catalog.ts) (\$6.99 lifetime) removes video friction for players who value instant 1-tap claims (`boost_2x_4h`, `double_offline`, `instant_surge`), converting non-ad-watchers into high-margin buyers (**\$5.94 net** after 15% small-business store fee ≈ **330 T1 rewarded ad impressions** worth of instant LTV pulled forward on Day 1). Meanwhile, `vip_rail_baron_monthly` (\$4.99/mo) and `starter_express` (\$2.99) lift blended ARPDAU far beyond rewarded-only ceilings.

### 3.3 Revenue Projections at 1K / 10K / 100K / 1M DAU (Base Case vs Tier-1 Target)

*Formulas:*  
- Daily Revenue = `DAU × ARPDAU`  
- Monthly (30d) = `Daily × 30`  
- Annual (365d) = `Daily × 365`  
*(Note: Ad revenue is reported net of ad-network rev-share; IAP figures shown gross before 15%/30% store fees.)*

#### A. Rewarded-Video Ad Revenue ONLY (100% Opt-In)

| Scale (DAU) | Global Base (\$0.0284 ARPDAU) / Day | / Month (30d) | / Year (365d) | Tier-1 Focus (\$0.0630 ARPDAU) / Day | / Month (30d) | / Year (365d) |
|---:|---:|---:|---:|---:|---:|---:|
| **1,000** | \$28.40 | \$852 | \$10,366 | \$63.00 | \$1,890 | \$22,995 |
| **10,000** | \$284.00 | \$8,520 | \$103,660 | \$630.00 | \$18,900 | \$229,950 |
| **100,000** | \$2,840.00 | \$85,200 | \$1,036,600 | \$6,300.00 | \$189,000 | \$2,299,500 |
| **1,000,000** | \$28,400.00 | \$852,000 | \$10,366,000 | \$63,000.00 | \$1,890,000 | \$22,995,000 |

#### B. Hybrid Total Revenue (Rewarded Ads + `catalog.ts` IAP Gross)

| Scale (DAU) | Global Base (\$0.0934 ARPDAU) / Day | / Month (30d) | / Year (365d) | Tier-1 Focus (\$0.2030 ARPDAU) / Day | / Month (30d) | / Year (365d) |
|---:|---:|---:|---:|---:|---:|---:|
| **1,000** | \$93.40 | \$2,802 | \$34,091 | \$203.00 | \$6,090 | \$74,095 |
| **10,000** | \$934.00 | \$28,020 | \$340,910 | \$2,030.00 | \$60,900 | \$740,950 |
| **100,000** | \$9,340.00 | \$280,200 | \$3,409,100 | \$20,300.00 | \$609,000 | \$7,409,500 |
| **1,000,000** | \$93,400.00 | \$2,802,000 | \$34,091,000 | \$203,000.00 | \$6,090,000 | \$74,095,000 |

---

## 4. Consent & Privacy UX: Google UMP (GDPR/TCF v2.2/CPRA) + iOS ATT

Getting consent order right maximizes **ethical ad fill rate** (+30–50% higher eCPM on consenting T1 users vs non-personalized ads) while staying 100% compliant with Apple App Review Guidelines, GDPR, UK GDPR, and US State Privacy Laws (CPRA).

### 4.1 Exact Consent Sequence (Never Fire Both System Pop-Ups Cold)

```mermaid
sequenceDiagram
    participant P as Player
    participant G as Ironline Game
    participant UMP as Google UMP SDK
    participant ATT as iOS ATT Prompt
    participant AD as AdMob SDK

    P->>G: First Launch
    G->>UMP: requestConsentInfoUpdate()
    alt EEA / UK / Switzerland / US State Privacy required
        UMP-->>P: Show IAB TCF v2.2 / CPRA Form (before ads)
        P-->>UMP: Consent / Manage Options
    end
    Note over G,P: Let player enjoy core loop first (dispatch 1st train / 2–3 min)
    G->>P: iOS ONLY: Friendly Soft Pre-Prompt Card
    P-->>G: Taps "Continue" (never block if they skip)
    G->>ATT: ATTrackingManager.requestTrackingAuthorization()
    ATT-->>G: Authorized / Denied
    G->>AD: initialize() ONLY when UMP canRequestAds == true
    AD-->>G: Preload rewarded placements
```

### 4.2 High-Converting, Ethical iOS ATT Soft Pre-Prompt Copy

**Rules (Apple Guideline 5.1.2(i) — zero coercion, no incentives for tracking):**
- Never offer Gems/boosts/cash in exchange for tapping "Allow Tracking".
- Never display a fake/pre-selected "Allow" button pointing at the system dialog.
- Use honest, clear benefit copy and let players decline gracefully.

**Recommended Pre-Prompt Card:**
> **Title:** Keep Ironline Free & Fair  
> **Body:** We never show forced pop-up ads. If you tap an optional reward video, allowing tracking lets sponsors show more relevant ads instead of repetitive ones—helping keep Ironline 100% free to play.  
> **Primary Button:** `Continue` *(opens the native Apple ATT dialog)*  
> **Footnote:** You can change this anytime in iOS Settings → Privacy & Security → Tracking.

**Required `Info.plist` key (`NSUserTrackingUsageDescription`):**
```xml
<key>NSUserTrackingUsageDescription</key>
<string>Your permission lets sponsors show more relevant optional rewarded video ads. Ironline never forces pop-up ads and you can play fully without allowing tracking.</string>
```

### 4.3 Google UMP Setup Checklist

1. In **AdMob Console → Privacy & messaging**:
   - Create a **European regulations (GDPR / IAB TCF v2.2)** message covering `Ironline Tycoon: Rail Empire` (iOS + Android).
   - Enable **"Do not consent"** button (mandatory in EEA/UK/France) alongside "Consent" and "Manage options".
   - Create a **US state regulations (CPRA / Virginia / Colorado / etc.)** message ("Do Not Sell or Share My Personal Information").
   - Link your hosted Privacy Policy URL (from [`docs/PRIVACY_COMPLIANCE.md`](PRIVACY_COMPLIANCE.md)).
2. Expose a **"Privacy Options"** button inside the in-game **Settings** modal whenever `consentInformation.privacyOptionsRequirementStatus == REQUIRED` (mandatory Google UMP compliance check).
3. In [`AdMobRewardedBridgeContract`](../src/monetization/BillingService.ts), gate `MobileAds.initialize()` behind `canRequestAds === true`. Even if a user declines personalized ads, AdMob still serves **contextual / non-personalized Rewarded Video** (`npa=1`) so players can still earn every reward!

---

## 5. Server-Side Verification (SSV) Security Design (Matching `edge-worker/worker.ts`)

Rewarded ads — especially `free_gems_ad` (+15 Gems/ad, up to 75/day) — must be protected against client-side reward spoofing before production scale. Our [`BillingService.ts`](../src/monetization/BillingService.ts) already sends:
- `serverSideVerificationUserId: playerId`
- `serverSideVerificationCustomData: JSON.stringify({ placementId, ts })`

### 5.1 Proposed Edge Worker Route: `GET /v1/admob-ssv`

AdMob calls your callback URL via HTTP **GET** with signed query parameters (`ad_network`, `ad_unit`, `custom_data`, `key_id`, `reward_amount`, `reward_item`, `signature`, `timestamp`, `transaction_id`, `user_id`). Align this directly with the existing helpers inside [`edge-worker/worker.ts`](../edge-worker/worker.ts):

1. **Public Key Fetch & Cache:**
   - Fetch Google's rotating ECDSA P-256 public keys from `https://gstatic.com/admob/reward/verifier-keys.json`.
   - Cache in `SYNC_IDEMPOTENCY` KV (or isolate memory) for **24 hours** (Google rotates keys with overlap).
2. **Exact Signature Verification (Web Crypto API — zero npm deps):**
   - Extract raw query string **before** `&signature=`.
   - Verify base64url-decoded `signature` against the UTF-8 query bytes using `crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, data)` with the key matching `key_id`.
   - Reject HTTP `403` immediately if `signature` or `key_id` is missing/invalid.
3. **Replay / Idempotency Protection:**
   - Route to shard using existing **`computeShardId(user_id)`** (FNV-1a 32-bit, matching [`worker.ts`](../edge-worker/worker.ts)).
   - Check `SYNC_IDEMPOTENCY.get('ssv:' + shardId + ':' + transaction_id)`. If present, return HTTP `200` with `{ ok: true, deduplicated: true }` without double-granting.
4. **Cap & Placement Validation:**
   - Parse `custom_data` JSON (`placementId`, `ts`). Validate `placementId` against the allowed allow-list (`boost_2x_4h`, `double_offline`, `instant_surge`, `free_gems_ad`).
   - Check UTC daily cap server-side in `PLAYER_DB` (D1) before recording the verified credit (e.g., max `5/day` for `free_gems_ad`).
   - Persist `ssv:{shardId}:{transaction_id}` with 24h–7d TTL (`IDEMPOTENCY_TTL_SEC`).
5. **Rate Limiting:**
   - Reuse existing `checkRateLimit(env, env.RECEIPT_RATE_LIMITER, 'ssv:' + user_id, 20)` so spoofed spam bursts are dropped at the edge.
6. **Client Polling / Confirmation UX:**
   - For low-abuse rewards (`boost_2x_4h`, `double_offline`, `instant_surge`), grant immediately on SDK `onUserEarnedReward` for snappy 0ms feel and audit asynchronously via SSV.
   - For hard-currency `free_gems_ad`, mark the grant pending briefly (optimistic UI with toast) or verify the latest `transaction_id` against `/v1/admob-ssv` ledger before committing to `SaveStateV1.gems`.

---

## 6. `app-ads.txt` & Apple `SKAdNetworkItems` Checklist

### 6.1 `app-ads.txt` Hosting Checklist
- [ ] Open [`store-assets/app-ads.txt`](../store-assets/app-ads.txt) and replace `pub-[YOUR_ADMOB_PUB_ID]` with your real 16-digit AdMob publisher ID (`pub-1234567890123456`).
- [ ] Uncomment & fill ONLY the mediation networks you actually enabled (copying exact `DIRECT`/`RESELLER` lines from each portal).
- [ ] Deploy to the **root** of your developer domain: `https://[YOUR_DEVELOPER_DOMAIN]/app-ads.txt` (HTTPS, HTTP 200, `Content-Type: text/plain`, no auth wall, no robots.txt block).
- [ ] Enter the **exact same domain** in:
  - **App Store Connect → App Information → Marketing URL**
  - **Google Play Console → Grow → Store presence → Store settings → Website**
- [ ] Verify with `curl -i https://[YOUR_DEVELOPER_DOMAIN]/app-ads.txt` (confirm `200 OK` and clean text lines).
- [ ] Confirm green **"Authorized"** checkmark in **AdMob Console → Apps → `app-ads.txt`** (usually updates within 24h after store listing goes live).

### 6.2 Apple `SKAdNetworkItems` (`ios/App/App/Info.plist`) Checklist
Without `SKAdNetworkItems`, iOS buyers cannot attribute installs from your rewarded video ads — cutting iOS Tier-1 eCPM by **20–40%**.
- [ ] Add Google's official `SKAdNetworkIdentifier` list directly from Google's current AdMob iOS docs (`developers.google.com/admob/ios/privacy/strategies#skadnetwork`), starting with Google's core ID (`cstr6suwn9.skadnetwork`).
- [ ] Merge the official `SKAdNetworkIdentifier` XML entries for every active mediation bidder you enable (AppLovin, Unity Ads, Meta Audience Network, Liftoff/Vungle, Mintegral, Pangle, InMobi, Chartboost).
- [ ] Deduplicate all `<string>*.skadnetwork</string>` entries in `Info.plist` (all lowercase!).
- [ ] Validate `Info.plist` syntax in Xcode or with `plutil -lint ios/App/App/Info.plist` before archiving.
- [ ] Re-verify `SKAdNetwork` entries once per quarter whenever upgrading native ad SDK adapters.

---

## 7. Today's Exact Step-by-Step Launch Checklist

### ✅ Already Built by Dev Team (Ready Right Now)
- [x] [`src/monetization/catalog.ts`](../src/monetization/catalog.ts) — 4 opt-in rewarded ad placements with honest copy, cooldowns, daily caps, and `instantWithNoAds` flags.
- [x] [`src/monetization/BillingService.ts`](../src/monetization/BillingService.ts) — `AdMobRewardedBridgeContract`, `AdMobRewardedAdAdapter` (with UMP init hook, preload, and SSV `customData`), plus `MockSandboxAdAdapter` for browser QA.
- [x] [`src/monetization/AdRevenueManager.ts`](../src/monetization/AdRevenueManager.ts) — Strict-TS ILRD normalizer (AdMob / AppLovin MAX / LevelPlay + sandbox `$18.00` T1 simulator), funnel metrics, ARPDAU estimator, fatigue/cooldown guards, UTC daily rollover, `localStorage` persistence (`ironline_ad_rev_v1`), and optional A/B placement metadata.
- [x] [`store-assets/app-ads.txt`](../store-assets/app-ads.txt) — Clean IAB-compliant template ready for Publisher ID swap.
- [x] [`edge-worker/worker.ts`](../edge-worker/worker.ts) — FNV-1a sharding, KV idempotency (`SYNC_IDEMPOTENCY`), and rate limiter (`RECEIPT_RATE_LIMITER`) ready to mount `GET /v1/admob-ssv`.
- [x] [`docs/PRIVACY_COMPLIANCE.md`](PRIVACY_COMPLIANCE.md) — Privacy Policy template + Apple/Google disclosure matrix.
- [x] [`tests/adRevenue.test.ts`](../tests/adRevenue.test.ts) — Unit tests verifying ILRD math, geo tiers, UTC rollover, funnel safety, fatigue guards, and zero NaN/negative bugs.

### 🔑 Exact Launch-Day Actions for You Before Store Submission
1. **Create AdMob Account & Apps**
   - Register **Ironline Tycoon: Rail Empire** for both **iOS** and **Android** (`com.ironlinestudio.railempire`).
   - Record your **Publisher ID** (`pub-XXXXXXXXXXXXXXXX`) and both **App IDs** (`ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY`).
2. **Create 8 Rewarded Ad Units** (exact table in Section 2.2) — verify format is strictly **Rewarded** (never Interstitial, Banner, or App Open).
3. **Swap Placeholders in Code & Native Config**
   - Replace `ca-app-pub-REPLACE_ME/...` in [`src/monetization/catalog.ts`](../src/monetization/catalog.ts) with your 8 real Ad Unit IDs (or inject via build-time env/remote config).
   - Inject your AdMob **App IDs** into `ios/App/App/Info.plist` (`GADApplicationIdentifier`) and `android/app/src/main/AndroidManifest.xml` (`com.google.android.gms.ads.APPLICATION_ID`).
   - **Never ship Google's sample/test IDs to production** — use official test IDs only in dev/staging builds!
4. **Install & Wire Native Ad Plugin**
   - Add `@capacitor-community/admob` (or custom Swift/Kotlin wrapper implementing `AdMobRewardedBridgeContract` + `onPaidEvent` forwarding into `adRevenueManager.handleAdMobPaidEvent(...)`).
   - Enable Google Bidding + mediation adapters (AppLovin, Unity Ads, Liftoff/Vungle) in AdMob Console.
5. **Configure UMP Consent + iOS ATT + `SKAdNetworkItems`**
   - Publish GDPR + US State Privacy messages in AdMob Console → Privacy & messaging.
   - Add `NSUserTrackingUsageDescription` and merged `SKAdNetworkItems` into `ios/App/App/Info.plist`.
6. **Publish `app-ads.txt`**
   - Replace `pub-[YOUR_ADMOB_PUB_ID]` in [`store-assets/app-ads.txt`](../store-assets/app-ads.txt) and upload to `https://[YOUR_DEVELOPER_DOMAIN]/app-ads.txt`.
7. **Enable SSV on Cloudflare Worker** *(recommended before scaling paid UA)*
   - Add `GET /v1/admob-ssv` handler per Section 5.1 to [`edge-worker/worker.ts`](../edge-worker/worker.ts) and paste the HTTPS endpoint into each AdMob Rewarded Ad Unit's SSV field.
8. **Run Pre-Submission Verification**
   - Test on real iOS + Android devices using **AdMob Ad Inspector** to verify Google Bidding fills, UMP form renders for EEA test geography, ATT pre-prompt appears after first train dispatch, `onPaidEvent` reports real micros to `AdRevenueManager`, and **zero forced ads ever appear**.

---

## 8. Post-Launch Monitoring & KPI Guardrails

| Metric | Healthy Launch Target | Action Trigger |
|---|---:|---|
| **Rewarded Fill Rate (T1)** | **≥ 95%** | < 90% → check `app-ads.txt`, UMP errors, or add backfill bidder |
| **Completion Rate (`completed / tapped`)** | **≥ 85%** | < 75% → check ad load latency or excessive >30s video creatives |
| **Opt-In RV Views / DAU** | **2.5 – 4.0** | < 1.8 → test `mystery_cargo_crate` / improve offer visibility (never force!) |
| **T1 Blended eCPM (D30)** | **\$18.00 – \$26.00** | < \$13.00 → verify `SKAdNetworkItems`, ATT opt-in UX, & bidding partners |
| **D1 / D7 Retention Impact** | **Neutral or Positive** | Negative dip on ad watchers → tighten fatigue caps or reduce `free_gems_ad` cooldown friction |
| **Crash / ANR Rate from Ad SDK** | **< 0.1%** | > 0.25% → pin/rollback offending mediation adapter immediately |
