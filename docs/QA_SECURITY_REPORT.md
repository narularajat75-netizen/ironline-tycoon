# QA, Stress & Security Audit Report — Ironline Tycoon: Rail Empire

**Auditor:** `@qa-security-tester`  
**Workspace:** `/home/antigravity/rail-empire`  
**Test Suite:** [`tests/engineSecurity.test.ts`](file:///home/antigravity/rail-empire/tests/engineSecurity.test.ts)  
**Target Modules:** `src/core/SaveStore.ts`, `src/game/GameEngine.ts`, `src/sync/EdgeSyncClient.ts`, `src/economy/math.ts`, `src/data/gameData.ts`  
**Overall Verdict:** **PASS (Automated Suite: 70/70 passed) — Hardening Required Before Release**

> [!NOTE]
> All **70 / 70** unit, stress, integration, and security tests pass in **1.28s** with zero crashes, zero pool leaks, and zero `NaN`/`Infinity` propagation. However, static auditing and targeted exploit probes uncovered **2 High-severity save-integrity gaps**, **1 High-severity economy scaling mismatch**, and **4 Medium/Low findings** that must be addressed before production store submission.

---

## 1. Automated Test Execution Summary

Command executed: `npx vitest run` (`vitest v2.1.9`, Node environment, headless `GameEngine` with mocked `localStorage`).

| Test File | Tests Passed | Duration | Status |
| --- | ---: | ---: | :---: |
| [`tests/engineSecurity.test.ts`](file:///home/antigravity/rail-empire/tests/engineSecurity.test.ts) | **31 / 31** | 184 ms | ✅ PASS |
| [`tests/economyMath.test.ts`](file:///home/antigravity/rail-empire/tests/economyMath.test.ts) | **20 / 20** | 32 ms | ✅ PASS |
| [`tests/VfxPool.test.ts`](file:///home/antigravity/rail-empire/tests/VfxPool.test.ts) | **8 / 8** | 20 ms | ✅ PASS |
| [`tests/SpriteAtlas.test.ts`](file:///home/antigravity/rail-empire/tests/SpriteAtlas.test.ts) | **6 / 6** | 99 ms | ✅ PASS |
| [`tests/audio.test.ts`](file:///home/antigravity/rail-empire/tests/audio.test.ts) | **5 / 5** | 69 ms | ✅ PASS |
| **TOTAL** | **70 / 70** | **1.28 s** (404 ms tests) | **✅ PASS** |

---

## 2. Coverage Matrix & Edge Cases Verified

### 2.1 Default Save Invariants (`src/core/SaveStore.ts`)
- Starter save (`createDefaultSave`) unlocks **only** `oak_t0` at Lv 1 (`trainCount: 1`, `autoDispatch: true`); all other 15 tracks and all 12 factories start locked at Lv 0.
- Starter balances verified: `cash: 25`, `lifetimeCash: 25`, `runCash: 25`, `gems: 50`, `prestigeShares: 0`, `ipoCount: 0`, `unlockedRegions: ['oakridge']`.
- Checksum matches canonical 8-char lowercase hex FNV-1a digest from `computeSaveChecksum`.
- Recursive finite-number scan confirms **zero `NaN` or `Infinity`** fields anywhere in the save object tree.
- `loadSave`, `persistSave`, and `resetSave` round-trip cleanly and never throw under `QuotaExceededError` / `SecurityError`.

### 2.2 Tamper Detection & Anti-Cheat (`src/core/SaveStore.ts`)
- Direct mutation of `cash`, `gems`, `prestigeShares`, `entitlements.vipActive`, or `entitlements.noAds` in `localStorage` without updating `checksum` returns **`tampered: true`**, `offlineElapsedSec: 0`, and safely resets to a starter save.
- Missing, empty, or fabricated checksums (`""`, `"deadbeef"`) return `tampered: true`.
- Corrupt JSON (`"{corrupt-json"`) and non-object JSON (`"42"`, `"[]"`, `"null"`, `"true"`) return `tampered: true` without throwing.
- Verified **two known checksum-boundary gaps** via targeted probe tests (`QA-SEC-01`, `QA-SEC-02` below).

### 2.3 Clock-Rollback / Time-Travel Exploit Blocking (`lastMonotonicMark`)
- Moving the device clock backward (`now < lastMonotonicMark`, tested with a 4-hour rollback) returns **`clockRollback: true`**, `offlineElapsedSec: 0`, and pins `lastMonotonicMark` to the high-water mark.
- Follow-up saves and small forward jumps that remain below the high-water mark continue to return `clockRollback: true` and `offlineElapsedSec: 0`.
- `GameEngine` instantiated after rollback produces `pendingOffline === null`, leaves `cash` unchanged, and rejects `claimOfflineEarnings(false)`.
- `calcOfflineEarnings` returns `$0` for negative, `NaN`, and `Infinity` elapsed seconds.

### 2.4 Offline Earnings Cap Verification (8h Free / 24h VIP + Manager Extra Hours)
- Free tier capped strictly at **8 hours** (`28,800s`) at `75%` efficiency (`earned = cps * 28800 * 0.75`, `wasCapped: true` on 12h/20h absences).
- VIP tier capped strictly at **24 hours** (`86,400s`) at `75%` efficiency (`wasCapped: true` on 36h/40h absences).
- Manager `mgr_omar` (`offline_cap`, `maxRank: 6`, `bonusPerRank: 0.15`) stacks `+0.9h` (`maxCapSec = 24.9 * 3600`); extreme values clamp cleanly at `MAX_OFFLINE_EXTRA_CAP_HOURS = 48`.
- End-to-end `GameEngine` offline modal:
  - Short absences (`< 30s`) do not trigger an offline claim modal.
  - Standard claim credits exact `Math.round(earned)`; double-claim returns `{ ok: false, payout: 0 }`.
  - 2× rewarded-ad claim credits `Math.round(earned * 2)`.

### 2.5 100+ Active Train Zero-Leak Stress Test & `1e30+` Late-Game Stability
- Unlocked all **4 regions** and all **16 tracks**, upgraded every track by `+100` levels (`8+` trains desired per track, `>= 128` total owned).
- Verified active train pool stays strictly bounded (`100 <= activeTrains <= MAX_TRAINS (128)`), with `trainPool.length === 128` identical object reference before and after simulation.
- Executed `stepSimulation(1 / 60)` for **600 frames (10 simulated seconds)**:
  - Completed well under the `2000ms` budget (entire `engineSecurity.test.ts` file including 31 tests ran in **184ms**).
  - `cash` and `cashPerSec` remained strictly finite and grew monotonically; `totalDeliveries` advanced cleanly.
  - `telemetry.poolDrops === 0`.
  - Every active train slot maintained `0 <= progress <= 1`, `direction ∈ {1, -1}`, and finite `speed >= 0`.
- Late-game `1e30+` torture test (`cash = 5.5e30`, `lifetimeCash = 9.2e31`, `prestigeShares = 10_000_000`, all tracks Lv 1000, factories Lv 100, rapid 12-tap Overdrive trigger, `dt = 60` spike and `dt = -5` negative step):
  - Zero `NaN`/`Infinity` in state, `cashPerSec`, quotes, or `formatMoney`.
  - `formatMoney(5.5e30)` formats cleanly in scientific notation (`$5.50e30`).
  - `calcBulkCost`, `calcUpgradeQuote('MAX')`, and `calcPrestigeMultiplier` remain strictly finite.

### 2.6 Full Core Progression Loop & IPO Prestige (`src/game/GameEngine.ts`)
- Bulk upgrades (`x1`, `x10`, `x100`, `MAX`) match closed-form `getTrackQuote` / `getFactoryQuote` costs and deduct exact balances.
- Manager hiring (`mgr_clara`, `auto_dispatch`) deducts `getManagerCost`, flips `autoDispatch = true` on regional tracks, wakes waiting trains, and rejects upgrades past `maxRank: 5` (`max_rank`).
- Region unlock (`redrock`) blocks switching when locked (`region_locked`), rejects insufficient cash (`insufficient_cash`), deducts `150_000`, unlocks region, and opens `red_t0`.
- Contracts reject premature claims, award exact cash & gems on completion (`ctr_overdrive_sparks` via 40 taps), block double claims, and rotate cleanly to tier `t1` with scaled target.
- Daily streak enforces `wrong_day` and `already_claimed_today` per UTC day across Days 1–7, awards gems/boosts, and wraps back to Day 1 after Day 7.
- IPO prestige reset (`runCash = 25_000_000` -> `5` shares):
  - `prestigeShares` increases by `5`, `ipoCount` increments to `1`.
  - `runCash` resets to `0`, `cash` resets to post-IPO bonus `100`, regions/tracks/factories reset to starter state (`activeTrainCount === 1`).
  - `gems`, `entitlements` (`vipActive`, `noAds`, `starterPackOwned`), `managers`, and `lifetimeCash` are **preserved**.
  - Immediate second IPO is blocked (`{ ok: false, sharesEarned: 0 }`).
- IAP `applyPurchaseResult` grants entitlements and clamps negative/`NaN` gem grants to `0`.

### 2.7 CRDT Sync Merge & Edge Client (`src/sync/EdgeSyncClient.ts`)
- Verified **idempotency** (`merge(m, m) === m` on canonicalized save), **commutativity** (`merge(a, b) === merge(b, a)`), and **associativity** (`merge(merge(a, b), c) === merge(a, merge(b, c))`).
- Verified **non-mutation** of input saves and **zero data loss** across divergent concurrent offline edits (tracks, factories, managers, regions, contracts, daily streak, entitlements, stats).
- Verified **lexicographic `ipoCount` merge** prevents a stale pre-IPO device (`runCash: 99_000_000`, `ipoCount: 1`) from undoing a newer post-IPO reset (`runCash: 250`, `ipoCount: 2`).
- Verified deterministic FNV-1a sharding (`0..1023`), AWS full-jitter exponential backoff (`computeBackoffDelayMs`), silent `noop` when unconfigured, `Retry-After` honoring on HTTP 429, offline queue compaction via CRDT merge, and HTTP 200 remote merge callback delivery.

---

## 3. Security, Economy & Code Quality Findings

| ID | Severity | Location | Finding | Concrete Fix Required |
| --- | :---: | --- | --- | --- |
| **QA-SEC-01** | **HIGH** | [`SaveStore.ts#L426-L437`](file:///home/antigravity/rail-empire/src/core/SaveStore.ts#L426-L437) | **Checksum bypass via `schemaVersion` tampering.** `loadSave()` only verifies checksum when `parsed.schemaVersion === 1`. Changing `schemaVersion` to `2` (or deleting it) lets an attacker inject arbitrary `cash`, `gems`, `prestigeShares`, or `entitlements` without triggering `tampered: true`. | Validate checksum for any `schemaVersion >= 1` (or strictly reject unsupported `schemaVersion !== 1` with `tampered: true` until an explicit v1→v2 migration exists), matching `edge-worker/worker.ts#L300`. |
| **QA-SEC-02** | **HIGH** | [`EdgeSyncClient.ts#L99-L117`](file:///home/antigravity/rail-empire/src/sync/EdgeSyncClient.ts#L99-L117)<br>[`worker.ts#L522-L540`](file:///home/antigravity/rail-empire/edge-worker/worker.ts#L522-L540) | **Incomplete checksum coverage.** `computeSaveChecksum` hashes top-level currencies, `entitlements`, and `stats`, but **omits** `tracks`, `factories`, `managers`, `contracts`, `dailyStreak`, `activeBoostSec`, and `lastSavedAt`. Tampering `tracks.oak_t0.level = 500` or `managers.mgr_clara = 5` passes checksum validation undetected. | Include canonicalized (sorted-key) `tracks`, `factories`, `managers`, `contracts`, `dailyStreak`, `activeBoostSec`, and `lastSavedAt` in both client and `edge-worker` `computeSaveChecksum` (and add HMAC/server-issued signature when cloud sync is enabled). |
| **QA-ECON-01** | **HIGH** | [`gameData.ts#L106`](file:///home/antigravity/rail-empire/src/data/gameData.ts#L106) (all factories)<br>[`math.ts#L550-L563`](file:///home/antigravity/rail-empire/src/economy/math.ts#L550-L563) | **100× Factory bonus unit mismatch.** `economy/math.ts` expects `*Pct` arguments as decimal fractions (`0.15` = +15%), whereas `gameData.ts` defines `baseBonusPct` as whole numbers (`15`, `22`, `35`, ..., `75`). A Lv 1 `oak_sawmill` therefore grants **`+1,500%` (16×)** cargo value instead of **`+15%` (1.15×)**, severely compressing early/mid-game pacing. | Convert all factory `baseBonusPct` definitions in `src/data/gameData.ts` to decimal fractions (`0.15`, `0.22`, `0.35`, `0.25`, `0.35`, `0.50`, `0.30`, `0.45`, `0.60`, `0.40`, `0.55`, `0.75`) and add an economy-data unit test asserting `0 < baseBonusPct < 2`. |
| **QA-SEC-03** | **MEDIUM** | [`EdgeSyncClient.ts#L265-L268`](file:///home/antigravity/rail-empire/src/sync/EdgeSyncClient.ts#L265-L268) | **Offline CRDT double-spend / max-register inflation.** `cash: Math.max(...)` and `gems: Math.max(...)` guarantee zero progress loss offline, but allow a player who spends cash/gems on Device A to retain the pre-spend balance from an offline Device B after merge. | Keep client-local generous merge for offline UX, but for server-authoritative gems/IAP balances, track spend deltas or a separate `gemLedger` / server receipt verification in `edge-worker/worker.ts`. |
| **QA-ECON-02** | **MEDIUM** | [`gameData.ts#L594`](file:///home/antigravity/rail-empire/src/data/gameData.ts#L594) | **`mgr_omar` (`offline_cap`) bonus magnitude check.** `bonusPerRank: 0.15` is added directly as **hours** (`0.15h = 9 minutes` per rank, `0.9h` total at maxRank 6) despite hiring at `$180M`. Confirm design intent: if intended as `+15%` cap multiplier or `+1.5h/rank`, adjust formula/data. | Either update `bonusPerRank` to explicit hours (e.g., `1.0`–`2.0` hrs/rank) or change `calcOfflineExtraCapHours` to compute percentage bonus hours and document clearly in `docs/ECONOMY_MODEL.md`. |
| **QA-GAME-01** | **LOW** | [`GameEngine.ts#L780`](file:///home/antigravity/rail-empire/src/game/GameEngine.ts#L780) | **Unconditional `autoDispatch` on newly unlocked region.** Line 780 reads `autoDispatch: hasAutoMgr || true`, making the first track of every region always auto-dispatch regardless of manager hire state. | Change `autoDispatch: hasAutoMgr || true` to `autoDispatch: hasAutoMgr` (or remove the dead check if starter tracks in new regions are intentionally auto-dispatched). |
| **QA-CRDT-01** | **LOW** | [`EdgeSyncClient.ts#L138-L145`](file:///home/antigravity/rail-empire/src/sync/EdgeSyncClient.ts#L138-L145), [`L206-L224`](file:///home/antigravity/rail-empire/src/sync/EdgeSyncClient.ts#L206-L224) | **CRDT contract array reordering & settings tie-break.** (1) `mergeContracts` sorts contracts alphabetically by `id`, shifting display order relative to `CONTRACTS` after first cloud merge. (2) If two saves have identical `revision`, `lastMonotonicMark`, `lastSavedAt`, and `checksum` (e.g., differing only in `settings`), `isRightWinnerLWW` returns `false` and favors `local`. | Keep deterministic sorting (it guarantees strict canonical idempotency post-merge) and sort UI display using `CONTRACTS` index order. Include `settings` hash in tie-breaker or checksum (`QA-SEC-02`). |
| **QA-BUILD-01** | **INFO (Build Gate)** | `src/ui/GameUI.ts` | **`tsc --noEmit` currently fails on parallel UI integration work** (10 errors in `src/ui/GameUI.ts` referencing renamed/missing fields on `RewardedAdPlacementDef`, `ProductDef`, `RewardedAdStatus`, `claimContract`, and `calcRegionModifiers`). **Zero** TypeScript errors exist in `core`, `economy`, `game`, `sync`, `render`, `audio`, or `tests`. | Resolve the 10 type mismatches in `src/ui/GameUI.ts` and re-run `npm run build` before packaging. |

---

## 4. Recommended Remediation Priority

1. **Before Beta / Store Release (Blockers):**
   - Fix **QA-SEC-01** (`schemaVersion` validation bypass in `SaveStore.ts`).
   - Fix **QA-SEC-02** (expand `computeSaveChecksum` in both `EdgeSyncClient.ts` and `edge-worker/worker.ts`).
   - Fix **QA-ECON-01** (convert factory `baseBonusPct` values in `gameData.ts` to decimal fractions).
   - Resolve **QA-BUILD-01** (`src/ui/GameUI.ts` type errors) and verify `npm run build && npm test`.
2. **Post-Launch Hardening (V1.1):**
   - Implement server-authoritative gem ledger / receipt validation (**QA-SEC-03**).
   - Confirm `mgr_omar` offline cap tuning (**QA-ECON-02**).
   - Clean up `GameEngine.ts#L780` (**QA-GAME-01**) and `GameUI` contract sort order (**QA-CRDT-01**).
