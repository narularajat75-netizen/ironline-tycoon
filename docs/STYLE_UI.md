# Ironline Tycoon: Rail Empire — UI/UX Architecture & Style Specification

> **Owner:** `@ui-ux-designer` (Parallel Design Trio #1)  
> **Anchor:** [VISUAL_STYLE_GUIDE.md](file:///home/antigravity/rail-empire/docs/VISUAL_STYLE_GUIDE.md)  
> **Stylesheet:** [styles.css](file:///home/antigravity/rail-empire/src/ui/styles.css)  
> **Target:** Portrait 9:16 One-Handed Mobile Tycoon (iOS App Store & Google Play via Capacitor)

---

## 1. Ergonomic Thumb-Zone Map (9:16 Portrait)

Designed for effortless **single-hand thumb operation** on 6.1"–6.9" phones (390×844pt to 430×932pt baseline) while keeping the live sunlit railway diorama prominent and tappable.

```text
+------------------------------------------+  0%   env(safe-area-inset-top)
| [CASH HERO]  [+$X/s]  [GEMS]  [♪][♫][⚡] |  ~7.5%  .top-hud (glance-only + mini toggles)
+------------------------------------------+
| [⚡ SURGE x2.0  0:24]  [OVERDRIVE ====]  |  ~4.5%  .event-ribbon (ambient telemetry)
+------------------------------------------+
| [Oakridge] [🔒Redrock] [🔒Alpine] [🔒Neo]|  ~4.5%  .region-strip (compact pills)
+------------------------------------------+
|   [Daily Gift]              [2x Boost]   |
|                                          |
|      LIVE INTERACTIVE RAILWAY            |  ~44–48% .viewport-wrap (Canvas2D/WebGL)
|      DIORAMA (Tap Anywhere to Boost)     |          + floating coin arcs → Cash pill
|                                          |          + .tap-boost-hint & .offline-banner
|                         [OVERDRIVE 82%]  |
+------------------------------------------+  ~62%  <--- Natural Thumb Ceiling --->
| [Buy:]   [ x1 | x10 | x100 | MAX ]       |  ~5%    .bulk-bar
+------------------------------------------+
| [Track Card 1          | BUY +1  $120 ]  |
| [Track Card 2          | BUY +1  $850 ]  |  ~24–27% .cards-scroll (HIGH-COMFORT ZONE)
| [Track Card 3          | LOCKED  $5K  ]  |
+------------------------------------------+
| [Trk][Fac][Crew][Goal][IPO][Shop]        |  ~7.5%  .tab-bar (PRIME THUMB ANCHOR)
+------------------------------------------+  100%  env(safe-area-inset-bottom)
```

### Reachability Rules
| Zone | Height Share | Interaction Pattern | Min Hit Target |
|---|---|---|---|
| **Top HUD** (`.top-hud`) | ~7–8% (52–58px + safe-area) | Passive KPI glance + occasional utility toggles (SFX, Music, Low-Power/FPS) | `36–40px` visual pill with `44px` hit box (pseudo-expanded) |
| **Event Ribbon** (`.event-ribbon`) | ~4–5% (30–36px) | Glance-only live Surge/Dip/Express status + Overdrive bar | Non-blocking (`pointer-events: none` except actionable claim) |
| **Region Strip** (`.region-strip`) | ~4.5% (34–38px) | Horizontal swipe-free 4-pill switcher | `min-height: 36px`, generous horizontal padding |
| **Live Diorama** (`.viewport-wrap`) | ~44–48% (`flex: 1 1 44%`) | Large forgiving tap-to-boost surface + edge-pinned floating pills (`.daily-badge-btn`, `.overdrive-pill`) | Floating pills `>= 44px × 44px` |
| **Deck Controls** (`.bulk-bar` + `.cards-scroll`) | ~28–32% (`flex: 0 0 38–42%` total `.deck`) | Primary loop: bulk toggle, rapid upgrade taps, manager hires, claims | `.buy-btn >= 44px` height, `min-width: 96px` |
| **Tab Bar** (`.tab-bar`) | ~7–8% (58px + safe-area) | 6 equal-width primary navigation destinations | Full column width (~65px on 390px) × `56px` |

---

## 2. Typography Scale & Numeric Discipline

- **Primary Font Stack:** Rounded system UI sans (`ui-rounded, 'SF Pro Rounded', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`) for zero network cold-start latency (`< 1.5s` budget) and native platform crispness.
- **Mandatory `tabular-nums`:** Applied via `.num`, `.cash-value`, `.cps-value`, `.gem-value`, `.price-value`, `.event-timer`, `.card-level`, `.progress-label`, `.streak-day`, `.stat-value` so rapidly ticking cash balances and countdowns **never jitter horizontally**.

| Role | Size | Weight | Line Height | Tracking | Example |
|---|---|---|---|---|---|
| Modal Hero KPI | `28px` | `800` | `1.1` | `-0.02em` | `$4.82M` (Offline Earnings) |
| Top Cash Hero | `17px` | `800` | `1.1` | `-0.015em` | `$1.24M` |
| Modal Title | `18px` | `800` | `1.2` | `-0.01em` | `Welcome Back, Conductor!` |
| Card Title | `13.5px` | `750` | `1.2` | `-0.005em` | `Oakridge Steam Express` |
| Primary CTA Price | `13px` | `800` | `1.05` | `0.01em` | `$42.5K` |
| Income / Gem / Timer | `11.5px` | `700` | `1.15` | `0.01em` | `+$3.4K/s` |
| Section / Badge / Ribbon | `10.5px` | `800` | `1.1` | `0.04em` (uppercase) | `CARGO SURGE ×2` |
| Micro Meta / Tab Label | `10px` | `700` | `1.1` | `0.02em` | `Tracks`, `Lv. 24` |

Minimum legible text size is `10px` uppercase bold for high-contrast tags/tab labels; all descriptive copy is `11.5px–13.5px`.

---

## 3. Accessibility & WCAG Contrast Matrix (`>= 4.5:1`)

All foreground/background pairs were verified mathematically for luminance contrast. Crucial design rule: **warm brass, emerald, and cyan fills ALWAYS use deep dark slate/pine/navy ink** instead of white text, delivering AAA-tier readability.

| Element / Context | Foreground | Background | Ratio | Grade |
|---|---|---|---|---|
| Primary text on App Shell | `#f8fafc` | `#0b1826` | **17.11:1** | AAA |
| Primary text on Elevated Card | `#f8fafc` | `#13263a` | **14.69:1** | AAA |
| Secondary label on Card | `#cbd5e1` | `#13263a` | **10.35:1** | AAA |
| Muted label on Card | `#94a3b8` | `#13263a` | **6.00:1** | AA+ |
| Muted label on Elevated Hover/Alt | `#94a3b8` | `#19314a` | **5.19:1** | AA |
| Muted label on Shell | `#94a3b8` | `#0b1826` | **6.98:1** | AA+ |
| Brass CTA text (mid/top/bottom) | `#0b1826` | `#f5b83d` / `#ffe08a` / `#d97706` | **10.07 / 13.88 / 5.62:1** | AA+–AAA |
| Emerald Affordable CTA text | `#052e16` | `#22c55e` / `#4ade80` | **6.54 / 8.55:1** | AA+–AAA |
| Unaffordable CTA text | `#cbd5e1` | `#1e3347` | **8.73:1** | AAA |
| Unaffordable sub-label | `#94a3b8` | `#1e3347` | **5.06:1** | AA |
| Cyan Gem / Overdrive button ink | `#082f49` | `#38bdf8` | **6.48:1** | AA+ |
| Surge Ribbon text | `#ffe08a` | `#3b2506` | **11.20:1** | AAA |
| Dip Ribbon text | `#fecaca` | `#3f1116` | **11.14:1** | AAA |
| Emerald Status Badge text | `#bbf7d0` | `#0b2e1c` | **12.19:1** | AAA |
| VIP Badge / Highlight text | `#ddd6fe` | `#221545` | **11.99:1** | AAA |
| Red Badge Dot / Alert CTA | `#ffffff` | `#dc2626` | **4.83:1** | AA |
| Focus Ring | `#ffe08a` (2px solid + 2px offset) | Any dark surface | **>= 11:1** | AAA |

### Additional Accessibility Safeguards
- **Color + Shape/Icon Redundancy:** Affordable cards show emerald border glow **plus** an upward arrow/price highlight and raised 3D button lip. Market Dip uses crimson banner **plus** a downward warning icon `▼`. Locked items show desaturated slate **plus** a padlock icon.
- **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):** Disables bounce/pulse/shimmer/glow animations and transitions instantly while preserving clear active/affordable border and contrast states.
- **Touch Action & Selection:** `touch-action: manipulation` prevents 300ms double-tap zoom delay; `user-select: none` protects rapid rail tapping.
- **Keyboard & Screen Reader Ready:** `:focus-visible` brass ring on all buttons/tabs; badges/icons pair cleanly with `aria-label` in DOM builders.

---

## 4. Responsive 9:16 Portrait & Desktop Preview Frame

| Breakpoint | Mode | Geometry |
|---|---|---|
| `< 520px` width (phones) | Full-viewport native mobile | `width: 100vw; height: 100vh; height: 100dvh;` with `env(safe-area-inset-top/right/bottom/left)` applied to `.top-hud`, `.tab-bar`, and side gutters. Zero border radius, zero bezel. |
| `>= 520px` width & `>= 640px` height (desktop / tablet) | Centered sleek phone preview frame | `width: min(calc(100vw - 32px), 424px); height: min(94dvh, 880px); aspect-ratio: 9 / 16;` rounded `34px` bezel, subtle machined titanium/brass rim, ambient railway-navy backdrop radial glow, layered elevation shadow. |
| `max-height: 680px` (compact phones / split view) | Tight vertical density | Reduces `.top-hud` to `46px`, `.region-strip` to `30px`, `.card` padding to `8px 10px`, `.tab-bar` to `50px` so at least 2.5 cards remain visible beneath the diorama. |

**Canvas Layout Containment:** `.app-shell` uses `display: flex; flex-direction: column; overflow: hidden;` with `contain: layout style;` on `.top-hud`, `.deck`, and `.cards-scroll`. DOM KPI updates only mutate text nodes and CSS `transform` classes (e.g. `.cash-bounce`), preventing layout thrash inside the `requestAnimationFrame` Canvas loop.

---

## 5. Shop Conversion Card Design

Designed following top-grossing hybrid-casual tycoon merchandising principles while remaining clean, honest, and uncluttered:

1. **Hero VIP Card (`.vip-card`):**
   - Deep royal-navy → twilight-violet diagonal gradient with warm gold border trim and animated subtle specular sheen.
   - Crisp `BEST VALUE` / `VIP PASS` ribbon chip pinned top-right (non-overlapping with title).
   - 2×2 scannable perk pills: `24h Offline Cap`, `2× Income Forever`, `No Forced Ads`, `Daily Gems`.
   - High-contrast brass-gold monthly/trial CTA button anchored bottom/right with clear price.
2. **Starter Pack / Limited Bundle (`.shop-card.featured`):**
   - Subtle amber top accent border + `STARTER PACK · -70%` badge.
   - Optional strikethrough anchor price (`.price-anchor`) beside the actual chunky emerald/brass purchase button.
   - Horizontal reward icon row (no paragraphs of copy).
3. **Gem Packs Grid (`.shop-grid`):**
   - Clean 2-column compact cards for quick thumb comparison (`Handful`, `Vault`, `Freight`, `Tycoon`).
   - `MOST POPULAR` cyan/brass micro-badge on the middle anchor tier.
4. **Rewarded Video Ad Card (`.shop-card.ad-card`):**
   - Electric-cyan accented card (`WATCH AD · FREE`) clearly separated from real-money IAP so players never confuse ad vs paid CTAs.

---

## 6. Empty, Locked, Maxed, Error & Loading States

- **Locked Track / Region (`.upgrade-card.locked`, `.region-pill.locked`):** Reduced surface brightness (`opacity: 0.78`), muted dashed/slate border, crisp padlock badge, explicit unlock cost button so the next aspirational goal is always readable without clutter.
- **Maxed Out (`.upgrade-card.maxed`, `.buy-btn.maxed`):** Gold-tinted subtle border, `MAX` check pill (`#fde68a`), flat non-pressable button state (`cursor: default`).
- **Empty State (`.empty-state`):** Centered minimalist track icon + 1-line title + 1-line action hint inside `.cards-scroll` (e.g., all contracts completed → countdown to refresh).
- **Loading / Skeleton State (`.skeleton`, `.skeleton-card`):** Dark slate pulsing shimmer bars using GPU-composited `transform: translateX()` pseudo-element sweep (never animating `background-position` when avoidable).
- **Offline / Subtle Status Banner (`.offline-banner`):** Compact frosted dark pill floating at the bottom edge of `.viewport-wrap` — informs without blocking the railway diorama.
- **Toast Feedback (`.toast`, `.toast-stack`):** Positioned cleanly above `.tab-bar` (`bottom: calc(var(--tab-h) + var(--safe-bottom) + 10px)`), auto-slides up and fades out using `transform` + `opacity` only. Semantic variants: `.toast-success`, `.toast-warning`, `.toast-error`, `.toast-info`.

---

## 7. Class Contract Reference (`src/ui/styles.css`)

| Component | Primary Classes | State / Variant Modifiers |
|---|---|---|
| Shell | `.app-shell` | Automatic responsive 9:16 phone bezel on desktop |
| Top KPI Bar | `.top-hud`, `.hud-cash-pill`, `.hud-cps`, `.hud-gem-pill`, `.hud-actions`, `.hud-icon-btn` | `.cash-bounce`, `.is-active`, `.is-muted`, `.fps-badge` |
| Event Ticker | `.event-ribbon`, `.event-banner`, `.event-timer`, `.overdrive-meter`, `.overdrive-fill` | `.event-surge`, `.event-dip`, `.event-express`, `.event-idle`, `.is-ready` |
| Region Switcher | `.region-strip`, `.region-pill` | `.active`, `.locked`, `[data-region="oakridge\|redrock\|alpine\|neotokyo"]` |
| Railway Diorama | `.viewport-wrap`, `.game-canvas`, `.tap-boost-hint`, `.overdrive-pill`, `.daily-badge-btn`, `.offline-banner` | `.is-ready`, `.is-active`, `.has-dot`, `.hidden` |
| Bottom Deck | `.deck`, `.bulk-bar`, `.bulk-btn`, `.cards-scroll` | `.active`, `.bulk-label` |
| Upgrade Cards | `.upgrade-card`, `.card-icon`, `.card-body`, `.card-header`, `.card-title`, `.card-level`, `.card-stats`, `.progress-bar`, `.progress-fill`, `.buy-btn` | `.affordable`, `.locked`, `.maxed`, `.purchase-flash`, `.buy-emerald`, `.buy-brass`, `.buy-cyan`, `.buy-disabled` |
| Managers | `.manager-card`, `.manager-avatar`, `.manager-role-chip` | `.hired`, `.affordable`, `.locked`, `.maxed` |
| Contracts | `.contract-card`, `.contract-rewards`, `.reward-chip` | `.claimable`, `.claimed` |
| Prestige / IPO | `.prestige-panel`, `.prestige-hero`, `.prestige-stats`, `.prestige-stat`, `.prestige-cta` | `.ready` |
| Shop & VIP | `.shop-grid`, `.shop-card`, `.vip-card`, `.shop-badge`, `.vip-perks`, `.price-anchor` | `.featured`, `.popular`, `.ad-card`, `.owned` |
| Navigation Tabs | `.tab-bar`, `.tab-btn`, `.tab-icon`, `.tab-label`, `.tab-dot` | `.active` |
| Modals & Toasts | `.modal-backdrop`, `.modal-card`, `.modal-header`, `.modal-body`, `.modal-actions`, `.streak-grid`, `.streak-cell`, `.offline-compare`, `.settings-list`, `.toast-stack`, `.toast` | `.open`, `.is-today`, `.is-claimed`, `.is-vip`, `.toast-success/.warning/.error/.info` |
| States | `.empty-state`, `.skeleton`, `.skeleton-card`, `.hidden`, `.sr-only` | — |
