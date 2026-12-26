# Ironline Tycoon: Rail Empire

Portrait (9:16) one-handed mobile Train & Logistics Business Tycoon built with **zero runtime dependencies**, locked **60–120 FPS** zero-GC object pools, procedural Web Audio + Haptics, offline-first CRDT edge sync, and **100% ethical opt-in rewarded ad revenue** (zero forced interstitials or banner ads).

## Play Live & Install on Your Phone (PWA)
- Live Web/PWA build auto-deploys via GitHub Pages on every push to `main`:
  `https://narularajat75-netizen.github.io/ironline-tycoon/`
- **Install on iPhone:** Open in Safari → Share → **Add to Home Screen**
- **Install on Android:** Open in Chrome → Menu → **Install app / Add to Home Screen**

## One-Click Cloud Android APK/AAB Build (No Android Studio Needed)
1. Go to the **Actions** tab on GitHub.
2. Select **Build Android APK & AAB (Capacitor Cloud Build)** → **Run workflow**.
3. Download **`ironline-tycoon-android-debug-apk`** to install straight on your Android phone, or **`ironline-tycoon-android-release-aab`** for Google Play signing.

## iOS Simulator & Unsigned Archive (macOS / GitHub Actions)
1. Local Mac: `npm ci && npm run build && npx cap sync ios && npx cap run ios`
2. Cloud: **Actions → Build iOS (Capacitor, unsigned)** builds a Simulator `.app` and an unsigned Release archive.
3. App Store signing still needs your Apple Developer account. See [`docs/IOS_APP_STORE_OWNER.md`](docs/IOS_APP_STORE_OWNER.md).

## Key Features
- **4 Regions & Locomotive Eras:** Oakridge Valley (Steam) → Redrock Canyon (Diesel) → Alpine Express (Electric) → Neo-Tokyo Megacity (Maglev)
- **16 Tracks, 12 Factories & 12 Rail Managers** (auto-dispatch, speed, cargo value, discount, offline cap, surge chance)
- **O(1) Bulk Upgrades:** `x1 | x10 | x100 | MAX`
- **Tap-to-Boost Overdrive**, **Cargo Surge / Market Dip / Golden Express** live events, **8 rotating Contracts**, **7-Day Daily Streak**, **Rail Baron IPO Prestige**, and **8h Free / 24h VIP** offline earnings
- **Ethical Monetization:** Zero forced ads, 4 opt-in rewarded video placements (`AdRevenueManager.ts` + AdMob/MAX/LevelPlay ILRD), No-Ads Forever + Instant Claim, VIP Rail Baron Pass (`2.0×` permanent revenue + `24h` offline cap), StoreKit 2 & Google Play Billing Library 8+ (`9.2.1`) adapters
- **1B-CCU Edge Sync Blueprint:** Local-first `< 1ms` loop + FNV-1a sharded Cloudflare Worker (`edge-worker/worker.ts`) with `POST /v1/sync`, `POST /v1/validate-receipt`, and `GET /v1/admob-ssv`
- **7-Language Pack:** EN, ES, PT-BR, DE, FR, JA, HI (`src/data/locales.ts`)

## Local Development
```bash
npm install
npm run dev      # local dev server
npm test         # 79 Vitest tests (economy, 100+ train stress, anti-cheat, CRDT, ad revenue, audio, VFX, atlas)
npm run build    # strict TypeScript + Vite production build (~71 kB gzip)
```

## Launch Docs
- [`docs/LAUNCH_CHECKLIST_TODAY.md`](docs/LAUNCH_CHECKLIST_TODAY.md) — Exact founder steps for App Store, Google Play & AdMob
- [`docs/AD_REVENUE_LAUNCH_PLAYBOOK.md`](docs/AD_REVENUE_LAUNCH_PLAYBOOK.md) — Mediation, UMP/ATT consent, SSV & revenue math
- [`docs/PACKAGING_GUIDE.md`](docs/PACKAGING_GUIDE.md) — Capacitor iOS & Android signing/submission guide
- [`docs/IOS_APP_STORE_OWNER.md`](docs/IOS_APP_STORE_OWNER.md) — iOS build status, test AdMob IDs, and App Store steps only the owner can do
- [`store-assets/`](store-assets/) — App icons, feature graphic, splash, `app-ads.txt`, ASO listings (EN + 6 locales)
