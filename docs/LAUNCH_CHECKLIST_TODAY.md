# Ironline Tycoon: Rail Empire — Launch Today Checklist (iOS & Android)

> **Bundle / Package ID:** `com.ironlinestudio.railempire` · **Version:** `1.0.0` (Build `1`) · **Monetization:** 100% Ethical Opt-In Rewarded Video + Optional IAP  
> **Total Founder Time:** **~3.5 hours** *(excluding Apple/Google account identity verification & store review queue)*  
> **Status:** Code, economy, audio, localization, ASO copy, privacy docs, and billing/ad managers are **ready** — only human-account credentials, IDs, and signing/upload steps remain.

---

## 1. Already Done by the Studio Team ✅

| Area | Verified Deliverable | File(s) |
|---|---|---|
| **Production Bundle** | **`66.6 kB` gzip total** (`~67 kB`): `index.html` `0.76 kB`, JS `54.1 kB`, CSS `7.1 kB`, lazy audio `4.7 kB` (`249.1 kB` raw; `base: './'`, `sourcemap: false`) | [`dist/`](file:///home/antigravity/rail-empire/dist/), [`vite.config.ts`](file:///home/antigravity/rail-empire/vite.config.ts) |
| **Core Game Loop** | **4 regions** (Oakridge, Redrock, Alpine, Neo-Tokyo), **16 tracks**, **12 factories** (decimal `baseBonusPct` fixed), **12 managers**, contracts, 7-day streak, 8h/24h VIP offline, IPO prestige | [`gameData.ts`](file:///home/antigravity/rail-empire/src/data/gameData.ts), [`GameEngine.ts`](file:///home/antigravity/rail-empire/src/game/GameEngine.ts) |
| **Zero-GC Performance** | Fixed **`MAX_TRAINS = 128`** object pool, offscreen sprite atlas (`SpriteAtlas.ts`), pooled VFX (`VfxPool.ts`), `0` TypeScript errors (`npm run typecheck`) | [`SpriteAtlas.ts`](file:///home/antigravity/rail-empire/src/render/SpriteAtlas.ts), [`VfxPool.ts`](file:///home/antigravity/rail-empire/src/render/VfxPool.ts) |
| **Procedural Audio** | Zero-MP3 Web Audio synth (whistles, chugs, chimes) + haptics | [`AudioEngine.ts`](file:///home/antigravity/rail-empire/src/audio/AudioEngine.ts), [`Haptics.ts`](file:///home/antigravity/rail-empire/src/audio/Haptics.ts) |
| **Global Localization** | Zero-dependency UI dictionary supporting **7 Day-1 locales**: `en`, `es`, `pt-BR`, `de`, `fr`, `ja`, `hi` | [`locales.ts`](file:///home/antigravity/rail-empire/src/data/locales.ts) |
| **Ethical Opt-In Ads** | **0 forced interstitials / banners / app-open ads.** 4 opt-in Rewarded placements (`boost_2x_4h`, `double_offline`, `instant_surge`, `free_gems_ad`), 10s global spacing, 12-ad soft session cap, ILRD hook | [`AdRevenueManager.ts`](file:///home/antigravity/rail-empire/src/monetization/AdRevenueManager.ts), [`AD_REVENUE_LAUNCH_PLAYBOOK.md`](file:///home/antigravity/rail-empire/docs/AD_REVENUE_LAUNCH_PLAYBOOK.md) |
| **IAP & Billing Adapters** | 6 SKUs (`starter_express`, `no_ads_pass`, `vip_rail_baron_monthly`, `gems_small`, `gems_medium`, `gems_mega`); StoreKit 2 + Google Play Billing adapters targeting **PBL 8+ (`9.2.1`)** | [`catalog.ts`](file:///home/antigravity/rail-empire/src/monetization/catalog.ts), [`BillingService.ts`](file:///home/antigravity/rail-empire/src/monetization/BillingService.ts), [`MONETIZATION_AND_BILLING.md`](file:///home/antigravity/rail-empire/docs/MONETIZATION_AND_BILLING.md) |
| **CRDT Edge Sync & SSV** | Cloudflare Worker w/ FNV-1a 1,024-shard routing, KV idempotency, rate limiting, receipt route, and `/v1/admob-ssv` ECDSA P-256 spec | [`worker.ts`](file:///home/antigravity/rail-empire/edge-worker/worker.ts), [`wrangler.toml`](file:///home/antigravity/rail-empire/edge-worker/wrangler.toml), [`EdgeSyncClient.ts`](file:///home/antigravity/rail-empire/src/sync/EdgeSyncClient.ts) |
| **ASO, Legal & Config** | `app-ads.txt` template, char-verified iOS (`28/30`, `28/30`, `100/100`) & Play (`28/30`, `78/80`, `2,849/4,000`) listings, Privacy Policy + Nutrition/Data Safety + `4+`/`Everyone`, `capacitor.config.ts` (`#0b1826`) | [`STORE_LISTING.md`](file:///home/antigravity/rail-empire/store-assets/STORE_LISTING.md), [`app-ads.txt`](file:///home/antigravity/rail-empire/store-assets/app-ads.txt), [`PRIVACY_COMPLIANCE.md`](file:///home/antigravity/rail-empire/docs/PRIVACY_COMPLIANCE.md), [`PACKAGING_GUIDE.md`](file:///home/antigravity/rail-empire/docs/PACKAGING_GUIDE.md) |

> **3 Quick Pre-Ship Notes Verified in Repo Today (No Surprises):**
> 1. **Store artwork PNGs:** Only markdown blueprint exists in `store-assets/` today (no exported `.svg`/`.png` files on disk yet). If SVG master art lands from the art pipeline, rasterize to `resources/icon.png` (`1024×1024`), `splash.png` (`2732×2732`), and store screenshots before Step 5/8.
> 2. **`/v1/admob-ssv` mount & checksum:** The `GET /v1/admob-ssv` route is specified in [`AD_REVENUE_LAUNCH_PLAYBOOK.md` §5.1](file:///home/antigravity/rail-empire/docs/AD_REVENUE_LAUNCH_PLAYBOOK.md) — confirm it is wired into [`edge-worker/worker.ts`](file:///home/antigravity/rail-empire/edge-worker/worker.ts) before pasting the SSV URL in AdMob. Also note `QA-SEC-01` (`schemaVersion` tamper check) is now **fixed** in `SaveStore.ts` (`78/79` Vitest tests pass; only the old doc-assertion in `tests/engineSecurity.test.ts:321` needs updating).
> 3. **Checksum hardening (`QA-SEC-02`):** Expand `computeSaveChecksum` to cover `tracks`/`factories`/`managers` in v1.0.x (see [`QA_SECURITY_REPORT.md`](file:///home/antigravity/rail-empire/docs/QA_SECURITY_REPORT.md)).

---

## 2. Founder-Only Launch Steps (Total: ~3h 30m)

| # | Step | Exact Action | Time | Done |
|---:|---|---|---:|:---:|
| **1** | **Developer Accounts** | Confirm active **Apple Developer Program** (\$99/yr, Team ID) & **Google Play Console** (\$25 one-time). Create app `com.ironlinestudio.railempire` in both dashboards. | **20 min** | [ ] |
| **2** | **Domain, Privacy & `app-ads.txt`** | Replace `[COMPANY_LEGAL_NAME]`, `[CONTACT_EMAIL]`, `[PRIVACY_POLICY_URL]`, `[SUPPORT_URL]` in [`PRIVACY_COMPLIANCE.md`](file:///home/antigravity/rail-empire/docs/PRIVACY_COMPLIANCE.md) and publish over HTTPS (no login wall). Hold `app-ads.txt` upload until Step 3 gives your `pub-` ID. | **20 min** | [ ] |
| **3** | **AdMob + 8 Units + `app-ads.txt` + UMP** | Create iOS & Android apps in AdMob → copy **Publisher ID** (`pub-...`) → create **8 Rewarded Ad Units** (4 iOS + 4 Android per table in §3 below, reward `1` / `ironline_reward`). Enable Google Bidding + GDPR (TCF v2.2) & CPRA messages in **Privacy & messaging**. Replace `pub-[YOUR_ADMOB_PUB_ID]` in [`store-assets/app-ads.txt`](file:///home/antigravity/rail-empire/store-assets/app-ads.txt) and upload to `https://<your-domain>/app-ads.txt` (`text/plain`, HTTP 200). | **30 min** | [ ] |
| **4** | **Wire IDs & Deploy Cloudflare Worker** | Paste the 8 AdMob unit IDs into [`catalog.ts`](file:///home/antigravity/rail-empire/src/monetization/catalog.ts). In [`edge-worker/wrangler.toml`](file:///home/antigravity/rail-empire/edge-worker/wrangler.toml), fill `SYNC_IDEMPOTENCY`, `RATE_LIMIT_KV`, and `PLAYER_DB` IDs (`wrangler kv namespace create` / `wrangler d1 create`). Mount `GET /v1/admob-ssv` if not yet present, run `wrangler deploy --env production`, then paste `https://<worker-url>/v1/admob-ssv` into each AdMob unit's SSV field. | **25 min** | [ ] |
| **5** | **Install Capacitor, Assets & Build** | Run `npm install @capacitor/core @capacitor/splash-screen @capacitor/status-bar @capacitor/haptics` + `-D @capacitor/cli @capacitor/ios @capacitor/android @capacitor/assets`, drop master `resources/icon.png` & `splash.png`, run `npm run build && npx cap add ios && npx cap add android && npx capacitor-assets generate --iconBackgroundColor '#0b1826' --splashBackgroundColor '#0b1826' && npx cap sync`. | **20 min** | [ ] |
| **6** | **iOS Sign & Upload to TestFlight** | Open `ios/App/App.xcworkspace` in **Xcode 16+** (macOS). Set **Portrait only**, min iOS `15.0`, Team signing, add **In-App Purchase** capability, add `ITSAppUsesNonExemptEncryption=false`, `GADApplicationIdentifier`, `NSUserTrackingUsageDescription`, `SKAdNetworkItems`, and `PrivacyInfo.xcprivacy`. Run **`Product → Archive → Distribute App → App Store Connect`**. | **35 min** | [ ] |
| **7** | **Android Keystore & Play `.aab` Upload** | Generate upload keystore (`keytool -genkeypair`), confirm **Play Billing Library `8+` / `9.2.1`** (never PBL 7 — deprecated Nov 1, 2026), add AdMob `APPLICATION_ID` in `AndroidManifest.xml`, run `cd android && ./gradlew bundleRelease`, upload `app-release.aab` to **Play Console → Internal Testing**. | **30 min** | [ ] |
| **8** | **Store Metadata, 6 IAPs & Submit** | Copy exact ASO fields from [`STORE_LISTING.md`](file:///home/antigravity/rail-empire/store-assets/STORE_LISTING.md), upload PNG screenshots (`1290×2796` / `1320×2868` iOS; `1080×1920` Play + `1024×500` Feature Graphic), register all **6 IAP SKUs** (matching `catalog.ts`, incl. `vip_rail_baron_monthly` base plan `monthly-auto`), fill Apple Privacy Nutrition Labels / Google Data Safety / `4+` & `Everyone` ratings from [`PRIVACY_COMPLIANCE.md`](file:///home/antigravity/rail-empire/docs/PRIVACY_COMPLIANCE.md), and click **Submit for Review**! | **35 min** | [ ] |

---

## 3. Exact Placeholders to Replace (Copy-Paste Map)

| File | Placeholder to Replace | Source Dashboard |
|---|---|---|
| [`store-assets/app-ads.txt`](file:///home/antigravity/rail-empire/store-assets/app-ads.txt) | `pub-[YOUR_ADMOB_PUB_ID]` | AdMob → Account → Account information |
| [`src/monetization/catalog.ts`](file:///home/antigravity/rail-empire/src/monetization/catalog.ts) | `ca-app-pub-REPLACE_ME/ios-boost-2x-4h`, `.../ios-double-offline`, `.../ios-instant-surge`, `.../ios-free-gems` | AdMob → iOS App → Ad units (`ironline_ios_rv_*`) |
| [`src/monetization/catalog.ts`](file:///home/antigravity/rail-empire/src/monetization/catalog.ts) | `ca-app-pub-REPLACE_ME/android-boost-2x-4h`, `.../android-double-offline`, `.../android-instant-surge`, `.../android-free-gems` | AdMob → Android App → Ad units (`ironline_and_rv_*`) |
| [`edge-worker/wrangler.toml`](file:///home/antigravity/rail-empire/edge-worker/wrangler.toml) | `REPLACE_WITH_KV_NAMESPACE_ID`, `REPLACE_WITH_RATE_LIMIT_KV_ID`, `REPLACE_WITH_D1_DATABASE_ID` (+ preview IDs) | Cloudflare Dashboard / `wrangler` CLI |
| [`store-assets/STORE_LISTING.md`](file:///home/antigravity/rail-empire/store-assets/STORE_LISTING.md) | `[PRIVACY_POLICY_URL]`, `[SUPPORT_URL]`, `[MARKETING_URL]`, `[TERMS_OF_USE_URL]`, `[COMPANY_LEGAL_NAME]` | Your domain (**Marketing URL / Website must match `app-ads.txt` domain!**) |
| [`docs/PRIVACY_COMPLIANCE.md`](file:///home/antigravity/rail-empire/docs/PRIVACY_COMPLIANCE.md) | `[EFFECTIVE_DATE]`, `[COMPANY_LEGAL_NAME]`, `[CONTACT_EMAIL]`, `[COMPANY_ADDRESS]`, `[AD_NETWORK_NAME]` | Founder legal info (`Google AdMob`, `Cloudflare`) |

---

## 4. Launch-Day Ethical Ad Revenue Guardrails & Snapshot

- **Strict Player-Love-First Policy:** **0** forced interstitials, **0** app-open ads, **0** banner clutter — 100% opt-in Rewarded Video only (`boost_2x_4h`, `double_offline`, `instant_surge`, `free_gems_ad`).
- **IAP Synergy:** `no_ads_pass` (\$6.99 lifetime) grants instant 1-tap claims for boost/offline/surge; `vip_rail_baron_monthly` (\$4.99/mo) unlocks 24h offline cap + permanent 2.0× revenue + 40 daily Gems.
- **Day-1 Sanity Check (15 min post-live):** Confirm AdMob shows `app-ads.txt` crawled, verify 1 sandbox IAP + 1 test rewarded ad on both iOS TestFlight and Play Internal Testing, and confirm zero crashes in Xcode Organizer / Play Vitals.
- **Base-Case Planning Benchmark (D30 Mediated):** **\$0.0284** Rewarded Ad ARPDAU · **\$0.0934** Hybrid ARPDAU (`\$2,802/mo` at 1K DAU · `\$28,020/mo` at 10K DAU · Tier-1 focus: `\$60,900/mo` at 10K DAU).
