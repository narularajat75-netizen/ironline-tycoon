# Ironline Tycoon: Rail Empire — Procedural Audio & Haptics Design

> **Owner:** `@audio-sfx-engineer`  
> **Runtime Modules:** [`src/audio/AudioEngine.ts`](file:///home/antigravity/rail-empire/src/audio/AudioEngine.ts) • [`src/audio/Haptics.ts`](file:///home/antigravity/rail-empire/src/audio/Haptics.ts)  
> **Test Suite:** [`tests/audio.test.ts`](file:///home/antigravity/rail-empire/tests/audio.test.ts)  
> **Asset Footprint:** **0 KB** external audio downloads (100% Web Audio API synthesis + zero-dependency Capacitor Haptics bridge)

---

## 1. Design Goals & Guarantees

1. **Instant Cold Start & Zero Bloat:** No MP3/OGG decoding, no asset fetches, and zero runtime npm dependencies (`package.json` `dependencies` stays empty).
2. **Clip-Proof Under 100+ Active Trains:** A master bus lowpass + brickwall-style `DynamicsCompressorNode`, strict per-sound cooldowns, and a hard SFX voice cap guarantee mobile speakers never clip during dense delivery cascades or overdrive taps.
3. **Cohesive D-Major Soundscape:** Coin chimes, steam whistle, fanfares, and the optional adaptive music bed share a unified D-major / pentatonic tonal center so overlapping feedback always sounds musical rather than chaotic.
4. **Zero Per-Sound GC Churn:** Noise and unlock buffers are synthesized once at unlock and reused via offset reads across the lifetime of the session.
5. **Safe Mobile Lifecycle:** First-gesture unlock handles iOS Safari / WKWebView hardware audio gating; `visibilitychange` auto-mutes and stops the scheduler when backgrounded; haptics degrade cleanly from Capacitor native calls to `navigator.vibrate`.

---

## 2. Anti-Clipping Signal Bus Graph

Initialized lazily in [`AudioEngine.initGraph()`](file:///home/antigravity/rail-empire/src/audio/AudioEngine.ts#L673-L723) on the first user gesture:

```mermaid
flowchart LR
  SFX["SFX Voices<br/>(Whistles, Coins, Clicks,<br/>Boost, Fanfare, Alerts, Chugs)"] --> sfxGain["sfxGain<br/>(0.85 when ON / 0 when OFF)"]
  MUS["Adaptive Music Bed<br/>(Bass, Marimba, Rail Brush)"] --> musicGain["musicGain<br/>(0.28 when ON / 0 when OFF)"]
  sfxGain --> lp["BiquadFilterNode<br/>lowpass @ 14 kHz, Q = 0.7"]
  musicGain --> lp
  lp --> comp["DynamicsCompressorNode<br/>threshold -12 dB • knee 12 dB<br/>ratio 10:1 • atk 3 ms • rel 140 ms"]
  comp --> masterGain["masterGain<br/>(0.9 active / 0.0001 hidden)"]
  masterGain --> dest["ctx.destination"]
```

### Bus Constants & Voice Governance

| Parameter | Value | Purpose |
| :--- | :--- | :--- |
| `MASTER_LEVEL` | `0.9` | Leaves headroom ahead of DAC output |
| `SFX_LEVEL` | `0.85` | Default SFX bus gain (smooth ramp `τ = 20 ms` on toggle) |
| `MUSIC_LEVEL` | `0.28` | Background bed level (smooth ramp `τ = 50 ms` on toggle) |
| `masterFilter` | `lowpass`, `14000 Hz`, `Q = 0.7` | Rolls off harsh aliasing/ultrasonic fizz on tiny phone speakers |
| `compressor` | `-12 dB` / knee `12` / ratio `10:1` / `3 ms` atk / `140 ms` rel | Soft brickwall limiter against stacked train arrivals and fanfares |
| `MAX_ACTIVE_VOICES` | `20` | Hard cap checked by `canAllocateVoice(needed)` before synthesizing SFX |

### Shared Precomputed Buffers (`createSharedBuffers`)

Allocated once when the `AudioContext` is created (`length = ctx.sampleRate`, i.e., **1 second mono**):

- **`whiteNoiseBuffer`:** Uniform `[-1, 1]` samples — used for wooden/brass upgrade click transients and rail-clack tie bursts.
- **`pinkNoiseBuffer`:** Paul Kellet 3-pole warm approximation (`b0, b1, b2`, scaled by `0.24`) — used for steam whistle breath, turbo boost whoosh, maglev air cushion, train chug puffs, and high-energy music brush texture.
- **`silentUnlockBuffer`:** 1-sample silent buffer played once directly to `ctx.destination` to satisfy iOS WKWebView hardware audio unlocking.

---

## 3. Cooldown Throttling Matrix

All SFX entry points check `readySfxContext()` (verifies `sfxEnabled && !disposed && !pageHidden && ctx.state === 'running'`), enforce millisecond cooldowns using `performance.now()` (with `Date.now()` fallback), and guard voice headroom:

| Trigger Method | Cooldown (`COOLDOWN_MS`) | Min Voices Checked (`canAllocateVoice`) | Notes |
| :--- | :---: | :---: | :--- |
| `playWhistle(locoClass)` | `160 ms` global / `220 ms` per class | `2` | Dual gate prevents spam across simultaneous dispatches |
| `playCoin(combo)` | `55 ms` | `1` (+`1` for combo echo) | 100+ simultaneous arrivals collapse to **1** clean chime |
| `playUpgrade(level)` | `45 ms` | `2` | Rapid bulk/spam tapping stays crisp without smearing |
| `playBoostTap()` | `55 ms` | `2` | Matches tactile overdrive rail-tap cadence |
| `playFanfare()` | `350 ms` | `3` | Protects triumphant chord from double-triggering |
| `playEventAlert(positive)` | `250 ms` | `2` | Surge / Golden Express / Market Dip stingers |
| `playChugTick(intensity)` | `120 ms` | `1` | Tie click skipped unless `activeVoices < 16` |

> **Voice Tracking Detail:** `trackVoice()` increments `activeVoices` on `start()` and decrements it in `node.onended` (clamped to `>= 0`). This guarantees SFX voices self-free as they finish. Adaptive music bed notes schedule directly onto `musicGain` with bounded `start()`/`stop()` times outside the SFX voice counter so dense rail traffic never drops a beat of the background pulse.

---

## 4. Complete SFX Synthesis Specification

### 4.1 Locomotive Whistles & Departure Chimes (`playWhistle(locoClass)`)

Each of the 4 eras has a distinct timbral signature in [`AudioEngine.ts`](file:///home/antigravity/rail-empire/src/audio/AudioEngine.ts#L821-L1000):

| Era (`LocoClass`) | Region | Synthesis Recipe | Frequencies / Pitch Envelope | Duration |
| :--- | :--- | :--- | :--- | :---: |
| **`steam`** | Oakridge Valley | 3-chime steam chord (`triangle` root mix `0.5`, `sine` 3rd mix `0.36`, `sine` 5th mix `0.28`) through `lowpass` (`1350 → 2200 → 1100 Hz`, `Q = 1.1`) + breathy `pinkNoiseBuffer` bandpass hiss (`1450 Hz`, `Q = 1.6`, peak `0.09`). | `D4` (`293.66`), `F#4` (`369.99`), `A4` (`440.0`) Hz; steam-pressure scoop `×0.965 → ×1.0` in `75 ms`, droop `×0.985` on release. | `0.50 s` |
| **`diesel`** | Redrock Canyon | Deep freight Nathan-inspired 3-osc `sawtooth` horn (`0.42 / 0.30 / 0.30` mix) through resonant `lowpass` (`680 Hz`, `Q = 1.8`). | `D#3` (`155.56`), `F#3` (`185.0`), `B3` (`246.94`) Hz; slight air-pressure attack `×0.992 → ×1.0` over `40 ms`. | `0.54 s` |
| **`electric`** | Alpine Express | Crisp 2-note high-speed rail departure chime staggered by `100 ms`; each note layers a `sine` fundamental (peak `0.20`, `0.36 s`) with a `triangle` octave overtone (`2.0×`, peak `0.055`, `0.14 s`). | `F#5` (`739.99 Hz`) → `C#6` (`1108.73 Hz`). | `0.46 s` total |
| **`maglev`** | Neo-Tokyo Megacity | Electromagnetic Doppler hum (`sine` carrier + `triangle` sub-octave, peak `0.19`) + air-cushion `pinkNoiseBuffer` bandpass sweep (`260 → 2200 → 480 Hz`, `Q = 2.0`, peak `0.24`). | Carrier: `196 → 587.33 → 293.66 Hz`; Sub: `98 → 293.66 → 146.83 Hz` (apex at `0.20 s`). | `0.52 s` |

### 4.2 Pentatonic Coin Chimes (`playCoin(combo = 0)`)

Uses the 9-step **D major pentatonic** table (`COIN_SCALE_HZ`):

```text
Index:  0       1       2       3       4       5        6        7        8
Note:   D5      E5      F#5     A5      B5      D6       E6       F#6      A6
Hz:     587.33  659.25  739.99  880.00  987.77  1174.66  1318.51  1479.98  1760.00
```

- **Cooldown:** `55 ms` strict anti-clip throttle.
- **Primary Bell:** `sine` at `COIN_SCALE_HZ[clamp(floor(combo), 0, 8)]`, linear attack `6 ms` to `0.22`, exponential decay to `0.24 s`.
- **Metallic Shimmer:** `triangle` at `freq × 2.004`, linear attack `4 ms` to `0.075`, rapid decay to `0.095 s` so cascades stay airy.
- **Combo Sparkle Fifth:** When `combo >= 2` (and voice headroom allows), adds a delayed `sine` fifth (`min(freq × 1.498, 2637 Hz)`) at `+48 ms`, peak `0.09`, decaying to `0.21 s`.
- **Game Integration:** [`GameEngine`](file:///home/antigravity/rail-empire/src/game/GameEngine.ts#L394-L399) advances `coinCombo` (`1..8`, reset after `0.65 s` idle) in `VfxPool.onCoinArrive`.

### 4.3 Upgrade Click + Pitch Ramp (`playUpgrade(level = 1)`)

- **Pitch Staircase:** `semitoneOffset = clamp(level % 16, 0, 15)` → `pitchMult = 2^(semitoneOffset / 24)` (half-semitone rise, wrapping gracefully every 16 levels to prevent piercing highs).
- **Layer 1 — Wooden/Brass Transient:** `whiteNoiseBuffer` → `bandpass` at `2100 × (0.95 + 0.03 × semitoneOffset)` Hz (`Q = 2.6`), peak `0.24`, `24 ms` decay.
- **Layer 2 — Hollow Wood-Block Pop:** `triangle` sweeping `260 → 520 Hz` (× `pitchMult`) over `55 ms`, peak `0.26`, `95 ms` decay.
- **Layer 3 — Brass Confirmation Ping:** `sine` at `+32 ms` sweeping `587.33 → 880.0 Hz` (× `pitchMult`) over `108 ms`, peak `0.14`, `190 ms` decay.

### 4.4 Boost Tap Turbo Whoosh (`playBoostTap()`)

- **Double Rail Clack ("ka-clack"):** Two `whiteNoiseBuffer` bandpass bursts (`Q = 2.8`) via `playClackBurst`:
  - `1280 Hz` at `t + 0 ms`, gain `0.18`, duration `20 ms`.
  - `2050 Hz` at `t + 26 ms`, gain `0.13`, duration `18 ms`.
- **Pressurized Turbo Whoosh:** `pinkNoiseBuffer` → `bandpass` (`Q = 1.5`) sweeping `340 → 2600 Hz` (`160 ms`) → `900 Hz` (`240 ms`), peak `0.32`.
- **Kinetic Zip:** `triangle` sweeping `155 → 510 Hz` over `130 ms`, peak `0.16`, `160 ms` decay.

### 4.5 Celebratory Fanfare (`playFanfare()`)

Triggered on region unlocks, IPO prestige, contract claims, daily rewards, and overdrive activation.

- **Ascending D-Major Arpeggio:** `D5 (587.33) → F#5 (739.99) → A5 (880.0) → D6 (1174.66)` spaced `75 ms` apart (`duration = 0.34 s`, final note `0.68 s`).
  - Each note pairs a `triangle` brass oscillator (through `lowpass` `2400 → 1400 Hz`, peak `0.18` / final `0.24`) with a `sine` `2×` bell overtone (peak `0.06` / final `0.09`).
- **Warm Base Pad:** `D4 (293.66 Hz) + A4 (440.0 Hz)` `sine` voices entering at `+220 ms`, peak `0.11`, sustaining down to `0.85 s`.

### 4.6 Event Alerts — Surge / Golden Express / Market Dip (`playEventAlert(positive)`)

- **Positive (`true` — Cargo Surge, Golden Express, 2× Boost):** Bright double station bell `A5 (880.0 Hz) → D6 (1174.66 Hz)` spaced `105 ms`, each with `sine` fundamental (peak `0.20`, `0.38 s`) + `triangle` `2.002×` overtone (peak `0.055`, `0.16 s`).
- **Negative (`false` — Market Dip `-35% Cost`):** Subtle muted brass descending minor third `F4 (349.23 Hz) → D4 (293.66 Hz)` spaced `145 ms`, `triangle` through `lowpass` at `640 Hz` (peak `0.14`, `0.28 s`).

### 4.7 Rhythmic Chug / Rail-Clack Ambience (`playChugTick(intensity = 0.5)`)

- **Cooldown:** `120 ms` (in `GameEngine`, each train's `chugTimer` ticks every `0.36 s` at `intensity = 0.35`, throttled globally so 100+ trains stay subtle).
- **Alternating Accent:** Toggles `chugPhase ^= 1` (`accent = 1.0` on down-beat, `0.68` on off-beat).
- **Filtered Steam Puff:** `pinkNoiseBuffer` → `bandpass` (`440 Hz` accented / `620 Hz` off-beat, `Q = 1.1`), gain `0.055 × clamp(intensity, 0.1, 1.0) × accent`, `58 ms` decay.
- **Accented Tie Click:** When `accent > 0.8` and `activeVoices < MAX_ACTIVE_VOICES - 4` (`< 16`), fires a crisp `whiteNoiseBuffer` clack at `1550 Hz` (gain `0.028 × clamped`, duration `14 ms`).

---

## 5. Adaptive D-Major Marimba / Acoustic Pulse

Independently toggleable via `setSettings(sfxEnabled, musicEnabled)` (defaults: `sfxEnabled = true`, `musicEnabled = false`).

### 5.1 Lookahead Scheduler Architecture

| Constant | Value | Role |
| :--- | :---: | :--- |
| `MUSIC_BPM` | `104` | Cozy, upbeat railway pulse |
| `EIGHTH_SEC` | `60 / 104 / 2 ≈ 0.2885 s` | Eighth-note step grid (32 steps = 4 bars × 8) |
| `SCHEDULER_INTERVAL_MS` | `120 ms` | JS `setInterval` wake cadence |
| `SCHEDULER_LOOKAHEAD_SEC` | `0.25 s` | Web Audio hardware-clock scheduling horizon ahead of `ctx.currentTime` |
| Stall Recovery | `nextNoteTime < currentTime - 0.1` | Resets `nextNoteTime = ctx.currentTime + 0.04` after tab freezes/throttling |

### 5.2 4-Bar Chord Progression (`MUSIC_BARS`)

Progression: **`Dmaj7 → Bm7 → Gmaj7 → A6`**

| Bar | Chord | Upright Bass (`eighth 0` / `eighth 4`) | Marimba 8th-Note Arpeggio (Hz) |
| :---: | :---: | :--- | :--- |
| 0 | **Dmaj7** | `D3` (`146.83`) / `A3` (`220.0`) | `293.66, 369.99, 440.0, 554.37, 440.0, 369.99, 587.33, 440.0` |
| 1 | **Bm7** | `B2` (`123.47`) / `F#3` (`185.0`) | `246.94, 293.66, 369.99, 440.0, 369.99, 293.66, 493.88, 369.99` |
| 2 | **Gmaj7** | `G2` (`98.0`) / `D3` (`146.83`) | `196.0, 293.66, 369.99, 493.88, 369.99, 293.66, 440.0, 369.99` |
| 3 | **A6** | `A2` (`110.0`) / `E3` (`164.81`) | `220.0, 329.63, 369.99, 440.0, 329.63, 369.99, 554.37, 440.0` |

### 5.3 Instrument Voices & Adaptive Energy Layers

Driven by `setMusicEnergy(0..1)` — [`GameEngine`](file:///home/antigravity/rail-empire/src/game/GameEngine.ts#L1784-L1786) supplies **`0.45`** idle baseline, **`0.8`** during an active event, and **`1.0`** during Overdrive:

- **Acoustic Upright Bass (`playBassPluck`):** Always on `eighth === 0` and `4`. `triangle` through `lowpass` sweeping `420 → 160 Hz` (`0.42 s`), peak `0.24`, decay `0.48 s`.
- **Rosewood Marimba (`playMarimbaNote`):** `sine` fundamental (peak `0.16` even / `0.10` odd, `0.32 s`) + `sine` `4×` mallet bar knock (peak `velocity × 0.22`, `42 ms`).
  - `energy <= 0.35`: quarter-note feel (`eighths 0, 2, 4, 6`).
  - `energy > 0.35`: adds syncopated pickup (`eighth 3`).
  - `energy > 0.65`: full bustling eighth-note shimmer (`eighths 5, 7`).
- **Feather-Light Rail Brush:** When `energy > 0.25`, plays `pinkNoiseBuffer` through `highpass` at `3400 Hz` on `eighths 2, 6` (gain `0.032 × (0.6 + 0.4 × energy)`, `55 ms` decay).

---

## 6. Mobile iOS WKWebView Unlock & Background Lifecycle

### First-Gesture Unlock (`unlock()`)

Safe and idempotent to call on every `pointerdown`, `touchstart`, or `click` (wired in both `GameUI` and `GameEngine`):

1. Early-exits if `disposed`.
2. Resolves `window.AudioContext ?? window.webkitAudioContext` and lazily runs `initGraph()`.
3. Calls `ctx.resume().catch(() => {})` whenever `ctx.state === 'suspended'`.
4. Plays the precomputed 1-sample `silentUnlockBuffer` **once** directly into `ctx.destination` to satisfy iOS Safari / WKWebView hardware mute-gate unlocking.
5. Marks `unlocked = true` and starts the music scheduler immediately if `musicEnabled && !pageHidden`.

### Background Auto-Pause (`visibilitychange`)

- **On `document.hidden === true`:** Stops `musicTimer` via `stopMusicLoop()` and exponentially ramps `masterGain` to `0.0001` (`setTargetAtTime`, `τ = 30 ms`) so audio never lingers over phone calls, notifications, or app switches.
- **On `document.hidden === false`:** Ramps `masterGain` back to `MASTER_LEVEL` (`0.9`, `τ = 40 ms`), calls `ctx.resume()` if `unlocked && ctx.state === 'suspended'`, and restarts the adaptive music loop if `musicEnabled && unlocked`.
- **Teardown (`dispose()`):** Sets `disposed = true`, clears `musicTimer`, removes the `visibilitychange` listener, closes the `AudioContext`, and clears all node/buffer references.

---

## 7. Safe Mobile Haptics Wrapper & Fallback Table

Implemented in [`src/audio/Haptics.ts`](file:///home/antigravity/rail-empire/src/audio/Haptics.ts) with zero npm imports — reads `globalThis.Capacitor` safely at runtime and declares `plugins: { Haptics: {} }` in [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts#L31).

### Native Detection Guard (`getNativeHapticsPlugin`)

Native Capacitor Haptics is invoked **only** when all three checks pass:
1. `globalThis.Capacitor?.Plugins?.Haptics` exists.
2. If `isNativePlatform` is defined, it returns `true`.
3. If `isPluginAvailable` is defined, `isPluginAvailable('Haptics')` returns `true`.

If a native call throws synchronously or returns a rejected `Promise`, `dispatch()` gracefully falls through to `navigator.vibrate(VIBRATE_PATTERNS[style])` (wrapped in `try/catch` for pre-gesture or unsupported browsers).

### Pattern, Cooldown & Fallback Matrix

| `HapticStyle` | Method | Cooldown | Capacitor Native Call | `navigator.vibrate` Fallback | Primary Game Triggers |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`light`** | `haptics.light()` | `28 ms` | `impact({ style: 'LIGHT' })` | `10 ms` | Tap boosts, track/factory upgrades, UI tab & button taps |
| **`medium`** | `haptics.medium()` | `45 ms` | `impact({ style: 'MEDIUM' })` | `20 ms` | Train whistles, buying new trains/slots |
| **`heavy`** | `haptics.heavy()` | `80 ms` | `impact({ style: 'HEAVY' })` | `36 ms` | Overdrive activation, IPO prestige reset |
| **`success`** | `haptics.success()` | `120 ms` | `notification({ type: 'SUCCESS' })` | `[14, 42, 24] ms` | Region unlocks, contracts, daily rewards, boosts, shop claims |
| **`coin`** | `haptics.coin()` | `70 ms` | `impact({ style: 'LIGHT' })` | `8 ms` | Throttled coin pulse hook (100 simultaneous calls → 1 buzz) |

Settings sync immediately via `haptics.setEnabled(state.settings.hapticsEnabled)` (default `true`, persisted in `SaveStore`).

---

## 8. Integration Map & Verification

### Call Sites

- **Engine (`src/game/GameEngine.ts`):** Syncs `sfxEnabled`, `musicEnabled`, and `hapticsEnabled` on load and setting updates; drives `unlock()`, `playCoin(coinCombo)`, `playWhistle(def.locoClass)`, `playUpgrade()`, `playBoostTap()`, `playFanfare()`, `playEventAlert(positive)`, `playChugTick(0.35)`, and `setMusicEnergy()`.
- **UI (`src/ui/GameUI.ts`):** Calls `audioEngine.unlock()` on user gestures, triggers `haptics.light()` / `haptics.success()` on navigation and purchase feedback, and `playFanfare()` on shop/claim confirmations.

### Automated Verification (`tests/audio.test.ts`)

Run via `npm test` (Vitest):
- `HapticsController`: verifies `navigator.vibrate` fallback patterns (including `[14, 42, 24]`), `setEnabled(false)` silencing, native Capacitor plugin routing (`impact` / `notification`), and 100× rapid `coin()` throttling to 1 call.
- `AudioEngine`: verifies safe no-op when `AudioContext` is missing/locked, single 1-sample iOS unlock buffer, 100× simultaneous `playCoin()` throttling to 1 burst (2 oscillators), full SFX suite synthesis (`steam`, `diesel`, `electric`, `maglev`, `upgrade`, `boostTap`, `fanfare`, `eventAlert`, `chugTick` throttling), and independent music scheduler start/stop with SFX muted.
