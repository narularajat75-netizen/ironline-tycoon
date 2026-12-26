/**
 * Ironline Tycoon: Rail Empire — Ethical Rewarded Ad Revenue & ILRD Telemetry Manager
 *
 * Player-Love-First Guarantee:
 * - ZERO forced interstitial, pop-up, app-open, or banner ads.
 * - 100% opt-in Rewarded Video placements with transparent caps, cooldowns, and rewards.
 * - Pure strict TypeScript with zero external runtime dependencies.
 *
 * Capabilities:
 * - Tracks live catalog placements (`boost_2x_4h`, `double_offline`, `instant_surge`, `free_gems_ad`)
 *   plus exports optional post-launch A/B test placement metadata (`mystery_cargo_crate`,
 *   `manager_express_rush`) without modifying `catalog.ts`.
 * - Normalizes Impression-Level Revenue Data (ILRD) from Google AdMob (`onPaidEvent`),
 *   AppLovin MAX (`onAdRevenuePaid`), and Unity LevelPlay (`onImpressionSuccess`), plus a
 *   clearly labeled browser sandbox simulator (default Tier-1 blended eCPM: $18.00 USD).
 * - Tracks session & lifetime impressions, completed vs canceled views, eCPM-weighted revenue,
 *   ARPDAU estimator, placement conversion funnel (offered -> tapped -> completed),
 *   fatigue/cooldown guards, UTC daily cap rollover, and safe localStorage persistence.
 */

import {
  REWARDED_AD_MAP,
  type RewardedAdPlacementId,
  type RewardedAdReward,
} from './catalog.ts';

// ---------------------------------------------------------------------------
// Public Constants & Types
// ---------------------------------------------------------------------------

export const AD_REVENUE_STORAGE_KEY = 'ironline_ad_rev_v1' as const;

export type GeoTier = 'T1' | 'T2' | 'T3';

export type AdNetworkSource =
  | 'admob'
  | 'applovin_max'
  | 'unity_levelplay'
  | 'crazygames'
  | 'gamedistribution'
  | 'sandbox_simulated';

export type AdRevenuePrecision =
  | 'exact'
  | 'estimated'
  | 'publisher_provided'
  | 'unknown';

export type AdFormatStrict = 'rewarded';

export type OptionalAbPlacementId = 'mystery_cargo_crate' | 'manager_express_rush';

export interface OptionalAbPlacementDef {
  id: OptionalAbPlacementId;
  adUnitIds: {
    ios: string;
    android: string;
  };
  title: string;
  ctaLabel: string;
  description: string;
  cooldownSec: number;
  dailyCap: number;
  instantWithNoAds: boolean;
  /** Strictly opt-in rewarded format — never interstitial/banner. */
  format: AdFormatStrict;
  abTestHypothesis: string;
  suggestedTrigger: string;
  reward: RewardedAdReward & {
    crateTier?: 'bronze' | 'silver' | 'gold';
    managerCooldownReduceSec?: number;
  };
}

/**
 * Suggested optional opt-in Rewarded Video placements for post-launch A/B testing.
 * Kept separate from `catalog.ts` so v1.0 launch contracts stay frozen and stable.
 */
export const OPTIONAL_AB_PLACEMENTS: readonly OptionalAbPlacementDef[] = [
  {
    id: 'mystery_cargo_crate',
    adUnitIds: {
      ios: 'ca-app-pub-REPLACE_ME/ios-mystery-cargo-crate',
      android: 'ca-app-pub-REPLACE_ME/android-mystery-cargo-crate',
    },
    title: 'Mystery Cargo Crate',
    ctaLabel: 'Open Bonus Crate',
    description:
      'Optional golden whistle crate appearing periodically on the depot platform: guaranteed cash bundle (15m–45m income) or 10–25 Gems with published odds.',
    cooldownSec: 600, // 10 minutes between optional crate spawns
    dailyCap: 4,
    instantWithNoAds: false, // Prevents infinite unpaced gem faucet while keeping crates generous
    format: 'rewarded',
    abTestHypothesis:
      'Adds a high-delight discovery moment (+12–20% rewarded impressions/DAU) with zero flow interruption if ignored.',
    suggestedTrigger: 'Subtle floating platform icon after 4+ minutes of active play; disappears cleanly on timeout.',
    reward: {
      crateTier: 'silver',
      gems: 10,
      triggerSurgeSeconds: 60,
      surgeIncomeMultiplier: 2,
    },
  },
  {
    id: 'manager_express_rush',
    adUnitIds: {
      ios: 'ca-app-pub-REPLACE_ME/ios-manager-express-rush',
      android: 'ca-app-pub-REPLACE_ME/android-manager-express-rush',
    },
    title: 'Manager Express Rush',
    ctaLabel: 'Reset Manager Prep',
    description:
      'Watch a short dispatch sponsor to skip 30 minutes of manager readiness / boost prep and send trains out at peak efficiency immediately.',
    cooldownSec: 900, // 15 minutes
    dailyCap: 3,
    instantWithNoAds: true,
    format: 'rewarded',
    abTestHypothesis:
      'Captures engaged mid-session players upgrading lines who prefer optional time-compression over hard timers.',
    suggestedTrigger: 'Opt-in button inside the Managers drawer only when a boost or dispatch prep is active.',
    reward: {
      managerCooldownReduceSec: 1800,
      boostSeconds: 30 * 60,
    },
  },
] as const;

/**
 * Default blended Rewarded Video eCPM benchmarks in USD by geographic tier.
 * Override via remote config or AdRevenueManagerConfig after launch data accrues.
 */
export const GEO_TIER_DEFAULT_ECPM_USD: Readonly<Record<GeoTier, number>> = {
  /** US, CA, UK, AU, DE, JP, KR, CH, NO, SE */
  T1: 18.0,
  /** FR, ES, IT, NL, PL, BR, MX, TW, SG, AE */
  T2: 6.5,
  /** IN, ID, PH, VN, TH, EG, NG, PK, rest of world */
  T3: 1.8,
} as const;

export const DEFAULT_SESSION_FATIGUE_CAP = 12;
export const DEFAULT_MIN_GLOBAL_SPACING_SEC = 10;

export interface PaidAdEvent {
  /** Placement identifier (core catalog ID or optional A/B placement ID). */
  placementId: RewardedAdPlacementId | OptionalAbPlacementId;
  /** Strictly rewarded video — enforced by design. */
  format: AdFormatStrict;
  /** Network/mediation origin reporting this paid impression. */
  source: AdNetworkSource;
  /** True when revenue is synthesized by the browser sandbox estimator. */
  isSandbox: boolean;
  /** Mediation/demand partner name (e.g., "AdMob Network", "AppLovin", "Unity Ads"). */
  adNetworkName: string;
  /** Platform ad unit ID or placement key. */
  adUnitId: string;
  /** Revenue earned from this single impression in USD (always finite and >= 0). */
  revenueUsd: number;
  /** Implied eCPM for this impression in USD (`revenueUsd * 1000`). */
  ecpmUsd: number;
  /** Original currency reported by SDK (e.g., "USD"). */
  currencyCode: string;
  /** Precision tier reported by the mediation SDK. */
  precision: AdRevenuePrecision;
  /** Active geo tier used for sandbox simulation or cohort segmentation. */
  geoTier: GeoTier;
  /** Optional AdMob SSV verification reference ID. */
  ssvVerificationId?: string;
  /** Epoch ms when the impression was recorded. */
  timestampMs: number;
}

/** Input shape matching Google AdMob `OnPaidEventListener` (`AdValue`). */
export interface AdMobPaidEventInput {
  placementId: RewardedAdPlacementId | OptionalAbPlacementId;
  adUnitId: string;
  /** Value in micros (`1_000_000` micros = 1.00 currency unit). */
  valueMicros: number;
  currencyCode?: string;
  precision?: 0 | 1 | 2 | 3 | AdRevenuePrecision;
  adSourceName?: string;
  /** Optional FX rate converting `currencyCode` -> USD (default 1 when USD). */
  fxToUsd?: number;
  ssvVerificationId?: string;
  timestampMs?: number;
}

/** Input shape matching AppLovin MAX `onAdRevenuePaid(MaxAd)`. */
export interface AppLovinRevenueEventInput {
  placementId: RewardedAdPlacementId | OptionalAbPlacementId;
  adUnitId: string;
  /** Revenue in USD per impression. */
  revenueUsd: number;
  networkName?: string;
  revenuePrecision?: string;
  ssvVerificationId?: string;
  timestampMs?: number;
}

/** Input shape matching Unity LevelPlay / ironSource `onImpressionSuccess`. */
export interface LevelPlayImpressionInput {
  placementId: RewardedAdPlacementId | OptionalAbPlacementId;
  adUnitId: string;
  /** Revenue in USD per impression. */
  revenueUsd: number;
  adNetwork?: string;
  precision?: string;
  ssvVerificationId?: string;
  timestampMs?: number;
}

export interface AdFunnelMetrics {
  offered: number;
  tapped: number;
  completed: number;
  canceled: number;
  noFill: number;
  /** `tapped / offered` clamped to `[0, 1]`. */
  tapThroughRate: number;
  /** `completed / tapped` clamped to `[0, 1]`. */
  completionRate: number;
  /** `completed / offered` clamped to `[0, 1]`. */
  overallConversionRate: number;
}

export interface PlacementRevenueMetrics extends AdFunnelMetrics {
  placementId: RewardedAdPlacementId;
  impressionsTodayUtc: number;
  impressionsLifetime: number;
  estimatedRevenueUsd: number;
  weightedEcpmUsd: number;
  dailyCap: number | null;
  remainingDailyViews: number | null;
  cooldownSec: number;
  cooldownRemainingSec: number;
  available: boolean;
  lastOfferedAtMs: number;
  lastTappedAtMs: number;
  lastCompletedAtMs: number;
}

export interface AdRevenueSnapshot {
  /** True while running browser sandbox simulated eCPM (no live ad SDK attached). */
  isSandbox: boolean;
  geoTier: GeoTier;
  configuredSandboxEcpmUsd: number;
  utcDateKey: string;
  session: {
    startedAtMs: number;
    impressionsCompleted: number;
    viewsCanceled: number;
    noFills: number;
    estimatedRevenueUsd: number;
    weightedEcpmUsd: number;
    fatigueCapRemaining: number;
    fatigueCap: number;
  };
  todayUtc: {
    impressionsCompleted: number;
    viewsCanceled: number;
    estimatedRevenueUsd: number;
    weightedEcpmUsd: number;
    /** Estimated daily ad revenue per active user (defaults to DAU=1 single-player view). */
    estimatedArpdauUsd: number;
  };
  lifetime: {
    impressionsCompleted: number;
    viewsCanceled: number;
    noFills: number;
    estimatedRevenueUsd: number;
    weightedEcpmUsd: number;
    activeUtcDays: number;
    /** Lifetime average daily ad revenue per active user (`revenue / max(1, activeUtcDays * dau)`). */
    averageArpdauUsd: number;
  };
  overallFunnel: AdFunnelMetrics;
  placements: Record<RewardedAdPlacementId, PlacementRevenueMetrics>;
  /** Last N recorded ILRD events (newest last) for QA debugging. */
  recentPaidEventsCount: number;
  lastPaidEventAtMs: number;
  /** Explicit architectural guarantee exposed for telemetry dashboards. */
  zeroForcedAdsEnforced: true;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AdRevenueManagerConfig {
  /** Initial geographic tier for sandbox eCPM estimation (default `'T1'`). */
  geoTier?: GeoTier;
  /** Optional custom blended eCPM overrides per geo tier (USD). */
  ecpmOverridesUsd?: Partial<Record<GeoTier, number>>;
  /** Optional soft cap on rewarded ads per session to prevent player fatigue (default `12`). */
  sessionFatigueCap?: number;
  /** Minimum global spacing in seconds between consecutive completed ads (default `10`). */
  minGlobalSpacingSec?: number;
  /** Max recent ILRD events retained in memory (default `50`). */
  maxRecentEvents?: number;
  /** Optional localStorage override (useful for tests or non-DOM runtimes). */
  storage?: StorageLike | null;
  /** Optional clock override for deterministic tests. */
  now?: () => number;
  /** Optional global default indicating whether live ad SDK ILRD is active. */
  isSandbox?: boolean;
}

export type PaidEventListener = (event: PaidAdEvent) => void;

export interface FatigueCheckResult {
  allowed: boolean;
  reason: 'ok' | 'cooldown' | 'global_spacing' | 'daily_cap_reached' | 'session_fatigue_cap';
  cooldownRemainingSec: number;
  remainingDailyViews: number | null;
  sessionFatigueRemaining: number;
}

// ---------------------------------------------------------------------------
// Internal Persisted Schema
// ---------------------------------------------------------------------------

interface PersistedPlacementState {
  offered: number;
  tapped: number;
  completed: number;
  canceled: number;
  noFill: number;
  revenueUsd: number;
  /** Sum of `ecpmUsd` across paid impressions for exact weighted average checks. */
  ecpmSumUsd: number;
  paidImpressions: number;
  viewsTodayUtc: number;
  lastOfferedAtMs: number;
  lastTappedAtMs: number;
  lastCompletedAtMs: number;
}

interface PersistedAdRevenueStateV1 {
  schemaVersion: 1;
  geoTier: GeoTier;
  utcDateKey: string;
  todayCompleted: number;
  todayCanceled: number;
  todayRevenueUsd: number;
  activeUtcDays: number;
  lifetimeCompleted: number;
  lifetimeCanceled: number;
  lifetimeNoFill: number;
  lifetimeRevenueUsd: number;
  lifetimePaidImpressions: number;
  lastCompletedGlobalAtMs: number;
  lastPaidEventAtMs: number;
  placements: Record<RewardedAdPlacementId, PersistedPlacementState>;
}

const CORE_PLACEMENT_IDS: readonly RewardedAdPlacementId[] = [
  'boost_2x_4h',
  'double_offline',
  'instant_surge',
  'free_gems_ad',
] as const;

// ---------------------------------------------------------------------------
// Pure Numeric & Safety Helpers (Zero NaN / Zero Negative Guarantees)
// ---------------------------------------------------------------------------

function clampNonNegFinite(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

function clampNonNegInt(value: unknown, fallback = 0): number {
  return Math.floor(clampNonNegFinite(value, fallback));
}

function safeRate(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0 || numerator <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, numerator / denominator));
}

function roundUsd(value: number): number {
  const safe = clampNonNegFinite(value, 0);
  return Math.round(safe * 1_000_000) / 1_000_000;
}

function toUtcDateKey(epochMs: number): string {
  const safeMs = Number.isFinite(epochMs) && epochMs >= 0 ? epochMs : Date.now();
  return new Date(safeMs).toISOString().slice(0, 10);
}

function isValidGeoTier(value: unknown): value is GeoTier {
  return value === 'T1' || value === 'T2' || value === 'T3';
}

function normalizeAdMobPrecision(precision: AdMobPaidEventInput['precision']): AdRevenuePrecision {
  if (precision === 'exact' || precision === 3) return 'exact';
  if (precision === 'publisher_provided' || precision === 2) return 'publisher_provided';
  if (precision === 'estimated' || precision === 1) return 'estimated';
  return 'unknown';
}

function normalizeTextPrecision(precision: string | undefined): AdRevenuePrecision {
  if (!precision) return 'unknown';
  const lower = precision.trim().toLowerCase();
  if (lower === 'exact' || lower === 'precise') return 'exact';
  if (lower === 'publisher_defined' || lower === 'publisher_provided') return 'publisher_provided';
  if (lower === 'estimated') return 'estimated';
  return 'unknown';
}

function makeEmptyPlacementState(): PersistedPlacementState {
  return {
    offered: 0,
    tapped: 0,
    completed: 0,
    canceled: 0,
    noFill: 0,
    revenueUsd: 0,
    ecpmSumUsd: 0,
    paidImpressions: 0,
    viewsTodayUtc: 0,
    lastOfferedAtMs: 0,
    lastTappedAtMs: 0,
    lastCompletedAtMs: 0,
  };
}

function makeEmptyPersistedState(geoTier: GeoTier, nowMs: number): PersistedAdRevenueStateV1 {
  const utcDateKey = toUtcDateKey(nowMs);
  return {
    schemaVersion: 1,
    geoTier,
    utcDateKey,
    todayCompleted: 0,
    todayCanceled: 0,
    todayRevenueUsd: 0,
    activeUtcDays: 1,
    lifetimeCompleted: 0,
    lifetimeCanceled: 0,
    lifetimeNoFill: 0,
    lifetimeRevenueUsd: 0,
    lifetimePaidImpressions: 0,
    lastCompletedGlobalAtMs: 0,
    lastPaidEventAtMs: 0,
    placements: {
      boost_2x_4h: makeEmptyPlacementState(),
      double_offline: makeEmptyPlacementState(),
      instant_surge: makeEmptyPlacementState(),
      free_gems_ad: makeEmptyPlacementState(),
    },
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Accessing localStorage can throw SecurityError in locked-down browsers / sandboxes.
  }
  return null;
}

// ---------------------------------------------------------------------------
// AdRevenueManager
// ---------------------------------------------------------------------------

export class AdRevenueManager {
  /** Explicit runtime invariant: this module never serves forced interstitial/banner ads. */
  readonly zeroForcedAdsEnforced = true as const;

  private readonly storage: StorageLike | null;
  private readonly nowFn: () => number;
  private readonly ecpmByTier: Record<GeoTier, number>;
  private readonly sessionFatigueCap: number;
  private readonly minGlobalSpacingSec: number;
  private readonly maxRecentEvents: number;
  private isSandboxMode: boolean;
  private liveSource: AdNetworkSource = 'sandbox_simulated';

  private state: PersistedAdRevenueStateV1;
  private readonly listeners = new Set<PaidEventListener>();
  private readonly recentEvents: PaidAdEvent[] = [];

  private sessionStartedAtMs: number;
  private sessionCompleted = 0;
  private sessionCanceled = 0;
  private sessionNoFills = 0;
  private sessionRevenueUsd = 0;
  private sessionPaidImpressions = 0;

  constructor(config: AdRevenueManagerConfig = {}) {
    this.storage = config.storage === undefined ? getDefaultStorage() : config.storage;
    this.nowFn = config.now ?? (() => Date.now());
    this.isSandboxMode = config.isSandbox ?? true;
    this.liveSource = this.isSandboxMode ? 'sandbox_simulated' : 'admob';

    this.ecpmByTier = {
      T1: clampNonNegFinite(config.ecpmOverridesUsd?.T1, GEO_TIER_DEFAULT_ECPM_USD.T1),
      T2: clampNonNegFinite(config.ecpmOverridesUsd?.T2, GEO_TIER_DEFAULT_ECPM_USD.T2),
      T3: clampNonNegFinite(config.ecpmOverridesUsd?.T3, GEO_TIER_DEFAULT_ECPM_USD.T3),
    };

    this.sessionFatigueCap = Math.max(
      1,
      clampNonNegInt(config.sessionFatigueCap, DEFAULT_SESSION_FATIGUE_CAP),
    );
    this.minGlobalSpacingSec = clampNonNegInt(
      config.minGlobalSpacingSec,
      DEFAULT_MIN_GLOBAL_SPACING_SEC,
    );
    this.maxRecentEvents = Math.max(1, clampNonNegInt(config.maxRecentEvents, 50));

    const initialGeo: GeoTier = isValidGeoTier(config.geoTier) ? config.geoTier : 'T1';
    const nowMs = this.nowFn();
    this.sessionStartedAtMs = nowMs;
    this.state = this.loadState(initialGeo, nowMs);

    // Explicitly apply caller geoTier override when provided
    if (isValidGeoTier(config.geoTier)) {
      this.state.geoTier = config.geoTier;
    }
    this.rolloverIfNeeded(nowMs);
  }

  /** Switch from sandbox ILRD estimates to a live portal / AdMob network. */
  setLiveAds(source: AdNetworkSource, sandbox: boolean): void {
    this.liveSource = source;
    this.isSandboxMode = sandbox;
  }

  getNetworkSource(): AdNetworkSource {
    return this.liveSource;
  }

  // -------------------------------------------------------------------------
  // Configuration & Paid Event Listener Hooks
  // -------------------------------------------------------------------------

  get geoTier(): GeoTier {
    return this.state.geoTier;
  }

  setGeoTier(tier: GeoTier): void {
    if (!isValidGeoTier(tier)) return;
    this.state.geoTier = tier;
    this.persistState();
  }

  getGeoTierEcpmUsd(tier: GeoTier = this.state.geoTier): number {
    return roundUsd(this.ecpmByTier[tier] ?? GEO_TIER_DEFAULT_ECPM_USD.T1);
  }

  setGeoTierEcpmUsd(tier: GeoTier, ecpmUsd: number): void {
    if (!isValidGeoTier(tier)) return;
    this.ecpmByTier[tier] = roundUsd(clampNonNegFinite(ecpmUsd, GEO_TIER_DEFAULT_ECPM_USD[tier]));
  }

  /**
   * Registers an ILRD (`onPaidEvent`) subscriber for analytics forwarding
   * (e.g., Firebase Analytics `ad_impression`, Adjust/AppsFlyer, or Cloudflare telemetry).
   * Returns an unsubscribe function.
   */
  onPaidEvent(listener: PaidEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getRecentPaidEvents(): readonly PaidAdEvent[] {
    return this.recentEvents;
  }

  // -------------------------------------------------------------------------
  // Conversion Funnel Tracking (offered -> tapped -> completed / canceled)
  // -------------------------------------------------------------------------

  recordOfferShown(placementId: RewardedAdPlacementId, nowMs = this.nowFn()): void {
    this.rolloverIfNeeded(nowMs);
    const p = this.state.placements[placementId];
    if (!p) return;
    p.offered += 1;
    p.lastOfferedAtMs = Math.max(p.lastOfferedAtMs, clampNonNegFinite(nowMs));
    this.persistState();
  }

  recordOfferTapped(placementId: RewardedAdPlacementId, nowMs = this.nowFn()): void {
    this.rolloverIfNeeded(nowMs);
    const p = this.state.placements[placementId];
    if (!p) return;
    p.tapped += 1;
    p.lastTappedAtMs = Math.max(p.lastTappedAtMs, clampNonNegFinite(nowMs));
    this.persistState();
  }

  recordAdCanceled(placementId: RewardedAdPlacementId, nowMs = this.nowFn()): void {
    this.rolloverIfNeeded(nowMs);
    const p = this.state.placements[placementId];
    if (!p) return;
    p.canceled += 1;
    this.state.todayCanceled += 1;
    this.state.lifetimeCanceled += 1;
    this.sessionCanceled += 1;
    this.persistState();
  }

  recordAdNoFill(placementId: RewardedAdPlacementId, nowMs = this.nowFn()): void {
    this.rolloverIfNeeded(nowMs);
    const p = this.state.placements[placementId];
    if (!p) return;
    p.noFill += 1;
    this.state.lifetimeNoFill += 1;
    this.sessionNoFills += 1;
    this.persistState();
  }

  /**
   * Records a completed opt-in Rewarded Video view.
   * In browser sandbox mode (`isSandbox` true and no explicit `paidEvent`), synthesizes a
   * clearly labeled `sandbox_simulated` ILRD event using the active geo tier eCPM.
   */
  recordAdCompleted(
    placementId: RewardedAdPlacementId,
    options?: {
      ssvVerificationId?: string;
      /** Pass a live ILRD event if already received from native SDK to avoid double counting. */
      paidEvent?: PaidAdEvent;
      /** Override timestamp (ms). */
      nowMs?: number;
      /** Suppress automatic sandbox revenue event when native ILRD arrives asynchronously. */
      skipSandboxIlrd?: boolean;
    },
  ): PaidAdEvent | null {
    const nowMs = clampNonNegFinite(options?.nowMs ?? this.nowFn());
    this.rolloverIfNeeded(nowMs);
    const p = this.state.placements[placementId];
    if (!p) return null;

    p.completed += 1;
    p.viewsTodayUtc += 1;
    p.lastCompletedAtMs = nowMs;

    this.state.todayCompleted += 1;
    this.state.lifetimeCompleted += 1;
    this.state.lastCompletedGlobalAtMs = nowMs;
    this.sessionCompleted += 1;

    if (options?.paidEvent) {
      this.applyPaidEvent(options.paidEvent, false);
      return options.paidEvent;
    }

    if (this.isSandboxMode && !options?.skipSandboxIlrd) {
      const simulated = this.buildSandboxPaidEvent(placementId, nowMs, options?.ssvVerificationId);
      this.applyPaidEvent(simulated, false);
      return simulated;
    }

    this.persistState();
    return null;
  }

  // -------------------------------------------------------------------------
  // ILRD (`onPaidEvent`) Adapters: AdMob, AppLovin MAX, Unity LevelPlay
  // -------------------------------------------------------------------------

  /**
   * Normalizes and records a Google AdMob `OnPaidEventListener` (`AdValue`) callback.
   * Note: AdMob delivers `valueMicros` where `1_000_000` micros = 1.00 unit of `currencyCode`.
   */
  handleAdMobPaidEvent(input: AdMobPaidEventInput): PaidAdEvent {
    const nowMs = clampNonNegFinite(input.timestampMs ?? this.nowFn());
    this.rolloverIfNeeded(nowMs);

    const currencyCode = (input.currencyCode ?? 'USD').trim().toUpperCase() || 'USD';
    const fxToUsd = currencyCode === 'USD' ? 1 : clampNonNegFinite(input.fxToUsd, 1);
    const valueMicros = clampNonNegFinite(input.valueMicros, 0);
    const revenueUsd = roundUsd((valueMicros / 1_000_000) * fxToUsd);

    const event: PaidAdEvent = {
      placementId: input.placementId,
      format: 'rewarded',
      source: 'admob',
      isSandbox: false,
      adNetworkName: input.adSourceName?.trim() || 'AdMob Network',
      adUnitId: input.adUnitId,
      revenueUsd,
      ecpmUsd: roundUsd(revenueUsd * 1000),
      currencyCode,
      precision: normalizeAdMobPrecision(input.precision),
      geoTier: this.state.geoTier,
      ssvVerificationId: input.ssvVerificationId,
      timestampMs: nowMs,
    };

    this.applyPaidEvent(event, true);
    return event;
  }

  /**
   * Normalizes and records an AppLovin MAX `onAdRevenuePaid(MaxAd)` callback.
   */
  handleAppLovinPaidEvent(input: AppLovinRevenueEventInput): PaidAdEvent {
    const nowMs = clampNonNegFinite(input.timestampMs ?? this.nowFn());
    this.rolloverIfNeeded(nowMs);

    const revenueUsd = roundUsd(clampNonNegFinite(input.revenueUsd, 0));
    const event: PaidAdEvent = {
      placementId: input.placementId,
      format: 'rewarded',
      source: 'applovin_max',
      isSandbox: false,
      adNetworkName: input.networkName?.trim() || 'AppLovin MAX',
      adUnitId: input.adUnitId,
      revenueUsd,
      ecpmUsd: roundUsd(revenueUsd * 1000),
      currencyCode: 'USD',
      precision: normalizeTextPrecision(input.revenuePrecision),
      geoTier: this.state.geoTier,
      ssvVerificationId: input.ssvVerificationId,
      timestampMs: nowMs,
    };

    this.applyPaidEvent(event, true);
    return event;
  }

  /**
   * Normalizes and records a Unity LevelPlay / ironSource `onImpressionSuccess` callback.
   */
  handleLevelPlayPaidEvent(input: LevelPlayImpressionInput): PaidAdEvent {
    const nowMs = clampNonNegFinite(input.timestampMs ?? this.nowFn());
    this.rolloverIfNeeded(nowMs);

    const revenueUsd = roundUsd(clampNonNegFinite(input.revenueUsd, 0));
    const event: PaidAdEvent = {
      placementId: input.placementId,
      format: 'rewarded',
      source: 'unity_levelplay',
      isSandbox: false,
      adNetworkName: input.adNetwork?.trim() || 'Unity LevelPlay',
      adUnitId: input.adUnitId,
      revenueUsd,
      ecpmUsd: roundUsd(revenueUsd * 1000),
      currencyCode: 'USD',
      precision: normalizeTextPrecision(input.precision),
      geoTier: this.state.geoTier,
      ssvVerificationId: input.ssvVerificationId,
      timestampMs: nowMs,
    };

    this.applyPaidEvent(event, true);
    return event;
  }

  /**
   * Builds a clearly labeled browser sandbox ILRD event from active geo tier eCPM.
   */
  simulateSandboxPaidEvent(
    placementId: RewardedAdPlacementId | OptionalAbPlacementId,
    options?: { ssvVerificationId?: string; timestampMs?: number },
  ): PaidAdEvent {
    const nowMs = clampNonNegFinite(options?.timestampMs ?? this.nowFn());
    this.rolloverIfNeeded(nowMs);
    const event = this.buildSandboxPaidEvent(placementId, nowMs, options?.ssvVerificationId);
    this.applyPaidEvent(event, true);
    return event;
  }

  // -------------------------------------------------------------------------
  // Fatigue Guards, Daily Caps & Cooldowns
  // -------------------------------------------------------------------------

  checkFatigueGuard(
    placementId: RewardedAdPlacementId,
    nowMs = this.nowFn(),
  ): FatigueCheckResult {
    const safeNowMs = clampNonNegFinite(nowMs);
    this.rolloverIfNeeded(safeNowMs);

    const def = REWARDED_AD_MAP[placementId];
    const p = this.state.placements[placementId];

    const remainingDailyViews =
      def.dailyCap === null ? null : Math.max(0, def.dailyCap - p.viewsTodayUtc);
    const sessionFatigueRemaining = Math.max(0, this.sessionFatigueCap - this.sessionCompleted);

    const placementElapsedSec =
      p.lastCompletedAtMs > 0 ? Math.max(0, Math.floor((safeNowMs - p.lastCompletedAtMs) / 1000)) : Infinity;
    const placementCooldownRem = Math.max(0, def.cooldownSec - placementElapsedSec);

    const globalElapsedSec =
      this.state.lastCompletedGlobalAtMs > 0
        ? Math.max(0, Math.floor((safeNowMs - this.state.lastCompletedGlobalAtMs) / 1000))
        : Infinity;
    const globalCooldownRem = Math.max(0, this.minGlobalSpacingSec - globalElapsedSec);

    if (remainingDailyViews !== null && remainingDailyViews <= 0) {
      return {
        allowed: false,
        reason: 'daily_cap_reached',
        cooldownRemainingSec: placementCooldownRem,
        remainingDailyViews: 0,
        sessionFatigueRemaining,
      };
    }

    if (placementCooldownRem > 0) {
      return {
        allowed: false,
        reason: 'cooldown',
        cooldownRemainingSec: placementCooldownRem,
        remainingDailyViews,
        sessionFatigueRemaining,
      };
    }

    if (globalCooldownRem > 0) {
      return {
        allowed: false,
        reason: 'global_spacing',
        cooldownRemainingSec: globalCooldownRem,
        remainingDailyViews,
        sessionFatigueRemaining,
      };
    }

    if (sessionFatigueRemaining <= 0) {
      return {
        allowed: false,
        reason: 'session_fatigue_cap',
        cooldownRemainingSec: 0,
        remainingDailyViews,
        sessionFatigueRemaining: 0,
      };
    }

    return {
      allowed: true,
      reason: 'ok',
      cooldownRemainingSec: 0,
      remainingDailyViews,
      sessionFatigueRemaining,
    };
  }

  // -------------------------------------------------------------------------
  // Revenue & ARPDAU Estimators + Snapshot
  // -------------------------------------------------------------------------

  /**
   * Computes estimated Rewarded Ad ARPDAU in USD.
   * Defaults to today's UTC revenue divided by `Math.max(1, dau)`.
   * Always returns a finite, non-negative number.
   */
  estimatedArpdau(options?: {
    /** Cohort DAU denominator (default `1` for single-player per-user estimate). */
    dau?: number;
    /** Use `'today'` (default) or `'lifetime_avg'` across observed UTC days. */
    window?: 'today' | 'lifetime_avg';
    nowMs?: number;
  }): number {
    const nowMs = clampNonNegFinite(options?.nowMs ?? this.nowFn());
    this.rolloverIfNeeded(nowMs);

    const dau = Math.max(1, clampNonNegFinite(options?.dau, 1));
    if (options?.window === 'lifetime_avg') {
      const days = Math.max(1, this.state.activeUtcDays);
      return roundUsd(this.state.lifetimeRevenueUsd / (days * dau));
    }
    return roundUsd(this.state.todayRevenueUsd / dau);
  }

  getSnapshot(nowMs = this.nowFn(), dau = 1): AdRevenueSnapshot {
    const safeNowMs = clampNonNegFinite(nowMs);
    this.rolloverIfNeeded(safeNowMs);

    let totalOffered = 0;
    let totalTapped = 0;
    let totalCompleted = 0;
    let totalCanceled = 0;
    let totalNoFill = 0;

    const placements = {} as Record<RewardedAdPlacementId, PlacementRevenueMetrics>;

    for (const id of CORE_PLACEMENT_IDS) {
      const def = REWARDED_AD_MAP[id];
      const p = this.state.placements[id];
      const guard = this.checkFatigueGuard(id, safeNowMs);

      totalOffered += p.offered;
      totalTapped += p.tapped;
      totalCompleted += p.completed;
      totalCanceled += p.canceled;
      totalNoFill += p.noFill;

      const weightedEcpmUsd =
        p.paidImpressions > 0 ? roundUsd((p.revenueUsd / p.paidImpressions) * 1000) : 0;

      placements[id] = {
        placementId: id,
        offered: p.offered,
        tapped: p.tapped,
        completed: p.completed,
        canceled: p.canceled,
        noFill: p.noFill,
        tapThroughRate: safeRate(p.tapped, p.offered),
        completionRate: safeRate(p.completed, p.tapped),
        overallConversionRate: safeRate(p.completed, p.offered),
        impressionsTodayUtc: p.viewsTodayUtc,
        impressionsLifetime: p.completed,
        estimatedRevenueUsd: roundUsd(p.revenueUsd),
        weightedEcpmUsd,
        dailyCap: def.dailyCap,
        remainingDailyViews: guard.remainingDailyViews,
        cooldownSec: def.cooldownSec,
        cooldownRemainingSec: guard.cooldownRemainingSec,
        available: guard.allowed,
        lastOfferedAtMs: p.lastOfferedAtMs,
        lastTappedAtMs: p.lastTappedAtMs,
        lastCompletedAtMs: p.lastCompletedAtMs,
      };
    }

    const sessionWeightedEcpm =
      this.sessionPaidImpressions > 0
        ? roundUsd((this.sessionRevenueUsd / this.sessionPaidImpressions) * 1000)
        : 0;
    const todayWeightedEcpm =
      this.state.todayCompleted > 0
        ? roundUsd((this.state.todayRevenueUsd / this.state.todayCompleted) * 1000)
        : 0;
    const lifetimeWeightedEcpm =
      this.state.lifetimePaidImpressions > 0
        ? roundUsd((this.state.lifetimeRevenueUsd / this.state.lifetimePaidImpressions) * 1000)
        : 0;

    return {
      isSandbox: this.isSandboxMode,
      geoTier: this.state.geoTier,
      configuredSandboxEcpmUsd: this.getGeoTierEcpmUsd(this.state.geoTier),
      utcDateKey: this.state.utcDateKey,
      session: {
        startedAtMs: this.sessionStartedAtMs,
        impressionsCompleted: this.sessionCompleted,
        viewsCanceled: this.sessionCanceled,
        noFills: this.sessionNoFills,
        estimatedRevenueUsd: roundUsd(this.sessionRevenueUsd),
        weightedEcpmUsd: sessionWeightedEcpm,
        fatigueCapRemaining: Math.max(0, this.sessionFatigueCap - this.sessionCompleted),
        fatigueCap: this.sessionFatigueCap,
      },
      todayUtc: {
        impressionsCompleted: this.state.todayCompleted,
        viewsCanceled: this.state.todayCanceled,
        estimatedRevenueUsd: roundUsd(this.state.todayRevenueUsd),
        weightedEcpmUsd: todayWeightedEcpm,
        estimatedArpdauUsd: this.estimatedArpdau({ dau, window: 'today', nowMs: safeNowMs }),
      },
      lifetime: {
        impressionsCompleted: this.state.lifetimeCompleted,
        viewsCanceled: this.state.lifetimeCanceled,
        noFills: this.state.lifetimeNoFill,
        estimatedRevenueUsd: roundUsd(this.state.lifetimeRevenueUsd),
        weightedEcpmUsd: lifetimeWeightedEcpm,
        activeUtcDays: Math.max(1, this.state.activeUtcDays),
        averageArpdauUsd: this.estimatedArpdau({ dau, window: 'lifetime_avg', nowMs: safeNowMs }),
      },
      overallFunnel: {
        offered: totalOffered,
        tapped: totalTapped,
        completed: totalCompleted,
        canceled: totalCanceled,
        noFill: totalNoFill,
        tapThroughRate: safeRate(totalTapped, totalOffered),
        completionRate: safeRate(totalCompleted, totalTapped),
        overallConversionRate: safeRate(totalCompleted, totalOffered),
      },
      placements,
      recentPaidEventsCount: this.recentEvents.length,
      lastPaidEventAtMs: this.state.lastPaidEventAtMs,
      zeroForcedAdsEnforced: true,
    };
  }

  /** Resets session counters (e.g., when returning from extended backgrounding >30 min). */
  resetSession(nowMs = this.nowFn()): void {
    this.sessionStartedAtMs = clampNonNegFinite(nowMs);
    this.sessionCompleted = 0;
    this.sessionCanceled = 0;
    this.sessionNoFills = 0;
    this.sessionRevenueUsd = 0;
    this.sessionPaidImpressions = 0;
  }

  /** Resets all persisted telemetry (QA/sandbox utility only). */
  resetAll(nowMs = this.nowFn()): void {
    this.state = makeEmptyPersistedState(this.state.geoTier, clampNonNegFinite(nowMs));
    this.recentEvents.length = 0;
    this.resetSession(nowMs);
    this.persistState();
  }

  // -------------------------------------------------------------------------
  // Internal State Helpers
  // -------------------------------------------------------------------------

  private buildSandboxPaidEvent(
    placementId: RewardedAdPlacementId | OptionalAbPlacementId,
    nowMs: number,
    ssvVerificationId?: string,
  ): PaidAdEvent {
    const ecpmUsd = this.getGeoTierEcpmUsd(this.state.geoTier);
    const revenueUsd = roundUsd(ecpmUsd / 1000);
    const adUnitId =
      placementId in REWARDED_AD_MAP
        ? REWARDED_AD_MAP[placementId as RewardedAdPlacementId].adUnitIds.ios
        : `ca-app-pub-REPLACE_ME/sandbox-${placementId}`;

    return {
      placementId,
      format: 'rewarded',
      source: 'sandbox_simulated',
      isSandbox: true,
      adNetworkName: 'SANDBOX_SIMULATED_REWARDED',
      adUnitId,
      revenueUsd,
      ecpmUsd,
      currencyCode: 'USD',
      precision: 'estimated',
      geoTier: this.state.geoTier,
      ssvVerificationId,
      timestampMs: nowMs,
    };
  }

  private applyPaidEvent(event: PaidAdEvent, incrementCompletedIfCore: boolean): void {
    const rev = roundUsd(clampNonNegFinite(event.revenueUsd, 0));
    const ecpm = roundUsd(rev * 1000);

    this.state.todayRevenueUsd = roundUsd(this.state.todayRevenueUsd + rev);
    this.state.lifetimeRevenueUsd = roundUsd(this.state.lifetimeRevenueUsd + rev);
    this.state.lifetimePaidImpressions += 1;
    this.state.lastPaidEventAtMs = Math.max(this.state.lastPaidEventAtMs, event.timestampMs);

    this.sessionRevenueUsd = roundUsd(this.sessionRevenueUsd + rev);
    this.sessionPaidImpressions += 1;

    if (event.placementId in this.state.placements) {
      const p = this.state.placements[event.placementId as RewardedAdPlacementId];
      p.revenueUsd = roundUsd(p.revenueUsd + rev);
      p.ecpmSumUsd = roundUsd(p.ecpmSumUsd + ecpm);
      p.paidImpressions += 1;
      if (incrementCompletedIfCore && p.completed < p.paidImpressions) {
        p.completed = p.paidImpressions;
        p.viewsTodayUtc += 1;
        p.lastCompletedAtMs = Math.max(p.lastCompletedAtMs, event.timestampMs);
        this.state.todayCompleted = Math.max(this.state.todayCompleted + 1, 1);
        this.state.lifetimeCompleted = Math.max(this.state.lifetimeCompleted + 1, 1);
        this.state.lastCompletedGlobalAtMs = Math.max(
          this.state.lastCompletedGlobalAtMs,
          event.timestampMs,
        );
        this.sessionCompleted = Math.max(this.sessionCompleted + 1, 1);
      }
    }

    this.recentEvents.push(event);
    if (this.recentEvents.length > this.maxRecentEvents) {
      this.recentEvents.splice(0, this.recentEvents.length - this.maxRecentEvents);
    }

    this.persistState();

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors so revenue tracking never breaks gameplay flow.
      }
    }
  }

  private rolloverIfNeeded(nowMs: number): void {
    const todayKey = toUtcDateKey(nowMs);
    if (this.state.utcDateKey === todayKey) return;

    this.state.utcDateKey = todayKey;
    this.state.todayCompleted = 0;
    this.state.todayCanceled = 0;
    this.state.todayRevenueUsd = 0;
    this.state.activeUtcDays = Math.max(1, this.state.activeUtcDays) + 1;

    for (const id of CORE_PLACEMENT_IDS) {
      this.state.placements[id].viewsTodayUtc = 0;
    }

    this.persistState();
  }

  private loadState(defaultGeo: GeoTier, nowMs: number): PersistedAdRevenueStateV1 {
    if (!this.storage) {
      return makeEmptyPersistedState(defaultGeo, nowMs);
    }

    let raw: string | null = null;
    try {
      raw = this.storage.getItem(AD_REVENUE_STORAGE_KEY);
    } catch {
      return makeEmptyPersistedState(defaultGeo, nowMs);
    }

    if (!raw) {
      return makeEmptyPersistedState(defaultGeo, nowMs);
    }

    try {
      const parsed = JSON.parse(raw) as Partial<PersistedAdRevenueStateV1>;
      const fallback = makeEmptyPersistedState(defaultGeo, nowMs);

      const placements = {} as Record<RewardedAdPlacementId, PersistedPlacementState>;
      for (const id of CORE_PLACEMENT_IDS) {
        const src = parsed.placements?.[id];
        placements[id] = {
          offered: clampNonNegInt(src?.offered),
          tapped: clampNonNegInt(src?.tapped),
          completed: clampNonNegInt(src?.completed),
          canceled: clampNonNegInt(src?.canceled),
          noFill: clampNonNegInt(src?.noFill),
          revenueUsd: roundUsd(clampNonNegFinite(src?.revenueUsd)),
          ecpmSumUsd: roundUsd(clampNonNegFinite(src?.ecpmSumUsd)),
          paidImpressions: clampNonNegInt(src?.paidImpressions),
          viewsTodayUtc: clampNonNegInt(src?.viewsTodayUtc),
          lastOfferedAtMs: clampNonNegFinite(src?.lastOfferedAtMs),
          lastTappedAtMs: clampNonNegFinite(src?.lastTappedAtMs),
          lastCompletedAtMs: clampNonNegFinite(src?.lastCompletedAtMs),
        };
      }

      return {
        schemaVersion: 1,
        geoTier: isValidGeoTier(parsed.geoTier) ? parsed.geoTier : defaultGeo,
        utcDateKey:
          typeof parsed.utcDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.utcDateKey)
            ? parsed.utcDateKey
            : fallback.utcDateKey,
        todayCompleted: clampNonNegInt(parsed.todayCompleted),
        todayCanceled: clampNonNegInt(parsed.todayCanceled),
        todayRevenueUsd: roundUsd(clampNonNegFinite(parsed.todayRevenueUsd)),
        activeUtcDays: Math.max(1, clampNonNegInt(parsed.activeUtcDays, 1)),
        lifetimeCompleted: clampNonNegInt(parsed.lifetimeCompleted),
        lifetimeCanceled: clampNonNegInt(parsed.lifetimeCanceled),
        lifetimeNoFill: clampNonNegInt(parsed.lifetimeNoFill),
        lifetimeRevenueUsd: roundUsd(clampNonNegFinite(parsed.lifetimeRevenueUsd)),
        lifetimePaidImpressions: clampNonNegInt(parsed.lifetimePaidImpressions),
        lastCompletedGlobalAtMs: clampNonNegFinite(parsed.lastCompletedGlobalAtMs),
        lastPaidEventAtMs: clampNonNegFinite(parsed.lastPaidEventAtMs),
        placements,
      };
    } catch {
      return makeEmptyPersistedState(defaultGeo, nowMs);
    }
  }

  private persistState(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(AD_REVENUE_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota exceeded / private mode errors safely.
    }
  }
}

/** Shared singleton used across UI reward cards, Shop tab, and telemetry hooks. */
export const adRevenueManager = new AdRevenueManager();
