# Ironline Tycoon: Rail Empire — World, Train & Environment Art Guide

> **Author:** `@environment-train-artist` (Parallel Design Trio #2)  
> **Companion Anchor:** [VISUAL_STYLE_GUIDE.md](file:///home/antigravity/rail-empire/docs/VISUAL_STYLE_GUIDE.md)  
> **Runtime Implementation:** [`SpriteAtlas`](file:///home/antigravity/rail-empire/src/render/SpriteAtlas.ts)  
> **Art Direction:** Warm Sunlit Miniature Diorama × Tactile Brass Railway Dashboard (*Train Station 2* charm, *Mini Metro* silhouette clarity, *Idle Miner Tycoon* pop).

---

## 1. Diorama Layer Stack (Z-Order `0 → 8`)

All static world layers (Z `0–5`) are pre-baked into a single offscreen `<canvas>` per `(regionId, width, height, dpr)` so steady-state frame rendering issues **exactly one** `ctx.drawImage()` for the entire environment.

| Z | Layer | Cache Strategy | Key Contents & Visual Function |
|---|---|---|---|
| **0** | **Sky & Celestial Dome** | Baked (Backdrop) | Multi-stop atmosphere gradient, soft sun/moon disk, horizon haze bloom |
| **1** | **Far Atmospheric Silhouette** | Baked (Backdrop) | Low-contrast mountain ranges, sandstone mesas, jagged alpine peaks, distant megacity skyline |
| **2** | **Midground Biome & Landmarks** | Baked (Backdrop) | Rolling hills, river/canyon ravine/icy gorge, oil derrick base, stone viaduct arches, chalet silhouettes |
| **3** | **Region Flora & Structural Props** | Baked (Backdrop) | Layered pine clusters, saguaro cacti, snow-dusted spruces, neon tower signage, origin loading shed |
| **4** | **Track Embankments & Roadbeds** | Baked (Backdrop) | Graded gravel/sand/granite/carbon ballast beds, wooden/concrete/luminous sleepers, twin rail webs, top specular rail gleams, tie plates, catenary poles (Alpine) |
| **5** | **Grand Station Depot & Platform** | Baked (Backdrop) | Right-side destination terminal with roof trim, awnings, brass clock/signage, lit windows, platform edge safety line, cargo crates |
| **6** | **Live Animated World Accents** | Live (Zero-Alloc) | Spinning windmill sails (Oakridge), rocking derrick beam (Redrock), drifting cloud puffs, signal aspect lights, blinking rooftop beacons (Neo-Tokyo) |
| **7** | **Rolling Stock (Locos & Wagons)** | Baked Sprites | 4 `LocoClass` × 2 facing directions + 6 cargo wagon archetypes, depth-scaled across lanes `0..3` with grounded wheel contact shadows |
| **8** | **Juice, VFX & Lighting Tint** | Live (Pooled) | Steam/dust/spark/plasma particles, Bezier coin arcs, floating income pops, dynamic morning-to-dusk ambient tint pass |

---

## 2. Coordinate Contract & Pixel-Perfect Rail Alignment

The engine, VFX emitter, tap hitboxes, and `SpriteAtlas` share two pure deterministic layout helpers (usable in both browser and Node/Vitest headless tests):

### `getTrackLaneY(slotIndex, height)`
Clamps `slotIndex` to `[0, 3]` and returns the **top surface of the steel rail** (the exact wheel-contact datum):
- **Lane `0` (Back):** `0.500 × height` — depth scale `0.88`
- **Lane `1` (Mid-Back):** `0.635 × height` — depth scale `0.93`
- **Lane `2` (Mid-Front):** `0.770 × height` — depth scale `0.98`
- **Lane `3` (Front):** `0.905 × height` — depth scale `1.03`

At a typical portrait diorama height of `380 px`, lane spacing is `51.3 px`, giving generous breathing room above every locomotive roof (`32–40 px` scaled) so parallel trains never visually tangle.

### `getStationBounds(width)`
Anchors the destination **Station Depot** along the right margin to maximize the scenic westbound-to-eastbound approach runway (~70% of canvas width):
- `depotWidth = clamp(width × 0.27, 76, 138)`
- `right = width - max(8, width × 0.03)`
- `left = right - depotWidth`
- `centerX = (left + right) × 0.5`

A compact **Origin Yard** awning sits subtly at the far left (`0..~8% width`) to visually justify where departing trains originate without competing with the main Station Depot.

### Sprite Anchor Semantics
Every pre-baked sprite entry stores:
- `logicalWidth`, `logicalHeight`, `dpr`
- `anchorX` (horizontal body center)
- `anchorY` (bottom edge of wheel flanges / maglev rail datum)
- `frontCouplerX`, `rearCouplerX` (offsets from center for seamless multi-car coupling)

---

## 3. Sprite Atlas Memory Budget & Cold-Start Policy

DPR is clamped to `[1, 2]` (never allocating wasteful `3×` canvases on low-end mobile GPUs; `lowPowerMode` can force `1×`).

| Asset Group | Count | Logical Size | Size @ `DPR=2` | Estimated RAM (RGBA) | Bake Timing |
|---|---|---|---|---|---|
| Locomotives (`4` classes × `2` dirs) | 8 | `92 × 48 px` | `184 × 96 px` | `~552 KB` | Cold start (Region 1 ready) |
| Cargo Wagons (`6` types × `2` dirs) | 12 | `66 × 40 px` | `132 × 80 px` | `~495 KB` | Cold start |
| Drifting Cloud Puffs | 3 | `88 × 36 px` | `176 × 72 px` | `~149 KB` | Cold start |
| Active Backdrop (`oakridge`) | 1 | `390 × 380 px` | `780 × 760 px` | `~2.32 MB` | Cold start (`< 15 ms` target) |
| Lazy Backdrops (`redrock`, `alpine`, `neotokyo`) | 0–3 | `390 × 380 px` | `780 × 760 px` | `~2.32 MB` each | **Lazy** (only when unlocked/viewed) |

- **Cold-start atlas RAM (`DPR=2`, Region 1 only):** **~3.52 MB**
- **All 4 regions warm in memory (`DPR=2`):** **~10.48 MB** (on desktop `800×420` still `< 24 MB`)
- **Zero-allocation hot path:** `render()` performs zero object/array/canvas/gradient allocations; cached canvases are blitted directly with precomputed anchor offsets.
- **Resize hygiene:** Resizing `(width, height)` or changing `dpr` invalidates only the affected backdrop cache entry and never re-bakes rolling stock sprites.
- **Memory reclamation:** `disposeRegionBackdrop(regionId)` and `dispose()` let the shell shed offscreen buffers on low-memory warnings or teardown.

---

## 4. Locomotive Silhouettes & Color Signatures

Every locomotive must read unmistakably at a glance on a `5.5"` phone screen against all four region skies:

1. **Steam (`steam`) — *Ironwood Brass Express***
   - **Silhouette:** Tall flared smokestack, cylindrical boiler with twin brass domes, swept sloped cowcatcher, large spoked crimson driving wheels with brass coupling rod, tall cab, coal bunker.
   - **Palette:** Deep crimson `#b91c1c` / `#dc2626`, burnished brass `#f5b83d` / `#ffe08a`, matte charcoal iron `#1e293b`, warm headlamp glow `#fef08a`.
   - **Signature read:** Warm circular headlamp rim + connecting rod sheen + brass boiler bands.

2. **Diesel (`diesel`) — *Canyon Twin-Cab Hauler***
   - **Silhouette:** Bold chamfered twin-cab freight nose, flat high-shoulder hood with side radiator louver grilles, heavy recessed fuel tank slung between dual bogie trucks.
   - **Palette:** Deep industrial teal `#0f766e` / `#14b8a6`, signal yellow chevron band `#facc15` / `#f59e0b`, steel bogies `#334155`, amber roof beacons.
   - **Signature read:** Diagonal twin-tone racing stripe + chunky freight mass.

3. **Electric (`electric`) — *Alpine Cobalt Bullet***
   - **Silhouette:** Long aerodynamic chisel nosecone, sleek continuous flush roofline, recessed smoked cockpit glass with sky streak, rooftop diamond **pantograph** touching the catenary plane.
   - **Palette:** Pearlescent white `#f8fafc` / `#e2e8f0`, cobalt rail blue `#1d4ed8` / `#2563eb`, sky-cyan pinstripe `#38bdf8`, copper pantograph head `#f59e0b`.
   - **Signature read:** Swept bullet profile + raised pantograph silhouette.

4. **Maglev (`maglev`) — *Neo-Tokyo Plasma Pod***
   - **Silhouette:** Low-slung sculpted pod hovering **`4 px` above the rail datum**, panoramic wrap-around canopy, split rear thruster fin, glowing underbelly levitation field casting cyan light onto the induction rails.
   - **Palette:** Pearl-indigo shell `#cbd5e1` / `#1e1b4b`, electric cyan `#22d3ee`, neon magenta `#e879f9`, core white highlight `#f0f9ff`.
   - **Signature read:** Visible air-gap hover + bi-color cyan/magenta plasma trim.

### Cargo Wagon Archetypes (`6` Variants)
All wagons share unified dual-bogie wheelbases and brass/steel couplers so mixed consists lock together cleanly:
- **`timber`** *(Oakridge default)* — Flatbed stake car carrying stacked pine logs with bright cut-wood rings & brass chains.
- **`grain`** — Rounded golden-wheat hopper car with olive structural ribs and twin top loading hatches.
- **`ore`** *(Redrock default)* — Heavy slate gondola overflowing with faceted dark iron/copper ore chunks & mineral highlights.
- **`fuel`** — Pressurized cylindrical tank car with ivory/crimson bands, safety dome, and liquid specular strip.
- **`steel`** *(Alpine default)* — Industrial flatbed strapped with brushed-steel I-beams and heavy sheet coils.
- **`tech`** *(Neo-Tokyo default)* — Enclosed futuristic navy/white container pod with glowing cyan/magenta core strips.

---

## 5. Region Storytelling & Environmental Details

### 1. Oakridge Valley (`oakridge` · Steam)
- **Mood:** Crisp sunlit morning meadow (`#7bc6f0 → #dff4ff`).
- **Landmarks:** Layered emerald pine ridges, winding sparkling river curving beneath stone abutments, distant red barn & wooden silo, hillside **windmill** (live spinning blades anchored via `getBackdropPropAnchors()`).
- **Track & Depot:** Warm gravel ballast, dark oak sleepers, gleaming brushed-steel rails; cozy **Timber Gable Depot** with red-and-cream striped awning, brass station clock, warm glowing windows, stacked lumber crates, and semaphore signals.

### 2. Redrock Canyon (`redrock` · Diesel)
- **Mood:** Golden-hour desert glow (`#f59e62 → #fde68a`) with low warm sun disk.
- **Landmarks:** Stepped stratified terracotta mesas & sunlit sandstone buttes, saguaro cacti & sage scrub, dramatic **riveted steel trestle bridge** spanning a canyon ravine, distant **oil derrick** (animated pumping beam anchor), wooden elevated water tower.
- **Track & Depot:** Rust-ochre ballast, weathered desert ties, warm sunlit rail crowns; **Adobe & Corrugated Steel Freight Depot** with amber warning lamps and slatted desert shade awning.

### 3. Alpine Express (`alpine` · Electric)
- **Mood:** Crisp high-altitude glacial daylight (`#60a5fa → #e0f2fe`).
- **Landmarks:** Faceted snow-capped peaks with cool-blue shadow planes, stone **mountain tunnel portals** framing the upper line, snow-laden spruce groves, cozy timber **Alpine chalets** with pitched snowy roofs & amber lit windows, arched granite viaduct over an icy turquoise gorge.
- **Track & Depot:** Pale granite ballast, concrete sleepers, icy-blue rimlit rails with subtle **overhead catenary poles & sagging wires**; **Alpine Chalet Depot** with carved gable fascia, forest-green/crimson awning, and hanging snow lanterns.

### 4. Neo-Tokyo Megacity (`neotokyo` · Maglev)
- **Mood:** Twilight cyberpunk neon (`#1e1b4b → #4c1d95`) with violet horizon bloom.
- **Landmarks:** Layered megacity skyscrapers with dense amber/cyan/magenta window grids, geometric glowing neon signage strips, rooftop aviation beacons (animated blink anchors), elevated **glass-and-steel monorail viaduct** arching across the skyline.
- **Track & Depot:** Dark carbon-slate deck, **luminous cyan glowing induction coils / sleepers**, chrome rails with subtle rail-glow aura; **Neo-Glass Terminal Canopy** with curved illuminated ribs, holographic departure board strips, and magenta edge lighting.

---

## 6. Dynamic Lighting & Accessibility Standards

- **Time-of-Day Tint (`drawDynamicLightingOverlay`)**: Subtle non-destructive ambient tint sweeps smoothly from crisp morning (`0.0`) → golden afternoon (`0.45`) → warm amber dusk (`0.72`) → cool twilight blue (`0.95`), preserving `>= 4.5:1` silhouette contrast on trains at every phase.
- **Low-Power Degradation**: When `lowPowerMode` is enabled, `SpriteAtlas` can be initialized or updated with `maxDpr = 1`, skipping non-essential atmospheric shimmer while keeping all train silhouettes and track lines razor-sharp.
- **Color-Blind Friendly Readability**: Every locomotive class and cargo wagon is differentiated primarily by **silhouette geometry and value contrast**, never hue alone.
