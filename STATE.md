# Rail Empire: Ironline Tycoon — Studio STATE.md

> **Head of Game Studio / Lead Orchestrator:** Dev  
> **Mandate:** *Player Love First, Revenue Second* — 100% opt-in rewarded ad revenue, zero forced ads, zero dark patterns  
> **Target Platforms:** iOS (Apple App Store) & Android (Google Play Store, PBL 8+ / `9.2.1`) via Capacitor + Canvas2D  
> **Live Preview:** `http://localhost:4173` (active Vite preview server)  
> **Last Updated:** 2026-12-25  

---

## 1. Studio Status Overview

- **Current Phase:** **Launch-Ready RC1** (all core code, art, VFX, audio, 1B-CCU sync, Ad Revenue Manager, SSV endpoint, 7-language localization, QA & security fixes verified!)
- **Build Result:** `npm run build` **PASS (914ms, `0` TS errors)**
- **Bundle Size (gzip total):** **`71.14 kB`** (`index.html` `1.00 kB`, CSS `7.43 kB`, JS `58.05 kB`, lazy audio `4.66 kB`)
- **Automated Tests:** **`6/6` test files, `79/79` tests PASS** (`vitest run`, `1.66s`)

---

## 2. Active Subagent Roster (Removal Requires Explicit User Permission)

### Core Team (12)
1. `market-rival-analyst` — Rival Memos #1 & #2 delivered (`RIVAL_MEMO_1.md`, `RIVAL_MEMO_2_LAUNCH.md`)
2. `game-designer` — `GDD.md`, `gameData.ts`, **QA-ECON-01** & `mgr_omar` tuning fixed
3. `economy-balancer` — `math.ts` (O(1) bulk upgrades, `VIP_INCOME_MULT = 2.0`), `ECONOMY_MODEL.md`, 20/20 tests
4. `core-gameplay-dev` — `SaveStore.ts`, `GameEngine.ts` (128-train zero-GC pool), **QA-SEC-01** & **QA-GAME-01** fixed
5. `hyper-scale-architect` — `SCALE_ARCHITECTURE_1B.md`, `EdgeSyncClient.ts`, **QA-SEC-02** client checksum fixed
6. `ui-ux-designer` — `STYLE_UI.md`, `styles.css` + polish overrides fixing all browser playtest findings
7. `environment-train-artist` — `STYLE_WORLD_ART.md`, `SpriteAtlas.ts` (4 regions, 4 locos, 6 wagons, lazy-bake, 6/6 tests)
8. `motion-vfx-designer` — `STYLE_MOTION_VFX.md`, `VfxPool.ts` (420 particles, 96 coins, 64 texts, 8/8 tests)
9. `audio-sfx-engineer` — `AudioEngine.ts`, `Haptics.ts`, `AUDIO_DESIGN.md` (5/5 tests)
10. `monetization-billing-dev` — `catalog.ts`, `BillingService.ts`, `MONETIZATION_AND_BILLING.md` (PBL 8+/9.2.1 + ethical audit)
11. `qa-security-tester` — `tests/engineSecurity.test.ts` (31/31 tests), `QA_SECURITY_REPORT.md`
12. `aso-release-manager` — `STORE_LISTING.md`, `PRIVACY_COMPLIANCE.md`, `PACKAGING_GUIDE.md`, `LAUNCH_CHECKLIST_TODAY.md`

### Dynamic New Hires Logged (4)
13. **`ad-revenue-specialist`** — Dedicated exclusively to opt-in rewarded ad revenue: `AdRevenueManager.ts`, `AD_REVENUE_LAUNCH_PLAYBOOK.md`, `store-assets/app-ads.txt`, `tests/adRevenue.test.ts` (9/9 tests), wired live into `src/main.ts`
14. **`edge-cache-engineer`** — `GET /v1/admob-ssv` AdMob SSV endpoint, bit-for-bit `edge-worker/worker.ts` checksum parity (`a33adbe2`), `edge-worker/CACHE_HEADERS.md`
15. **`shader-lighting-artist`** — Vector store artwork (`store-assets/app-icon-1024.svg`, `feature-graphic-1024x500.svg`, `splash-1280.svg`, `ASSET_EXPORT_GUIDE.md`) — **XML-verified & visually inspected via headless Chrome**
16. **`localization-specialist`** — 7-language pack (`src/data/locales.ts`: EN, ES, PT-BR, DE, FR, JA, HI) + `store-assets/LOCALIZED_LISTINGS.md`

### Built-in Browser Verifiers
- `browser` — Pass #1 completed across iPhone `390×844`, Android `360×800`, desktop `1280×800`; Pass #2 verifying all UI polish fixes right now.

### Removal Requests Log
- *(None executed — 2 earlier errored duplicate instances from a temporary quota limit remain untouched awaiting user permission.)*

---

## 3. Fixed Bugs & Security Hardening Log

- **QA-ECON-01 (High — FIXED):** Converted all 12 factories' `baseBonusPct` from whole numbers (`15..75`) to decimal fractions (`0.15..0.75`).
- **QA-ECON-02 (Medium — FIXED):** Tuned `mgr_omar` offline cap bonus from `0.15h` to `0.5h/rank` (`+3.0h` max at rank 6) and formatted `.toFixed(1)`.
- **QA-SEC-01 (High — FIXED):** `SaveStore.loadSave` enforces `computeSaveChecksum` unconditionally before migration (blocks forged `schemaVersion: 2`).
- **QA-SEC-02 (High — FIXED):** Expanded `computeSaveChecksum` in both `EdgeSyncClient.ts` and `edge-worker/worker.ts` (bit-for-bit match `a33adbe2`) to cover `tracks`, `factories`, `managers`, `contracts`, `dailyStreak`, `activeBoostSec`, and `lastSavedAt`.
- **QA-GAME-01 (Low — FIXED):** Removed `|| true` in `GameEngine.unlockRegion` so auto-dispatch requires hiring the region's manager.
- **UI-01..UI-07 (Browser Pass #1 — FIXED):** Inline SVG favicon (`0` console errors), fixed vertically crushed Shop/VIP/Goals cards (`flex: 0 0 auto`), inline shop badges (zero button overlap), vertical IPO card layout, 2-line region pills, visible `💎` gem icon, bright HUD buttons, corner daily red dot, plain counts on non-cash contracts, clean sliding toggle switches, sandbox-gated `Est. Ad Rev`, and Apple 3.1.2 auto-renewal disclosure under VIP button.

---

## 4. Performance & Scale Benchmarks

- **Cold Start (Browser Pass #1):** **`6ms`** (target `< 1,500ms`)
- **Frame Time (Browser Pass #1):** **`0.6ms`**, **`59 FPS`** (target `< 16.6ms` / `60–120 FPS`)
- **100+ Active Trains Stress Test:** `600` frames simulated (`100 <= activeTrains <= 128`, `poolDrops === 0`, zero `NaN`/`Infinity` even at `5.5e30` cash)
- **Total Production Bundle (gzip):** **`71.14 kB`** (zero runtime dependencies)
- **Edge Sync Scale:** `1,024 × 64 = 65,536` FNV-1a shards, local-first `< 1ms` loop, CRDT save merge, `GET /v1/admob-ssv` SSV handler

---

## 5. Launch-Day Readiness (Action Needed Only from Founder)

See [`docs/LAUNCH_CHECKLIST_TODAY.md`](docs/LAUNCH_CHECKLIST_TODAY.md) for the 8-step guide (~3.5h human console setup):
1. Apple Developer Program & Google Play Console accounts
2. AdMob Publisher ID + 8 Rewarded Ad Unit IDs + host `app-ads.txt`
3. Cloudflare Worker deploy (`wrangler.toml` KV/D1 IDs + `/v1/admob-ssv` live key verification)
4. Store signing certs (Xcode) & upload keystore (Android AAB with **PBL 8+ / `9.2.1`**)
5. Swap live `LocalizedProduct.formattedPrice` from native StoreKit 2 / Play Billing before final review submission
