# Ironline Tycoon: Rail Empire — Competitor Upgrade Memo #1 ("How We Beat Them")

> **Author:** `@market-rival-analyst`  
> **Date:** 2026-12-25  
> **Milestone:** Phase 2 — Pre-Production Lock  
> **Status:** Ready for Team Action (pending Dev's live store verification pass)  
> **Target Product:** *Ironline Tycoon: Rail Empire* — Portrait 9:16 One-Handed Train & Logistics Tycoon (iOS / Android via Capacitor + WebGL/Canvas2D)

---

> [!IMPORTANT]
> **Evidence & Sandbox Disclosure**  
> Live web browsing is **not directly available** in this sandbox environment. All competitive findings below are tagged explicitly:
> - **`[Market Knowledge]`** — Established studio intelligence, player sentiment patterns, core-loop mechanics, and monetization teardowns through mid-2026.
> - **`[Verify Live]`** — Time-sensitive metrics (current App Store/Play ratings, exact IAP price points, recent 30-day 1-star review clusters, active event schedules, and live ad-network behavior) flagged for Dev's live browser verification checklist in **Section 6**.

---

## Executive Thesis

No single competitor currently combines **warm, living train-diorama charm**, **instant one-handed portrait idle satisfaction**, **zero-lag late-game performance**, and **ethical, ad-respecting monetization**. Every top rival alienates a massive slice of players through one of seven predictable sins: wait timers, forced interstitials, opaque event currencies, slow openings, landscape-only thumb strain, lost cloud saves, or overheating late-game maps.

**Our Wedge:** Fuse *Train Station 2*'s tactile toybox trains + *Egg, Inc.*'s frictionless portrait cadence + *Idle Miner Tycoon*'s crisp multiplier feedback + *Transport Tycoon Deluxe*'s supply-chain pride — **while aggressively eliminating every top 1-star pain point**.

---

## 1. Competitive Landscape Matrix

| Game (Developer) | Core Loop & Hook | Orientation / Session | Monetization Model | Biggest Strength | Primary Vulnerability |
|---|---|---|---|---|---|
| **Train Station 2** (Pixel Federation) `[Market Knowledge]` | Dispatch trains on timed jobs to build regions & factories; collect regional loco roster | Portrait / Landscape hybrid; frequent timer check-ins (2–10 min) | Gacha parts containers, Event Passes, Gems, Speed-ups, Rewarded Ads | Best-in-class 3D miniature train collection & cozy diorama charm | Harsh dispatch wait timers, event-currency bloat, RNG container walls, heavy battery use `[Verify Live]` |
| **Pocket Trains** (NimbleBit) `[Market Knowledge]` | Route pixel-art trains between world cities; manage fuel & cargo transfers | Portrait; calm check-in sessions (1–5 min) | Bux IAP, Crates/Parts, Fuel refills, Opt-in Ads | Beloved minimalist vibe, generous offline pacing, zero sweaty pressure | Fuel waits, repetitive transfer micro-management, dated flat visuals, historical save-transfer/sync complaints `[Verify Live]` |
| **Tiny Rails** (Tiny Titan / Trophy Games) `[Market Knowledge]` | Side-scrolling pixel train travels globally; tap-to-speed, upgrade cars & stations | Landscape (historically) / mobile; casual idle bursts | IAP Bundles, VIP Pass, Gems, Interstitial + Rewarded Ads | Cozy road-trip atmosphere, memorable pixel landmarks, visible moving train | Slow early movement speed, aggressive ad interruptions reported by free players, limited late-game strategic depth `[Verify Live]` |
| **Idle Miner Tycoon** (Kolibri Games) `[Market Knowledge]` | Vertical shaft → elevator → warehouse idle loop with managers, boosts & prestige mines | Portrait; 1–8 min burst loops | Boost packs, Super Manager gacha/offers, Event Passes, Ads + No-Ads tiers | Juicy pop feedback, crystal-clear bulk upgrades, iconic manager automation loop | Late-game lag/freeze on deep mines, pop-up offer fatigue, steep walls without boost stacking, confusing overlapping events `[Verify Live]` |
| **Egg, Inc.** (Auxbrain) `[Market Knowledge]` | Hold/tap to ship chickens → upgrade habitats/vehicles → research → prestige Soul Eggs | Portrait; 30s–5 min satisfying bursts | Piggy Bank break, Hyperloop/Pro Permit, Boosts, Rewarded Ads | Gold-standard one-handed portrait UX, transparent prestige math, crisp sound/feel | End-game artifact/boost complexity, Piggy Bank cap friction, slow mid-game stretches without Pro Permit `[Verify Live]` |
| **Transport Tycoon Deluxe / OpenTTD** (Chris Sawyer / Community) `[Market Knowledge]` | Deep rail/road/air/sea logistics network with signals, supply chains & economy sim | Landscape desktop-first; long sessions (20–120+ min) | OpenTTD: Free/Open-Source (zero ads/IAP) | Unmatched emergent logistics fantasy, bustling multi-train satisfaction, pure merit | Mobile port thumb strain, tiny UI hitboxes, brutal onboarding cliff, late-game CPU slowdown on giant maps |

---

## 2. What Players LOVE Most (Steal & Amplify)

1. **Trains Visibly Chugging & Working for You** (`Train Station 2`, `Tiny Rails`, `OpenTTD`) `[Market Knowledge]`  
   Players leave 5-star reviews just for *watching* a living diorama: smoke puffs, trestle bridges, synchronized station stops, headlights at dusk, and trains passing each other with purpose. Static spreadsheets lose to living miniature worlds every time.
2. **Instant Tactile Feedback & "Juice"** (`Egg, Inc.`, `Idle Miner Tycoon`) `[Market Knowledge]`  
   Holding or tapping triggers immediate visual squash, spark/dust pops, rising coin streams, and escalating pitch chimes. Players consistently praise games that *"feel good in the first 3 seconds."*
3. **Clear Visual Progression Across Eras** (`Train Station 2`, `Egg, Inc.`) `[Market Knowledge]`  
   Going from a rusty morning steam depot to canyon diesel freighters, alpine bullet trains, and twilight maglev viaducts gives players an emotional milestone worth staying for — far stronger than abstract tier numbers alone.
4. **Cozy, Low-Stress Atmosphere** (`Pocket Trains`, `Tiny Rails`) `[Market Knowledge]`  
   Train tycoons attract commuters and wind-down players. Warm sunlight, clean silhouettes, and readable HUDs beat cluttered, neon-flashing casino UIs for D7–D30 retention.
5. **Effortless Automation Arc** (`Idle Miner Tycoon`, `Egg, Inc.`) `[Market Knowledge]`  
   The emotional magic trick of great tycoons: *Manual hustle → hire a manager → watch the system hum → optimize bottlenecks → Prestige/IPO into a bigger empire.*
6. **Respectful Short-Session Loops** (`Pocket Trains`, `Egg, Inc.`) `[Market Knowledge]`  
   A player riding the subway for 90 seconds should be able to claim offline cash, tap a Surge event, buy a `MAX` upgrade, see a new train spawn, and close the app feeling accomplished.

---

## 3. Top 1-Star Player Review Complaints (Never Repeat)

| Pain Point | Primary Offenders | Player Voice Pattern `[Market Knowledge]` | Live Check Flag | Ironline Design Mandate |
|---|---|---|---|---|
| **1. Waiting Timers & Energy Walls** | *Train Station 2*, *Pocket Trains* | *"Built a train game where I can't even run trains without waiting 45 minutes or paying gems."* | `[Verify Live]` TS2 current job durations | **Zero energy/fuel gates.** Trains always run; tapping accelerates/overdrives immediately. |
| **2. Forced Interstitial Ads & Ad Nags** | *Tiny Rails*, *Idle Miner Tycoon* | *"Ad after every screen. Even tapping a menu throws a 30s unskippable video."* | `[Verify Live]` Ad frequency on fresh installs | **Zero forced interstitials.** Every ad is 100% opt-in Rewarded with clear upfront payout. |
| **3. Confusing Event Currencies & FOMO Bloat** | *Train Station 2*, *Idle Miner Tycoon* | *"Six currencies, three rotating event keys, and a pass that expires before casuals finish."* | `[Verify Live]` Active event shop layouts | **Strict currency purity:** Cash + Gems + permanent Prestige Shares. Events modify income/discounts — never invent junk tokens. |
| **4. Slow Early Game & Onboarding Friction** | *Tiny Rails*, *OpenTTD* | *"Took 10 minutes just to reach the next station / gave up before figuring out signals."* | `[Verify Live]` First-3-min FTUE pacing | **90-second First Empire:** First upgrade in `<15s`, second train in `<45s`, first Surge spectacle in `<90s`. |
| **5. Landscape-Only Thumb Strain & Tiny Hitboxes** | *OpenTTD mobile*, *Tiny Rails* | *"Requires two hands and a stylus just to tap a track switch or upgrade arrow."* | `[Verify Live]` Orientation lock & button sizes | **Native 9:16 portrait one-handed deck** with `>= 44px × 44px` tap targets in lower thumb zone. |
| **6. Cloud-Sync Loss & Rollback Heartbreak** | *Pocket Trains*, *Tiny Rails*, legacy *IMT* | *"Switched phones / updated app and lost 6 months of progress. Instant uninstall."* | `[Verify Live]` Recent sync-loss review volume | **Local-first atomic save + monotonic CRDT cloud sync** with revision counter & integrity checksum. |
| **7. Late-Game Lag, Battery Drain & Crashes** | *Idle Miner Tycoon*, *Train Station 2*, *OpenTTD* | *"Phone gets scorching hot once I unlock 10+ mines / heavy 3D map stutters to 15 FPS."* | `[Verify Live]` Mid-range Android perf reports | **Zero-GC object pools + offscreen atlases**, locked `60–120 FPS` at `100+` trains, automatic `lowPowerMode` fallback. |
| **8. Opaque Upgrades & Hidden ROI** | *Train Station 2*, *Tiny Rails* | *"Spent all my gold on an upgrade and couldn't even tell if income went up."* | `[Verify Live]` Upgrade card stat formatting | **Mandatory delta preview** (`+$X/s`, `tabular-nums`) and `x1 \| x10 \| x100 \| MAX` bulk calculator. |

---

## 4. Paywall & Monetization Friction Audit

Competitors convert poorly on mid-core and trust-sensitive players because their monetization **punishes engagement instead of rewarding ambition**:

- **Predatory Lootbox/Parts RNG (`Train Station 2`, `Idle Miner Tycoon` Super Managers):** `[Market Knowledge]`  
  Locking iconic locomotives or key automation behind randomized containers triggers acute buyer's remorse and "rigged odds" 1-star reviews. `[Verify Live]` *Check current gacha disclosure odds and pass pricing in TS2 & IMT.*
- **Deceptive "No Ads" Bundles:** `[Market Knowledge]`  
  Many tycoons sell "Remove Ads" that only stops *forced* interstitials while still forcing players to watch 30-second Rewarded Ads for basic 2x offline claims or boost timers. Players view this as a bait-and-switch.
- **Pop-Up Offer Bombardment on Cold Start:** `[Market Knowledge]`  
  Stacking 3–4 full-screen "Limited Time! 900% Value!" modals during the first session destroys the cozy diorama fantasy and drives immediate Day-0 churn.
- **Offline Earnings Held Hostage:** `[Market Knowledge]`  
  Capping free offline accrual at 2–4 hours with harsh diminishing returns creates resentment among commuters and overnight sleepers.
- **Pay-to-Win Leaderboard Walls (`Train Station 2` comps):** `[Market Knowledge]`  
  Competitive event brackets dominated by gem whales alienate organic guild/casual spenders.

### Ironline Ethical Conversion Guardrails
1. **True "No Ads" Integrity:** When `entitlements.noAds === true`, all Rewarded Ad perks (2x Boost, Offline 2x, Surge Booster) convert to **instant zero-video claims**.
2. **Deterministic Value:** No required train, region, or core manager is ever locked inside paid lootboxes.
3. **Generous Free Baseline:** `8h` full offline accrual for free players; `24h` + passive perks for VIP — feels fair, not ransom.
4. **Max 1 Non-Blocking Offer Ribbon:** Never ambush the player with stacked cold-start pop-ups. Surface the Starter Pack subtly *after* the first exhilarating Surge or IPO milestone.
5. **Authentic Value Framing:** Show *exact* time saved and items included — no fabricated "1200% OFF!" anchors.

---

## 5. Eight Concrete, Prioritized "How We Beat Them" Upgrades

Each upgrade maps directly to one studio owner, our existing architecture (`src/core/types.ts`), and `docs/VISUAL_STYLE_GUIDE.md`.

### Upgrade #1 — Zero-Wall Dispatch & 90-Second First-Empire Hook
- **Owner:** `@game-designer`
- **Priority:** `P0` (Phase 2 GDD Lock → Phase 3 FTUE)
- **Beats:** *Train Station 2* dispatch wait timers & *Tiny Rails* slow opening
- **Concrete Spec:**
  - Replace energy/fuel gates with **Continuous Revenue Runs + Tap-to-Overdrive**: trains never sit dead behind a wall; tapping anywhere on the diorama (`44–48%` viewport canvas) gives an instant speed surge & spark burst.
  - Tune the First 90 Seconds script: `0–5s` starter Oakridge steam train already chugging & earning → `15s` first affordable upgrade pulse → `45s` second train visually spawns on the track → `60s` first Factory or Contract claim → `90s` first **Cargo Surge** (`golden_express` / `surge`) event ticker.
  - Give every one of the 6 `ManagerRole` types (`auto_dispatch`, `speed_boost`, `cargo_value`, `upgrade_discount`, `offline_cap`, `surge_chance`) an immediate, felt gameplay shift — zero filler stats.
- **Target KPI Impact:** Day-0 tutorial completion `> 92%`; D1 retention uplift `+6–10 pts`.

### Upgrade #2 — Radical ROI Clarity & 2-Currency Economy Purity
- **Owner:** `@economy-balancer`
- **Priority:** `P0` (Phase 2 Economy Model → Phase 4 Tests)
- **Beats:** *Train Station 2* event-currency soup & *Tiny Rails* opaque upgrades
- **Concrete Spec:**
  - Lock strictly to **Cash**, **Gems**, and permanent **Rail Baron IPO Shares** (`prestigeShares`) — **zero** temporary event currencies.
  - Implement closed-form geometric series math for `BulkMode` (`1 | 10 | 100 | 'MAX'`) with automated Vitest invariants ensuring `cost(MAX)` never overflows, never charges negative amounts, and matches sequential purchases exactly.
  - Expose **exact delta preview** on every `TrackDef` and `FactoryDef` card (e.g., `+14.2/s`, `ROI: 28s`) plus exact IPO Share gain preview (`+X Shares → +Y% permanent income`) before reset.
  - Balance `ActiveEvent` (`surge` / `dip` / `golden_express`): `dip` events lower **upgrade costs** (`upgradeDiscount` up to `40%`), turning a "bad" headline into a thrilling *buy-the-dip* moment rather than punishing idle players!
  - Set generous offline floor: `8h` free / `24h` VIP (`vipActive`), clamped monotonically against `lastMonotonicMark`.
- **Target KPI Impact:** Upgrade interaction rate `+25%`; D7 retention uplift via transparent IPO loop.

### Upgrade #3 — True One-Handed 9:16 Thumb-Zone Architecture
- **Owner:** `@ui-ux-designer`
- **Priority:** `P0` (Phase 3 HUD & Deck)
- **Beats:** *OpenTTD* / *Tiny Rails* landscape thumb strain & *Idle Miner Tycoon* modal fatigue
- **Concrete Spec:**
  - Strictly enforce the shared `VISUAL_STYLE_GUIDE.md` portrait proportions: **Top HUD `~9%`**, **Event/Streak Ribbon `~5%`**, **Interactive Diorama `44–48%`**, **Thumb-Zone Deck `38–42%`**.
  - Pin the `x1 | x10 | x100 | MAX` bulk selector directly above the compact upgrade cards and pin the 6-icon tab bar (`Tracks | Factory | Crew | Goals | IPO | Shop`) along the bottom safe-area inset.
  - Mandate **`tabular-nums`** across every cash, cash/sec, timer, and level label (zero layout jitter during high-speed income ticks) and **`>= 44px × 44px`** hit areas everywhere with `>= 4.5:1` contrast.
  - Enforce **Zero Cold-Start Pop-Up Ambush**: Daily 7-day streak & offline return claim appear as clean single-tap sheets only when actionable; shop offers live politely inside the `Shop` tab or a non-blocking micro-pill.
- **Target KPI Impact:** Single-hand usability score `100%` on `375×812` & `390×844` viewports; reduced Day-0 rage-quits.

### Upgrade #4 — Crisp Era Dioramas with Baked Offscreen Sprite Atlases
- **Owner:** `@environment-train-artist`
- **Priority:** `P1` (Phase 3 Art Atlases)
- **Beats:** *Pocket Trains* flat static map & *Train Station 2* heavy 3D battery drain
- **Concrete Spec:**
  - Deliver 4 instantly distinct visual worlds aligned to `VISUAL_STYLE_GUIDE.md` & `RegionId`:
    1. **Oakridge Valley (`steam`)** — morning sky, pine ridges, timber depot, brass-and-crimson steam locos.
    2. **Redrock Canyon (`diesel`)** — golden-hour terracotta mesas, steel trestle, teal/yellow diesel freighters.
    3. **Alpine Express (`electric`)** — glacial peaks, chalet station, white/cobalt bullet trains, cyan catenary.
    4. **Neo-Tokyo Megacity (`maglev`)** — twilight neon skyline, glass viaduct, pearlescent/magenta maglev pods.
  - Pre-bake static terrain layers and train/car sprites into **compact offscreen atlases** (Region 1 inline for `< 1.5s` cold start; Regions 2–4 lazy-loaded).
  - High figure-ground contrast between trains/cargo cars and track backgrounds so even at `25+` trains per track, players immediately read silhouettes and speed differences.
- **Target KPI Impact:** Screenshot/store-conversion appeal on par with *Train Station 2* at `< 25%` of the GPU/battery cost.

### Upgrade #5 — Sub-16ms Tactile Juice, Coin Flights & Adaptive Degradation
- **Owner:** `@motion-vfx-designer`
- **Priority:** `P1` (Phase 3 VFX Pools)
- **Beats:** *Tiny Rails* sluggish tap feel & *Idle Miner Tycoon* late-game particle stutter
- **Concrete Spec:**
  - Pre-allocate **fixed-size object pools** for steam puffs, heat plumes, catenary sparks, maglev plasma trails, flying coins, and floating income texts (`poolDrops` tracked cleanly in `RuntimeTelemetry` — zero runtime GC).
  - Deliver **`< 16ms` tap response**: train squash/stretch impulse + wheel spark burst + track glow pulse.
  - Animate **Bezier coin arcs (`0.55–0.80s`)** easing directly into the Top HUD Cash pill with spring bounce (`1.0 → 1.14 → 1.0`). Cap concurrent visual coin icons gracefully under dense delivery storms while keeping exact cash accounting intact.
  - Wire automatic **quality throttling**: if `settings.lowPowerMode` is on or rolling FPS drops below `45`, trim ambient background particles while preserving hero tap juice and coin feedback.
- **Target KPI Impact:** Higher active tap engagement per session; silky visual polish verified across mid-range mobile viewports.

### Upgrade #6 — Zero-GC 100+ Train Simulation + Unbreakable Monotonic Cloud Sync
- **Owner:** `@core-gameplay-dev` (coordinated with `@hyper-scale-architect`)
- **Priority:** `P0` (Phase 3 Core Loop → Phase 5 Sync)
- **Beats:** *Idle Miner Tycoon* / *OpenTTD* late-game lag & *Pocket Trains* / *Tiny Rails* cloud-sync loss
- **Concrete Spec:**
  - Structure hot-path train simulation over pre-allocated flat arrays/pools targeting **0 object allocations/frame** in `tick()`/`render()`, locked `60–120 FPS` (`< 16.6ms` / `< 8.3ms`) with **100+ active trains** simultaneously on screen.
  - Enforce **local-first `< 1ms` input latency**: every command mutates local state instantly, writes atomically to persistent storage, and queues an idempotent `SyncEnvelope` with `shardId`, `revision` (monotonic CRDT counter), and `idempotencyKey`.
  - Harden `SaveStateV1` with `checksum` validation and `lastMonotonicMark` anti-clock-rollback (preventing both accidental time-zone glitches and clock-skip exploits from corrupting saves).
  - Provide a clear **"Synced ✓ / Saving… / Offline-Safe"** subtle status indicator in Settings so players *never* doubt their progress is safe.
- **Target KPI Impact:** Eliminates the #1 catastrophic 1-star review driver (lost saves) and protects ratings among long-term whales.

### Upgrade #7 — Trust-First Conversion Stack (Zero Forced Ads + Instant-Claim "No Ads")
- **Owner:** `@monetization-billing-dev`
- **Priority:** `P0` (Phase 5 Billing Adapters)
- **Beats:** *Tiny Rails* / *Idle Miner Tycoon* forced interstitials & deceptive "Remove Ads" packs
- **Concrete Spec:**
  - Hard-code **zero forced interstitial triggers** across the entire codebase.
  - Build 4 high-intent **opt-in Rewarded Ad** placements with clear payoff badges:
    1. *2x Empire Boost* (`activeBoostSec`, stackable cap)
    2. *Double Offline Earnings* (shown on return sheet)
    3. *Cargo Surge Extension / Instant Golden Express*
    4. *Free Daily Gem Bonus* (Shop tab)
  - Make `entitlements.noAds` a **true VIP-trust differentiator**: owning it grants **instant claim** of those rewarded perks with zero video wait.
  - Implement clean StoreKit 2 (iOS) + Google Play Billing v7 (Android) adapter interfaces with idempotent server receipt validation hooks, plus **one honest Starter Pack** (`starterPackOwned`) unlocked as a subtle option after the player's first real milestone.
- **Target KPI Impact:** Higher IAP trust & review sentiment (`4.6+` star defense) while capturing high eCPM opt-in rewarded views and stronger No-Ads / VIP conversion.

### Upgrade #8 — Procedural BPM-Synced Rail Soundscape (Zero Audio Bloat)
- **Owner:** `@audio-sfx-engineer`
- **Priority:** `P2` (Phase 3–4 Audio Pass)
- **Beats:** Muted mobile tycoons & repetitive/bulky MP3 loops
- **Concrete Spec:**
  - Synthesize 100% of audio via lightweight **Web Audio procedural graphs** — zero bulky audio asset downloads, safeguarding `< 1.5s` cold start.
  - Give each `LocoClass` a distinct tactile voice: brass steam whistle + rhythmic *chug-chug*, dual-tone diesel horn, crisp electric chime whoosh, and futuristic maglev harmonic glide.
  - Sync subtle chug cadence to active train speed/overdrive, and trigger **ascending pentatonic coin chimes** on rapid deliveries/taps — gated by a **polyphony limiter & soft compressor** so 100+ active trains sound warm and rich, never clipped or fatiguing.
  - Respect `settings.sfxEnabled`, `settings.musicEnabled`, and `settings.hapticsEnabled` independently, unlocking audio cleanly on first gesture (iOS Safari/WKWebView safe).
- **Target KPI Impact:** Memorable tactile brand feel during sound-on sessions without punishing mobile data or cold start.

---

## 6. Dev's Live Store Verification Checklist (`[Verify Live]`)

Because this sandbox lacks live web browsing, Dev should run a quick live browser pass across the App Store, Google Play, and Reddit/community threads to verify and calibrate:

- [ ] **Current Ratings & Review Clusters (last 30–90 days):** Confirm live iOS/Android star ratings and top 1-star complaints for *Train Station 2*, *Pocket Trains*, *Tiny Rails*, and *Idle Miner Tycoon*.
- [ ] **Live Ad Behavior (Fresh Install):** Confirm current forced interstitial cadence in *Tiny Rails* and *Idle Miner Tycoon*, and exact rewarded-ad boost durations/multipliers in *Egg, Inc.* and *IMT*.
- [ ] **Current Pricing & SKU Anchors (USD):** Check Starter Pack, No-Ads Pass, VIP/Pro Permit, and Piggy Bank equivalents in *Egg, Inc.*, *Train Station 2*, *Idle Miner Tycoon*, and *Tiny Rails* so `@monetization-billing-dev` prices competitively.
- [ ] **Event Pass Complexity:** Snapshot *Train Station 2*'s active event screen to confirm currency count and pass duration (sharpening our anti-bloat marketing angle).
- [ ] **ASO Title & Keyword Landscape:** Validate *Ironline Tycoon: Rail Empire* keyword saturation and visual icon contrast against top-10 portrait train tycoon results (share findings with `@aso-release-manager`).
- [ ] **OpenTTD Mobile UX Audit:** Confirm current portrait/touch complaints on Google Play to sharpen our one-handed positioning copy.

---

## 7. Action Summary for `STATE.md` Section 4

| Milestone | Upgrade Pitch | Assigned Owner | Priority | Target Status |
|---|---|---|---|---|
| Phase 2–3 | #1 Zero-Wall Dispatch & 90s First-Empire Hook | `@game-designer` | P0 | Assigned |
| Phase 2–4 | #2 Radical ROI Clarity & 2-Currency Bulk Math (`x1/x10/x100/MAX`) | `@economy-balancer` | P0 | Assigned |
| Phase 3 | #3 True One-Handed 9:16 Thumb-Zone Architecture (`44px+`, `tabular-nums`) | `@ui-ux-designer` | P0 | Assigned |
| Phase 3 | #4 Crisp Era Dioramas w/ Offscreen Sprite Atlases (4 Regions) | `@environment-train-artist` | P1 | Assigned |
| Phase 3 | #5 Sub-16ms Tactile Juice, Coin Flights & Adaptive Degradation | `@motion-vfx-designer` | P1 | Assigned |
| Phase 3–5 | #6 Zero-GC 100+ Train Loop + Monotonic CRDT Cloud Sync | `@core-gameplay-dev` | P0 | Assigned |
| Phase 5 | #7 Trust-First Conversion Stack (0 Forced Ads + Instant-Claim No-Ads) | `@monetization-billing-dev` | P0 | Assigned |
| Phase 3–4 | #8 Procedural BPM-Synced Rail Soundscape (Zero Audio Bloat) | `@audio-sfx-engineer` | P2 | Assigned |

---

*Next Competitor Deliverable:* **Rival Memo #2** (Phase 6) — Post-build screenshot/UX side-by-side comparison using Dev's live browser viewport captures and ASO store-page teardown.
