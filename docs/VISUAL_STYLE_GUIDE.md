# Ironline Tycoon: Rail Empire — Shared Visual Style Guide

> **Parallel Design Trio Anchor:** `@ui-ux-designer` • `@environment-train-artist` • `@motion-vfx-designer`  
> **Style Direction:** Warm Sunlit Diorama meets Tactile Brass Railway Dashboard (inspired by *Mini Metro* clarity + *Train Station 2* charm + *Idle Miner Tycoon* juicy pops)

## 1. Core Brand Palette
- **Primary Canvas Dark Navy (Shell / Backdrop):** `#0b1826`
- **Panel Slate (Elevated Cards):** `#13263a` (border `#23415f`)
- **Warm Brass / Amber Gold (Primary CTA & Cash):** `#f5b83d` → `#e08a1e` (highlight `#ffe08a`)
- **Emerald Profit (Affordable / Positive Surge):** `#22c55e` (glow `rgba(34, 197, 94, 0.35)`)
- **Crimson Alert (Market Dip / Brake):** `#ef4444`
- **Electric Cyan (Gems / Maglev / Overdrive):** `#38bdf8`
- **Off-White Ink:** `#f8fafc` | **Muted Label Ink:** `#94a3b8`

## 2. Region Atmosphere Identities
1. **Oakridge Valley (Steam):** Crisp morning meadow sky `#7bc6f0 → #dff4ff`, pine ridges `#2b5e42`, warm timber depot, brass-and-crimson steam locomotives, puffy white steam clouds.
2. **Redrock Canyon (Diesel):** Golden-hour canyon sky `#f59e62 → #fde68a`, terracotta mesas `#b4532a`, steel trestle bridge, teal/yellow diesel freighters, dusty heat plumes.
3. **Alpine Express (Electric):** Glacial crisp sky `#60a5fa → #e0f2fe`, snow-capped peaks `#e2e8f0`, chalet station, white/cobalt bullet trains, cyan overhead spark arcs.
4. **Neo-Tokyo Megacity (Maglev):** Twilight cyberpunk sky `#1e1b4b → #4c1d95`, neon skyline silhouettes, elevated glass viaduct, pearlescent/magenta maglev pods, cyan plasma trails.

## 3. Typography & Hierarchy
- Display / Numbers: System rounded bold stack (`tabular-nums` MANDATORY on all cash, cash/sec, level, and countdown counters so digits never jitter!).
- Minimum tap target: `44px × 44px` everywhere in thumb zone.
- Contrast ratio: `>= 4.5:1` for primary labels and prices.

## 4. Layout Proportions (9:16 Portrait One-Handed)
- **Top HUD (~9%):** Cash balance (hero pill), Cash/sec, Gems, Sound/FPS mini controls.
- **Event / Streak Ribbon (~5%):** Viral Cargo Surge / Market Dip ticker + active 2x Boost & Overdrive status.
- **Interactive Railway Diorama (~44–48%):** Live Canvas filling full width with tap-to-boost anywhere on the rails, flying coins arching straight into the Top HUD Cash pill.
- **Bottom Thumb-Zone Deck (~38–42%):** Bulk toggle (`x1 | x10 | x100 | MAX`), scrollable compact upgrade cards, pinned 6-icon tab bar (`Tracks | Factory | Crew | Goals | IPO | Shop`).

## 5. Juice & Tactile Timing Standards
- Tap response: `< 16ms` visual squash + wheel sparks + haptic micro-pulse.
- Coin flight: Bezier arc `0.55–0.80s` with ease-in acceleration to Cash pill; Cash pill bounces `1.0 → 1.14 → 1.0`.
- Upgrade button: spring press `scale(0.96)`, bright flash ring on purchase.
- Frame budget: ZERO runtime allocations in `tick()`/`render()`. Graceful degradation under `lowPowerMode` or `< 45 FPS`.
