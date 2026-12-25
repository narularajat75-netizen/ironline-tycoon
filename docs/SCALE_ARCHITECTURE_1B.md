# Ironline Tycoon: Rail Empire — 1 Billion Concurrent User Architecture & Frame-Budget Spec

> **Owner:** `@hyper-scale-architect`  
> **Target Scale:** `1,000,000,000` (1B) Concurrent Players (CCU) — Local-First, Stateless Edge-Sharded  
> **Client Performance:** `< 1ms` local mutation • `0` per-tap network calls • `< 16.6ms` @ 60fps / `< 8.3ms` @ 120fps • `< 1.5s` cold start  
> **Related Code:** [`edge-worker/wrangler.toml`](../edge-worker/wrangler.toml) • [`edge-worker/worker.ts`](../edge-worker/worker.ts) • [`src/sync/EdgeSyncClient.ts`](../src/sync/EdgeSyncClient.ts) • [`src/core/types.ts`](../src/core/types.ts)

---

## 1. Architectural First Principle: Local-First Zero-Blocking Core

Traditional server-authoritative mobile tycoon games fail at 10M+ CCU because every tap, upgrade, or delivery triggers a round-trip RPC. At `1B` CCU, even `1` request per player per second equals **`1,000,000,000 RPS`** — catastrophic cost and latency collapse.

*Ironline Tycoon* inverts the model:

1. **The device is the real-time authority.** Every tap, dispatch, bulk upgrade, contract claim, and simulation tick runs 100% in memory on the client with **zero network calls** and **zero blocking spinners**.
2. **Hard local mutation budget: `< 1.0 ms` p99.** Input → state mutation → dirty flag → next rendered frame executes synchronously with zero object allocations in hot loops.
3. **Persistence is asynchronous.** Local snapshots flush to `localStorage` / IndexedDB (throttled and on lifecycle hooks). Cloud sync is strictly a **background, batched, idempotent, eventually consistent CRDT replication channel**.
4. **Silent no-op offline/unconfigured mode.** If no sync endpoint is configured or the player is in airplane mode, [`EdgeSyncClient`](../src/sync/EdgeSyncClient.ts) queues the latest compacted state locally and returns silently. Gameplay never blocks, errors, or displays a spinner.

```mermaid
flowchart LR
    Input["Tap / Upgrade / Dispatch"] --> LocalLoop["In-Memory Game Engine (<1ms, 0 GC)"]
    LocalLoop --> Canvas["Canvas2D / Offscreen Atlas (<16.6ms / <8.3ms)"]
    LocalLoop --> LocalStore["Local Snapshot (localStorage / IDB)"]
    LocalStore -->|"60-120s Jittered Batch OR Milestone"| SyncClient["EdgeSyncClient (CRDT + Offline Queue)"]
    SyncClient -->|"HTTPS/3 POST /v1/sync"| CF["Cloudflare Anycast Edge Worker (Stateless)"]
    CF -->|"FNV-1a Shard 0..1023"| Store["Sharded Storage (D1 / DynamoDB / R2)"]
    CF -->|"Hot Dedup / Rate Limit"| EdgeState["KV / RateLimit / Durable Object"]
```

---

## 2. Scale Math at 1,000,000,000 (1B) Concurrent Users

### 2.1 Why Batching Turns an Impossible Problem into a Tractable One

| Sync Cadence | Steady-State RPS (1B CCU) | Avg Payload (gzip) | Ingress Bandwidth | Reduction vs Per-Tap |
|---|---:|---:|---:|---:|
| Per-tap (1 tap/s — *rejected*) | `1,000,000,000` RPS | `1.5 KB` | `1.5 TB/s` | `1x` |
| Every `10s` (*rejected*) | `100,000,000` RPS | `2.0 KB` | `200 GB/s` | `10x` |
| Every **`60s`** (minimum batch) | **`16,666,667` RPS** | `1.8 KB` | `30.0 GB/s` | `60x` |
| Every **`90s`** (**default target**) | **`11,111,111` RPS** | `1.8 KB` | `20.0 GB/s` | **`90x`** |
| Every **`120s`** (low-power / background) | **`8,333,333` RPS** | `1.8 KB` | `15.0 GB/s` | `120x` |

*Add `±10%` per-client phase jitter (`81s–99s` around a `90s` mean) plus exponential backoff + full jitter on retries to eliminate synchronized thundering herds after CDN/DNS events or global push notifications.*

- **Milestone flushes** (region unlock, IPO prestige, IAP purchase receipt, `visibilitychange` → hidden, `pagehide`) are **coalesced and debounced** (minimum `15s` gap except IAP receipts) so rapid bursts collapse into a single envelope.
- **Dirty-check suppression:** If `revision` has not changed since the last acknowledged sync, the timer skips the HTTP call completely — cutting idle-tab traffic by another `25–40%`.
- **Steady-state effective global write RPS (accounting for idle/dirty suppression):** `~7M–11M RPS` globally across 300+ Cloudflare PoPs (`~25K–37K RPS` per PoP on average).

### 2.2 Storage Capacity & Save Footprint

A serialized [`SaveStateV1`](../src/core/types.ts) is compact JSON:
- Raw JSON: `~4–6 KB` (16 tracks, 12 factories, 12 managers, active contracts, stats, settings).
- Gzipped / Brotli on the wire & at rest: **`~1.5–2.0 KB`**.
- **1B concurrent / active accounts × `2 KB` compressed:** `~2.0 TB` active hot working set.
- **5B total registered accounts × `2 KB` compressed:** `~10.0 TB` total save storage (easily fits in partitioned DynamoDB/D1 + cold R2 archival snapshots).

### 2.3 Deterministic Shard Hashing (FNV-1a 32-bit)

Every request maps deterministically to one of **`1,024` logical shards (`0..1023`)** on both client and edge with zero central directory lookup:

```text
hash = 2166136261  (0x811c9dc5 FNV-1a offset basis)
for each byte b in UTF-8(playerId):
    hash = hash XOR b
    hash = (hash * 16777619) mod 2^32   (0x01000193 FNV prime, via Math.imul)
shardId = (hash >>> 0) % 1024           // bitwise (hash & 0x3ff)
```

- **Why FNV-1a?** Zero crypto overhead (`< 200 ns` per ID), identical output in browser JS, Cloudflare Workers, Node, and Vitest, excellent avalanche uniformity across UUIDv4 and monotonic IDs.
- **Per-shard load at 1B CCU (`90s` cadence):**
  - `11,111,111 RPS / 1,024 logical shards = ~10,851 RPS per logical shard`.
  - Active players per logical shard: `~976,562` players (`~1.95 GB` compressed hot state per shard).
- **Hierarchical Physical Sub-Sharding (for 1B Hyper-Scale):**
  - Each logical shard `0..1023` maps to a **region-aware DynamoDB table / cell** or **D1 database group** split into `64` physical sub-buckets (`bucket = (hash >>> 10) & 0x3f`).
  - `1,024 × 64 = 65,536` physical storage partitions → **`~170 writes/sec per partition`**, comfortably inside DynamoDB adaptive partition ceilings (`1,000 WCU/s`, `3,000 RCU/s` per partition) and keeping hot-key contention effectively zero.
  - Read-after-write consistency stays local to the player's owning partition (`PK = S#<shardId>#P#<playerId>`).

```text
Logical Shard  = hash & 0x03FF           // 0..1023   (1,024 shards)
Sub-Bucket     = (hash >>> 10) & 0x003F  // 0..63     (64 buckets/shard)
Total Buckets  = 65,536                  // ~170 RPS/bucket at 1B CCU
Partition Key  = "S#<shardId>#B#<bucket>"
Sort Key       = "P#<playerId>"
```

---

## 3. Stateless Edge Backend Topology

### 3.1 Request Flow & Component Responsibilities

| Layer | Technology | Responsibility | Scale Pattern |
|---|---|---|---|
| **Edge Compute** | **Cloudflare Workers** ([`worker.ts`](../edge-worker/worker.ts)) | TLS/HTTP3 termination, CORS, JWT/auth check, FNV-1a shard routing, schema + anti-cheat validation, idempotency check, CRDT merge | 100% stateless; scales horizontally across 300+ PoPs with ~0ms cold start |
| **Rate Limiting** | **CF Rate Limiting Binding** / KV fallback | Protect `/v1/sync` (`20 req/min/player`, `120 req/min/IP`) and `/v1/validate-receipt` (`10 req/min/player`) | Local PoP enforcement; drops abusive bursts at edge before DB touch |
| **Idempotency Dedup** | **Workers KV** (TTL `24h`) | Short-circuit duplicate retries keyed by `idem:<shardId>:<idempotencyKey>` | Eventual edge cache; eliminates double-apply on flaky cellular networks |
| **Hot Player Save Store** | **Cell-Sharded DynamoDB** (1B prod) / **Cloudflare D1** (MVP–10M) | Authoritative conditional upsert (`revision >= existing.revision`) + CRDT merged snapshot storage | Partitioned by `shardId` (`0..1023`) + `subBucket` (`0..63`); regional replication |
| **Serialized Coordination (Optional)** | **Durable Objects** (sharded only where strict ordering is required) | IAP entitlement ledger per `(playerId, transactionId)` dedup, global/guild event counters, anti-cheat quarantine | **Never** placed on the hot `/v1/sync` read/write path unless a player is flagged or redeeming a purchase |
| **Cold Archive & Analytics** | **Cloudflare R2** + Queues | Async event log batches, save backups older than 30 days, crash/economy telemetry | Zero-egress object storage; off-hot-path |

### 3.2 Production Migration Path (MVP → 1B CCU)

1. **0 – 1M CCU (Launch):** Single Cloudflare Worker + 1–4 D1 databases + KV (`SYNC_IDEMPOTENCY`, `RATE_LIMIT_KV`) + R2 static bundle.
2. **1M – 50M CCU (Growth):** Shard D1 into 32–128 databases keyed by `shardId % N` (zero client change — shard ID `0..1023` is already in every envelope), enable CF Rate Limiting bindings, add Queues → R2 telemetry sink.
3. **50M – 1B CCU (Hyper-Scale):** Route `worker.ts` shard router to **multi-region DynamoDB cells** (US, EU, APAC, LATAM — `65,536` logical buckets, DynamoDB Global Tables only for account metadata/entitlements), keep saves cell-pinned by player home region with automatic edge rerouting on travel.

### 3.3 Endpoints Contract

| Endpoint | Method | Purpose | Hot-Path Guarantees |
|---|---|---|---|
| `/v1/health` | `GET` | Liveness + shard topology metadata | `< 2ms`, zero DB access |
| `/v1/sync` | `POST` | Batched CRDT save sync (`SyncEnvelope`) | Idempotent, rate-limited, monotonic rev check, anti-cheat delta guard, returns merged `SaveStateV1` |
| `/v1/validate-receipt` | `POST` | StoreKit 2 JWS & Google Play Purchase Token stub | Strict format check, idempotent `transactionId`, ready for Apple/Google server API verification |

---

## 4. CDN & R2 Static Asset Strategy

Static assets account for zero database load and >95% of bytes if handled carelessly. Strategy:

- **Zero-egress origin:** Host built JS/CSS chunks, lazy region packs, audio stems, and store/UI textures on **Cloudflare R2** behind Cloudflare CDN with **HTTP/3 + Brotli (`br`)**.
- **Content-hashed immutability:** All Vite build chunks (`assets/[name]-[hash].js`) carry:
  ```http
  Cache-Control: public, max-age=31536000, immutable
  ```
- **HTML & Manifest:** `index.html` and `region-manifest.json` carry short TTL + stale-while-revalidate so hotfixes propagate within minutes without blocking boot:
  ```http
  Cache-Control: public, max-age=60, stale-while-revalidate=86400
  ```
- **Edge Compression & Preconnect:** No external Google Fonts or third-party runtime SDKs on the critical path; system rounded fonts (`tabular-nums`) eliminate render-blocking font requests.
- **Capacitor Native Packaging:** Region 1 bundle ships *inside* the `.ipa`/`.aab` for instant offline cold start. Regions 2–4 are cached in the native WebView/Cache API immediately after first lazy download.

---

## 5. Resilience: Exponential Backoff + Full Jitter

Retry storms turn brief brownouts into multi-hour outages. Both client and retry workers use **AWS-style Full Jitter** exponential backoff:

$$\text{delay}_n = \text{random}\!\left(0,\; \min\!\left(\text{maxMs},\; \text{baseMs} \times 2^{\min(n, 16)}\right)\right)$$

Default client parameters in [`EdgeSyncClient.ts`](../src/sync/EdgeSyncClient.ts):
- `baseBackoffMs`: `2,000 ms` (2s)
- `maxBackoffMs`: `300,000 ms` (5 min ceiling)
- `maxAttemptsBeforeCooldown`: Continuous low-frequency retry while online (capped at 5 min max window); **never** throws or drops the player's latest save.
- **HTTP `429 Too Many Requests` / `503 Service Unavailable`:** Honors `Retry-After` header if present, taking `max(retryAfterMs, computedBackoffMs)`.
- **Non-retryable `4xx` (e.g., `400` malformed schema, `422` anti-cheat flag):** Emits silent internal diagnostic hook, backs off without spamming the edge, and preserves local gameplay.
- **Network Recovery:** Listening to `window.addEventListener('online')` resets the backoff attempt counter and triggers a single jittered flush (`1–5s`).

---

## 6. CRDT Merge Rules (`mergeSavesCRDT`)

Because a player may play on iPhone (offline flight), then iPad (Wi-Fi), then return to iPhone, save merges MUST form a **join-semilattice** satisfying:
- **Commutativity:** `merge(A, B) ≡ merge(B, A)`
- **Associativity:** `merge(merge(A, B), C) ≡ merge(A, merge(B, C))`
- **Idempotency:** `merge(A, A) ≡ A`

| Field Group | `SaveStateV1` Fields | CRDT Type | Merge Rule |
|---|---|---|---|
| **Monotonic Counters** | `revision`, `lastSavedAt`, `lastMonotonicMark`, `lifetimeCash`, `prestigeShares`, `ipoCount`, `activeBoostSec` | G-Counter / Max-Register | `Math.max(local, remote)` |
| **Lifetime Stats** | `stats.totalDeliveries`, `totalTaps`, `totalUpgrades`, `totalPlaySec`, `bestCashPerSec` | G-Counter Vector | Per-field `Math.max` |
| **Balances** | `cash`, `gems` | Max-Register (Zero-Loss) | `Math.max(local, remote)` (never loses earned balance) |
| **Prestige-Scoped Cash** | `runCash` | Lexicographic Max `(ipoCount, runCash)` | Higher `ipoCount` wins; if equal, `Math.max(local.runCash, remote.runCash)` so an IPO reset isn't undone by a stale device |
| **Unlocked Regions** | `unlockedRegions` | G-Set | Sorted unique union (`oakridge`, `redrock`, `alpine`, `neotokyo` canonical order) |
| **Tracks** | `tracks[trackId]` | Map of Product Lattices | Union of keys; `level = max`, `trainCount = max`, `unlocked = OR`, `autoDispatch = OR`, `dispatchCooldown = min` |
| **Factories** | `factories[factoryId]` | Map of Product Lattices | Union of keys; `level = max`, `unlocked = OR` |
| **Managers** | `managers[managerId]` | Map of G-Counters | Union of keys; `rank = max` |
| **Contracts** | `contracts[]` | Map keyed by `id` | Union by `id`; `progress = max`, `claimed = OR`, sorted by `id` |
| **Daily Streak** | `dailyStreak` | Max + G-Set | `currentDay = max`, `lastClaimDate = lex max (YYYY-MM-DD)`, `claimedDays = sorted unique union` |
| **Entitlements** | `entitlements.{vipActive, noAds, starterPackOwned}` | Grow-Only Booleans (OR-Set) | Logical `||` — a verified purchase is **never** revoked by a stale device |
| **UI Preferences & Active Region** | `activeRegionId`, `settings.*` | LWW Register | Winner determined by deterministic tuple `(revision, lastMonotonicMark, lastSavedAt, checksum)` |
| **Integrity Checksum** | `checksum` | Derived FNV-1a 32-bit hex | Recomputed deterministically over canonical merged state |

> **Anti-Cheat Balance:** On the edge (`worker.ts`), delta checks compare incoming `(cash, lifetimeCash, gems, prestigeShares, totalDeliveries)` against the stored save and elapsed time using generous burst multipliers (accommodating `2x` boost, Golden Express surges, IAP bundles, and 24h VIP offline payouts). Flagged envelopes are rejected cleanly with HTTP `422` and a telemetry marker rather than silently corrupting or deleting a legitimate player's save.

---

## 7. Frame-Budget & Memory Ceiling Spec

### 7.1 Target Frame Time Budgets

| Refresh Tier | Total Frame Budget | Simulation (`tick`) | Render (`Canvas2D`) | VFX / Particles / Audio | UI / DOM Diff (Dirty Only) | Headroom / Browser Composite |
|---|---:|---:|---:|---:|---:|---:|
| **60 FPS (Standard Mobile)** | **`16.67 ms`** | `≤ 2.0 ms` | `≤ 7.5 ms` | `≤ 2.0 ms` | `≤ 1.5 ms` | **`≥ 3.67 ms` (22%)** |
| **120 FPS (ProMotion / Flagship)** | **`8.33 ms`** | `≤ 1.2 ms` | `≤ 3.8 ms` | `≤ 1.0 ms` | `≤ 0.8 ms` | **`≥ 1.53 ms` (18%)** |
| **Low-Power Degradation (`< 45 FPS`)** | `16.67 ms` | `≤ 1.5 ms` | `≤ 5.0 ms` | Cap particles `50%` | Throttle HUD to `10 Hz` | Recovers smoothly |

### 7.2 Zero-GC Hot-Loop Rules

- **Zero heap allocations inside `tick()` / `render()`.** Pre-allocate fixed-size typed/object pools:
  - Active trains pool: `160` slots (`~16 KB`)
  - Steam/spark/dust particles pool: `240` slots (`~19 KB`)
  - Flying Bezier coins pool: `64` slots (`~6 KB`)
  - Floating profit texts pool: `48` slots (`~4 KB`)
- **Offscreen sprite atlases:** Pre-bake static terrain layers, trestles, depots, and locomotive silhouettes into offscreen `<canvas>` surfaces on region load or DPR change — turning hundreds of vector path calls into single `drawImage()` blits.
- **Dirty-only DOM updates:** Never re-render the entire thumb-zone deck on every frame. Update cash/rate counters via direct `textContent` mutations (`tabular-nums`) at `10–20 Hz` (or immediately on tap/purchase).
- **Audio budget:** Procedural Web Audio synthesis ([`AudioEngine.ts`](../src/audio/AudioEngine.ts)) chunked separately; max 8 concurrent oscillator/noise voices with cooldown gating.

### 7.3 Memory Ceilings (Mobile WebView Safe)

| Category | Soft Ceiling | Hard Ceiling | Mitigation |
|---|---:|---:|---|
| JS Heap (Active Game) | `35 MB` | `64 MB` | Flat numeric state, capped offline queue (`1` compacted latest snapshot + optional milestones) |
| Canvas / Offscreen Atlases (Active Region) | `24 MB` | `48 MB` | Clamp DPR to `Math.min(window.devicePixelRatio, 2.0)`; release inactive region canvases on switch |
| Audio Buffers / Synth Nodes | `4 MB` | `8 MB` | Procedural synthesis (near-zero sample memory) |
| **Total Active Tab / WebView RAM** | **`< 80 MB`** | **`< 150 MB`** | Safe even on 2–3 GB budget Android devices |

---

## 8. Lazy-Loading Regions 2–4 & Instant `< 1.5s` Cold Start

### 8.1 Region Partitioning Strategy

| Region | ID | Locomotive | Load Strategy | Budget (gzip) | Trigger |
|---|---|---|---|---:|---|
| **Region 1** | `oakridge` | Steam | **Inline in initial boot chunk** | `≤ 45 KB` code + procedural canvas | Immediate on cold start |
| **Region 2** | `redrock` | Diesel | Dynamic `import()` lazy chunk | `≤ 25 KB` | Background idle prefetch when player hits `>= 60%` of unlock cost, OR on unlock/switch |
| **Region 3** | `alpine` | Electric | Dynamic `import()` lazy chunk | `≤ 25 KB` | Background idle prefetch at `>= 60%` unlock cost, OR on unlock/switch |
| **Region 4** | `neotokyo` | Maglev | Dynamic `import()` lazy chunk | `≤ 25 KB` | Background idle prefetch at `>= 60%` unlock cost, OR on unlock/switch |

- **Canvas Eviction:** When switching from Region A to Region B, Region A's offscreen diorama & locomotive cache is explicitly disposed (or LRU-capped at 1 active + 1 warm region) so GPU texture memory never scales linearly with region count.
- **Data Fallback:** Core `SaveStateV1` already stores flat `tracks`, `factories`, and `unlockedRegions` IDs, so offline calculations & CRDT merges work for **all 4 regions** without loading Regions 2–4 artwork.

### 8.2 Cold Start Critical Path Budget (`< 1,500 ms` on Mid-Tier 4G Mobile)

| Milestone | Cumulative Time | Budget | Mechanism |
|---|---:|---:|---|
| HTML shell + inline critical CSS | `0 – 150 ms` | `150 ms` | Single dark-navy shell (`#0b1826`), zero external font/CSS blocking |
| Parse & exec core JS (`Region 1` inline) | `150 – 550 ms` | `400 ms` | Zero runtime npm dependencies (`dependencies: {}`), ES2022 minified |
| Hydrate `localStorage` save + offline payout calc | `550 – 650 ms` | `100 ms` | Synchronous single-key read + fast checksum check |
| Pre-bake Oakridge offscreen diorama canvas | `650 – 950 ms` | `300 ms` | Clamped DPR `≤ 2.0`, procedural palette gradients |
| First interactive frame (`rAF` tick + touch ready) | **`950 – 1,200 ms`** | **`1,500 ms` hard cap** | **Playable immediately; zero network wait** |
| Deferred post-first-frame (`requestIdleCallback`) | `1,500 ms+` | Off critical path | Init `AudioEngine`, attach `EdgeSyncClient` (silent background check), idle-prefetch Region 2 chunk if near unlock |

---

## 9. Security, Integrity & Operational Checklist

- **No secrets in client:** Client holds only the public edge API base URL (optional) and anonymous/session `playerId`. All store API keys, D1/DynamoDB creds, and JWT signing secrets live strictly in Cloudflare Worker Secrets (`wrangler secret put`).
- **Anti clock-rollback:** `lastMonotonicMark` tracks the highest epoch timestamp ever seen locally or on the server; offline earnings compute against `max(now, lastMonotonicMark) - lastSavedAt`, bounded by `8h` (free) / `24h` (VIP).
- **Observability:** Emit structured sampling logs (e.g., `0.01%` normal syncs, `100%` anti-cheat flags and `5xx` errors) with `X-Shard-Id` and `cf-ray` so hot shards are spotted immediately without logging 1B req/90s payloads.
- **Zero-downtime schema evolution:** `SaveStateV1.schemaVersion` gates migrations in both client and `worker.ts`; unknown future minor fields should be preserved cleanly during rollout windows.
