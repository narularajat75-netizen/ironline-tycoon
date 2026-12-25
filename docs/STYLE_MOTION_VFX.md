# Ironline Tycoon: Rail Empire — Motion & VFX Style Spec

> **Owner:** `@motion-vfx-designer` (Parallel Design Trio #3)  
> **Companion Anchor:** [VISUAL_STYLE_GUIDE.md](./VISUAL_STYLE_GUIDE.md)  
> **Runtime Module:** [`src/render/VfxPool.ts`](../src/render/VfxPool.ts)  
> **Target Envelope:** Locked `60–120 FPS` • Zero GC allocations inside `update()` / `render()` • Respects `prefers-reduced-motion` & `lowPowerMode`

---

## 1. Motion Philosophy & Visual Pillars

1. **Tactile Brass Weight:** Every interaction feels like pulling a real locomotive lever or dropping a stamped brass coin onto a wooden ledger — snappy anticipation, crisp overshoot, zero mushy float.
2. **Instant Tap Readability (`< 16ms`):** Taps anywhere on the railway diorama immediately produce wheel sparks, a subtle expanding shock ring, locomotive squash, and upward-popping cash feedback.
3. **Zero-Stutter Scale (100+ Trains):** Heavy traffic intensifies warmth and excitement without ever overflowing frame budgets or triggering GC pauses. All emitters draw from fixed, pre-allocated typed-array pools.
4. **Cohesive Region Identity:** Particle silhouettes and colors shift cleanly across the 4 regions defined in `VISUAL_STYLE_GUIDE.md` so unlocking a new line feels like entering a new world.

---

## 2. Pre-Allocated Pool Budgets (Zero-Allocation Contract)

All runtime VFX live inside a single `VfxPool` instance backed by **Struct-of-Arrays (SoA) TypedArrays** (`Float32Array`, `Uint8Array`) and pre-filled string slots. Zero `new`, zero object literals, zero `.push()/.splice()`, zero template strings, and zero `ctx.shadowBlur` are allowed inside `update()` or `render()`.

| Pool | Capacity | Internal Storage | Approx. RAM | Overflow Policy |
|---|---:|---|---:|---|
| **Particles** | `420` | `Uint8Array` + 15× `Float32Array` + pre-filled `string[420]` | ~27 KB | Increment `drops` counter & reject spawn (hard cap preserves frame time) |
| **Flying Coins** | `96` | `Uint8Array` + 16× `Float32Array` | ~6.2 KB | Increment `drops` counter & coalesce value into caller or next coin |
| **Floating Texts** | `64` | `Uint8Array` + 8× `Float32Array` + 3× `string[64]` | ~3.0 KB | Increment `drops` & recycle **oldest** text slot so milestones/overdrive always show |
| **Total Static Pool** | **`580` slots** | Zero heap churn after construction | **< 40 KB** | Reusable `{x,y}` & `{particles,coins,texts,drops}` return tuples |

### 2.1 Particle Kind Budget Breakdown (Soft Guidelines inside 420-slot pool)

| Kind | Typical Share | Life (`s`) | Size (`px`) | Visual Language |
|---|---:|---:|---:|---|
| `steam` | ~110 | `0.65–1.15` | `4 → 16` | Billowing off-white `#f1f5f9` circles with gentle upward buoyancy & wind drift |
| `smoke` | ~60 | `0.75–1.30` | `5 → 19` | Darker diesel exhaust `#475569` / `#64748b`, slower dissipation |
| `dust` | ~50 | `0.40–0.75` | `3 → 11` | Warm Redrock terracotta/sand plumes `#d6b89c` hugging rails |
| `spark` | ~80 | `0.18–0.38` | `1.5–2.6` streak | High-velocity brass/amber `#ffe08a` → `#f5b83d` streaks with gravity |
| `plasma` | ~50 | `0.22–0.44` | `2.0–3.5` core | Dual-pass electric cyan `#38bdf8` / magenta `#e879f9` arcs (zero `shadowBlur`) |
| `confetti` | ~56 | `1.20–2.10` | `4×7` tumbling quad | Rotated 2D paper flutter (`cos(phase)` flip) across 6 brand colors |
| `ring` | ~14 | `0.28–0.48` | `6 → 34` radius | Crisp expanding shock/boost ring for taps, upgrades & dispatch pulses |

### 2.2 Region Emitter Signatures

| Region | Loco Class | Idle / Cruise Emitter | Overdrive / Tap Accent |
|---|---|---|---|
| **Oakridge Valley** | Steam | `spawnSteam` (`#f1f5f9` / `#e2e8f0`, soft rise) | Brass sparks (`#ffe08a`) + white pressure ring |
| **Redrock Canyon** | Diesel | `spawnSteam` (`smoke`/`dust` tint `#d6b89c` & `#64748b`) | Amber heat sparks (`#f5b83d`) + canyon dust burst |
| **Alpine Express** | Electric | `spawnPlasma` (crisp cyan `#38bdf8` pantograph arcs) | Electric cyan spark fan + glacial halo ring |
| **Neo-Tokyo Megacity** | Maglev | `spawnPlasma` (cyan `#38bdf8` + magenta `#e879f9` ribbon) | High-speed dual-color plasma trail + neon shock ring |

---

## 3. Flying Gold Coin Bezier Timing

Coins originate from the delivering station or tapped locomotive and arc straight into the **Top HUD Cash Pill** `(targetX, targetY)`.

### 3.1 Path Geometry (Quadratic Bezier)
For start $P_0 = (x_0, y_0)$ and Top HUD target $P_2 = (t_x, t_y)$:

$$B(u) = (1 - u)^2 P_0 + 2(1 - u)u P_1 + u^2 P_2$$

- **Control Point $P_1$:**
  - Midpoint bias: $M_x = (x_0 + t_x) \cdot 0.5$, $M_y = \min(y_0, t_y) - \text{arcLift}$
  - Horizontal fan-out: alternating/random lateral spread `±(28–90 px)` so coins form an inviting ribbon instead of stacking in a straight line.
  - Vertical arc lift: `clamp(distance * 0.24, 48, 128) px` upward (slightly above target for a swooping catch).
- **Duration:** `0.55s–0.80s` per coin (randomized per coin within the cluster for organic clustering).
- **Launch Stagger:** `0.035s` delay between successive coins in the same `spawnCoins()` burst (capped at `0.28s` total stagger so bursts feel snappy).
- **Easing Curve (`easeInCubic` blend):**
  $$u = 0.25 \cdot t + 0.75 \cdot t^3$$
  Slight early hang so the player sees the coin burst from the station, followed by brisk magnetic acceleration straight into the Cash Pill.
- **Spin-Scale Shimmer:**
  - Horizontal coin width: `rx = radius * max(0.18, |cos(spinPhase)|)` (simulates 3D brass coin flip with zero transforms/allocations).
  - Scale curve: quick pop `0.65 → 1.15` over first `18%`, settle `1.0` mid-flight, tighten `1.0 → 0.78` on magnetic impact.
  - Specular glint: crescent flash `#ffe08a` + dark brass rim `#b45309` + body `#f5b83d`.
- **Arrival Callback:** When `t >= 1`, `onCoinArrive(value, targetX, targetY)` fires once per coin so the HUD Cash Pill triggers its bounce (`1.0 → 1.14 → 1.0`) and chime.
- **Per-Delivery Coin Cap:** Clamp visual coin count to `1–10` coins for routine deliveries, `12–18` for Surge/Golden Express, and `20–24` for IPO/daily rewards. Never spawn 1 coin per dollar!

---

## 4. Floating Cash Text & Callout Popups

Used for delivery earnings (`+$1.2K`), boosts (`+25%`), and viral events (`SURGE x3!`, `OVERDRIVE!`, `IPO COMPLETE!`).

| Preset | Typical Color | Outline | Life (`s`) | Rise (`px/s`) | Base Scale |
|---|---|---|---:|---:|---:|
| Cash Delivery (`+$1.2K`) | `#ffe08a` (warm gold) | `#0b1826` | `0.85` | `-52` | `1.0` |
| Surge / Profit (`SURGE x3!`) | `#22c55e` (emerald) | `#0b1826` | `1.15` | `-44` | `1.22` |
| Overdrive (`OVERDRIVE!`) | `#38bdf8` (cyan) | `#0b1826` | `1.10` | `-48` | `1.28` |
| Market Dip / Alert | `#ef4444` (crimson) | `#0b1826` | `1.05` | `-40` | `1.10` |

### 4.1 Pop-Scale & Fade Curve
Normalized lifetime $p = \text{age} / \text{life} \in [0, 1]$:
- **Pop-In (`0 ≤ p < 0.16`):** Ease-out overshoot using quadratic/back punch `0.55 → 1.24`:
  - `scale = baseScale * (0.55 + 0.69 * easeOutBack(p / 0.16))`
- **Settle (`0.16 ≤ p < 0.34`):** Crisp settle `1.24 → 1.0`.
- **Hold (`0.34 ≤ p < 0.68`):** Steady `1.0` at full `alpha = 1.0` for instant mobile readability.
- **Fade-Out (`0.68 ≤ p ≤ 1.0`):** Smooth fade `alpha = 1 - ((p - 0.68) / 0.32)^2`, slight lift deceleration (`vy *= 0.96`).
- **Zero-Allocation Font Rendering:** Font strings are **quantized into a pre-built lookup table** (`FONT_LUT`) at module load (10px–28px rounded bold system font), so `ctx.font` never allocates strings inside `render()`.

---

## 5. Squash-and-Stretch Curves

Exported via zero-allocation helper `VfxPool.evalSquashStretch(progress, intensity, out)` (and matching CSS spring tokens for DOM panels):

### 5.1 Station Loading Bounce
Triggered when a train arrives, unloads cargo, and kicks coins skyward.
- Duration: `0.28s` (`p ∈ [0, 1]`)
- Intensity: `0.18` (standard train), `0.26` (Golden Express / Overdrive)
- Curve (volume-preserving damped elastic):
  $$\text{osc} = \sin(p \cdot 2\pi \cdot 1.75) \cdot (1 - p)^2 \cdot \text{intensity}$$
  $$\text{scaleX} = 1 + \text{osc}, \qquad \text{scaleY} = \frac{1}{\text{scaleX}}$$
- Keyframes: impact squash `(1.18, 0.85)` → rebound stretch `(0.91, 1.10)` → micro-settle `(1.03, 0.97)` → rest `(1.0, 1.0)`.

### 5.2 Tap-to-Boost Locomotive Squash
- Duration: `0.18s`
- Immediate press compression on tap frame (`< 16ms`): `(1.14, 0.88)` → forward stretch `(0.94, 1.06)` → rest `(1.0, 1.0)`.

### 5.3 Top HUD Cash Pill Coin-Arrival Bounce
- Triggered inside `onCoinArrive` (throttled with a `0.06s` re-trigger re-punch so streams pulse smoothly instead of freezing flat).
- Peak: `1.0 → 1.14 → 1.0` over `0.16s` (`cubic-bezier(0.22, 1, 0.36, 1)`).

### 5.4 Upgrade Button Spring Press (DOM/CSS)
- Active press: `scale(0.96)` in `60ms`
- Release / purchase confirm: `scale(1.04) → scale(1.0)` over `180ms` + emerald/brass flash ring (`box-shadow` opacity `0.7 → 0`).

---

## 6. Micro Camera Shake Rules

Micro shake sells power **without causing nausea** on a small 9:16 portrait screen held in one hand.

| Trigger Event | Intensity (`px`) | Duration (`s`) | Notes |
|---|---:|---:|---|
| Standard Tap-to-Boost | `0` (or `1.0` on combo ≥ 5) | `0.08` | Keep ordinary tapping rock-steady |
| Overdrive Activation | `3.5` | `0.24` | Crisp rumble paired with cyan shock ring |
| Track / Factory Unlock | `2.8` | `0.20` | Plus small confetti burst |
| Region Unlock / Milestone | `5.0` | `0.32` | Biggest standard gameplay punch |
| IPO Rail Merger | `6.5` | `0.42` | Capped peakshake + full celebratory confetti |
| Daily Streak Claim | `2.2` | `0.18` | Light joyful pop |

### Envelope & Hard Caps
- **Hard Max Intensity Cap:** `8.0 px` radial displacement.
- **Trigger Policy:** Only replaces active shake if `newIntensity >= currentRemainingIntensity`, so a small tap never cuts off an IPO shake.
- **Quadratic Falloff:** `amp = shakeIntensity * (remaining / duration)^2` — aggressive initial thump that settles cleanly to exact `(0, 0)`.
- **High-Frequency Dual-Sine Offset:** Uses deterministic phase oscillators (`sin(t * 71.3)`, `cos(t * 89.7)`) rather than `Math.random()` jitter artifacts, feeling mechanical and punchy like rail steel vibration.
- **Zero-Allocation Read:** `getShakeOffset()` mutates and returns a single internal `{ x, y }` object. Callers must read `.x` / `.y` before calling it again.

---

## 7. Celebratory Confetti Bursts

Triggered on **track/factory unlocks**, **region unlocks**, **IPO Rail Merger**, **contract claim**, and **7-day daily streak claims**.

- **Count:** `18–24` (small unlock / daily claim), `36–48` (region unlock), `56–72` (IPO Rail Merger).
- **Palette:** Brand-aligned celebration mix: `#f5b83d`, `#22c55e`, `#38bdf8`, `#f43f5e`, `#a855f7`, `#ffe08a`.
- **Physics:** Fast radial-upward fountain cone (`-155°` to `-25°`), air drag (`0.955` per 60Hz tick), light gravity (`280 px/s²`), sinusoidal horizontal flutter sway, and tumbling 2D card flip (`scaleY = cos(phase)`).
- **No `shadowBlur` or gradients:** Flat crisp rectangles with rotated vertices computed inline.

---

## 8. `prefers-reduced-motion` Accessibility Spec

`VfxPool` checks `window.matchMedia('(prefers-reduced-motion: reduce)')` automatically on construction (safely guarded for headless Node/Vitest) and exposes `setReducedMotion(enabled: boolean)`.

When reduced motion is active:
- **Camera Shake:** Strictly disabled (`triggerShake` is a no-op; `getShakeOffset()` always returns `{0, 0}`).
- **Ambient Particles (`steam`, `smoke`, `dust`):** Spawn rate scaled to `30%` (subtle atmospheric presence only).
- **Confetti & High-Energy Bursts:** Confetti capped to `<= 8` gentle slow-drifting pieces (or suppressed on minor events); sparks capped to `<= 3`.
- **Flying Coins:** Still clearly reward deliveries, capped at `3` calm shorter-arc coins (`0.38s`, minimal spin wobble) so the visual economy remains unmistakable.
- **Floating Cash Text:** **Preserved at 100% legibility** (`+$1.2K`, `SURGE x3!`) with instant crisp fade-in/out and no overshoot bounce.
- **Squash & Stretch:** Reduced to `25%` amplitude or gentle opacity highlight.

---

## 9. Adaptive Quality Fallback (Frame-Time Governor)

To stay silky on both 120Hz ProMotion iPhones and older mid-range Android devices running 100+ trains:

1. **Clamped Delta Time:** `dt = clamp(rawDt, 0, 0.05)` so tab switching or OS interruptions never explode pools or falsely downgrade quality.
2. **Exponential Moving Average (EMA):** Smooths frame time every tick:
   $$\text{avgFrameMs} = \text{avgFrameMs} \cdot 0.92 + (dt \cdot 1000) \cdot 0.08$$
3. **Quality Scale (`0.35` – `1.0`):**

| Tier | Trigger Condition | `qualityScale` | Visual Effect |
|---|---|---:|---|
| **Ultra / High** | `avgFrameMs <= 18.0ms` (≥ 55 FPS) | `1.0` | Full particle density, dual-pass plasma cores, full coin shimmer |
| **Balanced** | `18.0 < avgFrameMs <= 22.5ms` (44–55 FPS) | `0.72` | Thin ambient steam/smoke/dust by ~28%, keep all coins/texts/sparks sharp |
| **Safe / Spike** | `avgFrameMs > 22.5ms` (< 44 FPS) | `0.45` | Aggressive ambient thinning, skip plasma outer halo pass, cap confetti |
| **Low Power Mode** | `lowPowerMode === true` | `0.35` | Explicit battery saver: minimal steam, single-pass sparks/plasma, crisp text & coins |

- **Priority Preservation:** Even at `0.35` quality, **floating cash texts** and **delivery coins** stay readable so core tycoon feedback never disappears — only ambient emitter density and secondary halo passes scale down.
- **Hysteresis:** Recovery back up toward `1.0` is gentler (`+0.025` max step) than emergency downgrade (`-0.08` max step) to prevent flicker at threshold boundaries.

---

## 10. Integration Reference

```ts
import { VfxPool } from './render/VfxPool';

const vfx = new VfxPool({
  onCoinArrive: (value, x, y) => {
    hud.pulseCashPill();
    audio.playCoinTick();
    // value is informational; economy already credited immediately on delivery
  },
});

// Inside fixed/rAF loop (zero allocations):
vfx.update(dt, state.settings.lowPowerMode);

// Before drawing diorama world:
const shake = vfx.getShakeOffset();
ctx.save();
ctx.translate(shake.x, shake.y);
// ... draw rails, stations, trains ...
ctx.restore();

// Draw VFX layer in screen/HUD-aligned coordinates so coins hit the exact Top HUD Cash Pill:
vfx.render(ctx);

// Telemetry hook:
const counts = vfx.getCounts(); // reusable { particles, coins, texts, drops }
telemetry.activeParticles = counts.particles;
telemetry.activeCoins = counts.coins;
telemetry.activeTexts = counts.texts;
telemetry.poolDrops = counts.drops;
```
