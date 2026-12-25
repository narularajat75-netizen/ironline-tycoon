import { describe, expect, it, vi } from 'vitest';
import {
  AD_REVENUE_STORAGE_KEY,
  AdRevenueManager,
  GEO_TIER_DEFAULT_ECPM_USD,
  OPTIONAL_AB_PLACEMENTS,
  adRevenueManager,
  type PaidAdEvent,
  type StorageLike,
} from '../src/monetization/AdRevenueManager.ts';

function createMemoryStorage(initial?: Record<string, string>): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    data,
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
  };
}

function createClock(isoUtc: string): { now: () => number; advanceSec: (s: number) => void; setIso: (iso: string) => void } {
  let ms = Date.parse(isoUtc);
  return {
    now: () => ms,
    advanceSec: (s: number) => {
      ms += s * 1000;
    },
    setIso: (iso: string) => {
      ms = Date.parse(iso);
    },
  };
}

describe('AdRevenueManager', () => {
  it('exposes singleton, enforces zero forced ads, and publishes optional A/B rewarded placements', () => {
    expect(adRevenueManager).toBeInstanceOf(AdRevenueManager);
    expect(adRevenueManager.zeroForcedAdsEnforced).toBe(true);
    expect(GEO_TIER_DEFAULT_ECPM_USD.T1).toBe(18);
    expect(OPTIONAL_AB_PLACEMENTS.map((p) => p.id)).toEqual([
      'mystery_cargo_crate',
      'manager_express_rush',
    ]);
    for (const ab of OPTIONAL_AB_PLACEMENTS) {
      expect(ab.format).toBe('rewarded');
      expect(ab.dailyCap).toBeGreaterThan(0);
      expect(ab.cooldownSec).toBeGreaterThan(0);
    }
  });

  it('simulates sandbox ILRD using geo tier eCPM (T1=$18 default, T2, T3) and labels sandbox clearly', () => {
    const clock = createClock('2026-12-25T10:00:00Z');
    const mgr = new AdRevenueManager({
      storage: createMemoryStorage(),
      now: clock.now,
      geoTier: 'T1',
      isSandbox: true,
    });

    expect(mgr.getGeoTierEcpmUsd('T1')).toBe(18);
    expect(mgr.getGeoTierEcpmUsd('T2')).toBe(6.5);
    expect(mgr.getGeoTierEcpmUsd('T3')).toBe(1.8);

    const e1 = mgr.recordAdCompleted('boost_2x_4h');
    expect(e1).not.toBeNull();
    expect(e1?.isSandbox).toBe(true);
    expect(e1?.source).toBe('sandbox_simulated');
    expect(e1?.format).toBe('rewarded');
    expect(e1?.geoTier).toBe('T1');
    expect(e1?.ecpmUsd).toBe(18);
    expect(e1?.revenueUsd).toBeCloseTo(0.018, 6);

    clock.advanceSec(30);
    mgr.setGeoTier('T2');
    const e2 = mgr.recordAdCompleted('double_offline');
    expect(e2?.geoTier).toBe('T2');
    expect(e2?.revenueUsd).toBeCloseTo(0.0065, 6);

    clock.advanceSec(30);
    mgr.setGeoTier('T3');
    const e3 = mgr.recordAdCompleted('instant_surge');
    expect(e3?.geoTier).toBe('T3');
    expect(e3?.revenueUsd).toBeCloseTo(0.0018, 6);

    const snap = mgr.getSnapshot();
    expect(snap.isSandbox).toBe(true);
    expect(snap.zeroForcedAdsEnforced).toBe(true);
    expect(snap.todayUtc.impressionsCompleted).toBe(3);
    expect(snap.todayUtc.estimatedRevenueUsd).toBeCloseTo(0.018 + 0.0065 + 0.0018, 6);
    expect(snap.todayUtc.weightedEcpmUsd).toBeCloseTo(((0.018 + 0.0065 + 0.0018) / 3) * 1000, 3);
  });

  it('normalizes AdMob valueMicros, AppLovin MAX, and Unity LevelPlay ILRD accurately', () => {
    const clock = createClock('2026-12-25T12:00:00Z');
    const mgr = new AdRevenueManager({
      storage: createMemoryStorage(),
      now: clock.now,
      isSandbox: false,
    });

    const admob = mgr.handleAdMobPaidEvent({
      placementId: 'boost_2x_4h',
      adUnitId: 'ca-app-pub-123/ios-boost-2x-4h',
      valueMicros: 24_000, // $0.024 -> $24.00 eCPM
      currencyCode: 'USD',
      precision: 3, // exact
      adSourceName: 'Google Bidding',
      ssvVerificationId: 'ssv_1',
    });
    expect(admob.source).toBe('admob');
    expect(admob.isSandbox).toBe(false);
    expect(admob.precision).toBe('exact');
    expect(admob.revenueUsd).toBeCloseTo(0.024, 6);
    expect(admob.ecpmUsd).toBeCloseTo(24, 4);

    // Non-USD AdMob value with explicit FX rate
    const admobEur = mgr.handleAdMobPaidEvent({
      placementId: 'double_offline',
      adUnitId: 'ca-app-pub-123/ios-double-offline',
      valueMicros: 10_000,
      currencyCode: 'EUR',
      fxToUsd: 1.1,
      precision: 'estimated',
    });
    expect(admobEur.revenueUsd).toBeCloseTo(0.011, 6);
    expect(admobEur.precision).toBe('estimated');

    const max = mgr.handleAppLovinPaidEvent({
      placementId: 'instant_surge',
      adUnitId: 'max_unit_1',
      revenueUsd: 0.0195,
      networkName: 'AppLovin Exchange',
      revenuePrecision: 'publisher_defined',
    });
    expect(max.source).toBe('applovin_max');
    expect(max.precision).toBe('publisher_provided');
    expect(max.ecpmUsd).toBeCloseTo(19.5, 4);

    const lp = mgr.handleLevelPlayPaidEvent({
      placementId: 'free_gems_ad',
      adUnitId: 'lp_unit_1',
      revenueUsd: 0.015,
      adNetwork: 'Unity Ads',
      precision: 'exact',
    });
    expect(lp.source).toBe('unity_levelplay');
    expect(lp.precision).toBe('exact');
    expect(lp.ecpmUsd).toBeCloseTo(15, 4);

    const snap = mgr.getSnapshot();
    expect(snap.lifetime.impressionsCompleted).toBe(4);
    expect(snap.lifetime.estimatedRevenueUsd).toBeCloseTo(0.024 + 0.011 + 0.0195 + 0.015, 6);
    expect(snap.recentPaidEventsCount).toBe(4);
  });

  it('does not double count when completion precedes async native ILRD', () => {
    const clock = createClock('2026-12-25T12:00:00Z');
    const mgr = new AdRevenueManager({
      storage: createMemoryStorage(),
      now: clock.now,
      isSandbox: false,
    });

    const ret = mgr.recordAdCompleted('boost_2x_4h', { skipSandboxIlrd: true });
    expect(ret).toBeNull();
    expect(mgr.getSnapshot().todayUtc.impressionsCompleted).toBe(1);

    mgr.handleAdMobPaidEvent({
      placementId: 'boost_2x_4h',
      adUnitId: 'unit_1',
      valueMicros: 20_000,
    });

    const snap = mgr.getSnapshot();
    expect(snap.todayUtc.impressionsCompleted).toBe(1);
    expect(snap.placements.boost_2x_4h.impressionsTodayUtc).toBe(1);
    expect(snap.placements.boost_2x_4h.estimatedRevenueUsd).toBeCloseTo(0.02, 6);
  });

  it('tracks placement conversion funnel accurately and clamps invalid division safely', () => {
    const clock = createClock('2026-12-25T12:00:00Z');
    const mgr = new AdRevenueManager({ storage: createMemoryStorage(), now: clock.now });

    // Empty state: zero NaN
    const empty = mgr.getSnapshot();
    expect(empty.overallFunnel.tapThroughRate).toBe(0);
    expect(empty.overallFunnel.completionRate).toBe(0);
    expect(empty.overallFunnel.overallConversionRate).toBe(0);

    for (let i = 0; i < 4; i++) mgr.recordOfferShown('free_gems_ad');
    for (let i = 0; i < 2; i++) mgr.recordOfferTapped('free_gems_ad');
    mgr.recordAdCompleted('free_gems_ad');
    mgr.recordAdCanceled('free_gems_ad');
    mgr.recordAdNoFill('instant_surge');

    const snap = mgr.getSnapshot();
    const gems = snap.placements.free_gems_ad;
    expect(gems.offered).toBe(4);
    expect(gems.tapped).toBe(2);
    expect(gems.completed).toBe(1);
    expect(gems.canceled).toBe(1);
    expect(gems.tapThroughRate).toBeCloseTo(0.5, 6);
    expect(gems.completionRate).toBeCloseTo(0.5, 6);
    expect(gems.overallConversionRate).toBeCloseTo(0.25, 6);
    expect(snap.placements.instant_surge.noFill).toBe(1);
    expect(snap.lifetime.noFills).toBe(1);
  });

  it('enforces per-placement cooldown, global spacing, daily cap, session fatigue cap, and UTC rollover', () => {
    const clock = createClock('2026-12-25T23:30:00Z');
    const mgr = new AdRevenueManager({
      storage: createMemoryStorage(),
      now: clock.now,
      sessionFatigueCap: 7,
      minGlobalSpacingSec: 10,
    });

    // Complete 1 free_gems_ad (cooldown 120s, dailyCap 5)
    mgr.recordAdCompleted('free_gems_ad');

    // Immediately blocked by placement cooldown
    const cd = mgr.checkFatigueGuard('free_gems_ad');
    expect(cd.allowed).toBe(false);
    expect(cd.reason).toBe('cooldown');
    expect(cd.cooldownRemainingSec).toBe(120);

    // Different placement blocked by global 10s spacing
    const gs = mgr.checkFatigueGuard('double_offline');
    expect(gs.allowed).toBe(false);
    expect(gs.reason).toBe('global_spacing');
    expect(gs.cooldownRemainingSec).toBe(10);

    // After 10s, double_offline allowed while free_gems_ad still cooling down
    clock.advanceSec(10);
    expect(mgr.checkFatigueGuard('double_offline').allowed).toBe(true);
    expect(mgr.checkFatigueGuard('free_gems_ad').allowed).toBe(false);

    // Fill free_gems_ad daily cap (5 total)
    for (let i = 0; i < 4; i++) {
      clock.advanceSec(120);
      mgr.recordAdCompleted('free_gems_ad');
    }
    clock.advanceSec(120);
    const capped = mgr.checkFatigueGuard('free_gems_ad');
    expect(capped.allowed).toBe(false);
    expect(capped.reason).toBe('daily_cap_reached');
    expect(capped.remainingDailyViews).toBe(0);

    // Fill session fatigue cap (7 total) via double_offline (uncapped daily)
    mgr.recordAdCompleted('double_offline');
    clock.advanceSec(15);
    mgr.recordAdCompleted('double_offline');
    clock.advanceSec(15);
    const fatigued = mgr.checkFatigueGuard('double_offline');
    expect(fatigued.allowed).toBe(false);
    expect(fatigued.reason).toBe('session_fatigue_cap');
    expect(fatigued.sessionFatigueRemaining).toBe(0);

    // Reset session + cross UTC midnight -> daily caps and today revenue roll over cleanly
    mgr.resetSession();
    clock.setIso('2026-12-26T00:01:00Z');
    const afterRollover = mgr.getSnapshot();
    expect(afterRollover.utcDateKey).toBe('2026-12-26');
    expect(afterRollover.todayUtc.impressionsCompleted).toBe(0);
    expect(afterRollover.todayUtc.estimatedRevenueUsd).toBe(0);
    expect(afterRollover.lifetime.impressionsCompleted).toBe(7);
    expect(afterRollover.lifetime.activeUtcDays).toBe(2);
    expect(afterRollover.placements.free_gems_ad.remainingDailyViews).toBe(5);
    expect(afterRollover.placements.free_gems_ad.available).toBe(true);
    expect(afterRollover.placements.double_offline.remainingDailyViews).toBeNull();
  });

  it('computes estimatedArpdau safely and guards against NaN/negative/Infinity inputs', () => {
    const clock = createClock('2026-12-25T10:00:00Z');
    const mgr = new AdRevenueManager({
      storage: createMemoryStorage(),
      now: clock.now,
      geoTier: 'T1',
      ecpmOverridesUsd: { T1: -50, T2: Number.NaN, T3: Number.POSITIVE_INFINITY },
    });

    // Invalid overrides fall back cleanly to defaults
    expect(mgr.getGeoTierEcpmUsd('T1')).toBe(18);
    expect(mgr.getGeoTierEcpmUsd('T2')).toBe(6.5);
    expect(mgr.getGeoTierEcpmUsd('T3')).toBe(1.8);

    // Invalid ILRD values clamped to 0 (never NaN or negative)
    const bad1 = mgr.handleAdMobPaidEvent({
      placementId: 'boost_2x_4h',
      adUnitId: 'u',
      valueMicros: -999_999,
      currencyCode: 'USD',
    });
    const bad2 = mgr.handleAppLovinPaidEvent({
      placementId: 'boost_2x_4h',
      adUnitId: 'u',
      revenueUsd: Number.NaN,
    });
    expect(bad1.revenueUsd).toBe(0);
    expect(bad2.revenueUsd).toBe(0);

    // Add valid $0.05 revenue
    mgr.handleLevelPlayPaidEvent({
      placementId: 'instant_surge',
      adUnitId: 'u2',
      revenueUsd: 0.05,
    });

    expect(mgr.estimatedArpdau()).toBeCloseTo(0.05, 6);
    expect(mgr.estimatedArpdau({ dau: 10 })).toBeCloseTo(0.005, 6);
    expect(mgr.estimatedArpdau({ dau: 0 })).toBeCloseTo(0.05, 6);
    expect(mgr.estimatedArpdau({ dau: Number.NaN })).toBeCloseTo(0.05, 6);
    expect(mgr.estimatedArpdau({ dau: -5 })).toBeCloseTo(0.05, 6);

    // Advance one day and check lifetime_avg
    clock.setIso('2026-12-26T10:00:00Z');
    expect(mgr.estimatedArpdau({ window: 'today' })).toBe(0);
    expect(mgr.estimatedArpdau({ window: 'lifetime_avg' })).toBeCloseTo(0.025, 6);
  });

  it('persists safely to ironline_ad_rev_v1, recovers from corrupt JSON, and isolates listener errors', () => {
    const storage = createMemoryStorage();
    const clock = createClock('2026-12-25T10:00:00Z');

    const mgr1 = new AdRevenueManager({ storage, now: clock.now, geoTier: 'T1' });
    const received: PaidAdEvent[] = [];
    const unsubscribe = mgr1.onPaidEvent((ev) => {
      received.push(ev);
    });
    mgr1.onPaidEvent(() => {
      throw new Error('boom from analytics subscriber');
    });

    mgr1.recordAdCompleted('boost_2x_4h');
    expect(received.length).toBe(1);
    unsubscribe();
    clock.advanceSec(20);
    mgr1.recordAdCompleted('boost_2x_4h');
    expect(received.length).toBe(1);

    expect(storage.data.has(AD_REVENUE_STORAGE_KEY)).toBe(true);

    // Rehydrate in a fresh instance
    const mgr2 = new AdRevenueManager({ storage, now: clock.now });
    expect(mgr2.getSnapshot().lifetime.impressionsCompleted).toBe(2);
    expect(mgr2.getSnapshot().lifetime.estimatedRevenueUsd).toBeCloseTo(0.036, 6);

    // Corrupt storage recovers gracefully
    const corruptStorage = createMemoryStorage({ [AD_REVENUE_STORAGE_KEY]: '{not-valid-json' });
    const mgr3 = new AdRevenueManager({ storage: corruptStorage, now: clock.now });
    expect(mgr3.getSnapshot().lifetime.impressionsCompleted).toBe(0);
    expect(mgr3.getSnapshot().lifetime.estimatedRevenueUsd).toBe(0);

    // Throwing storage never crashes
    const brokenStorage: StorageLike = {
      getItem: vi.fn(() => {
        throw new Error('SecurityError');
      }),
      setItem: vi.fn(() => {
        throw new Error('QuotaExceededError');
      }),
    };
    const mgr4 = new AdRevenueManager({ storage: brokenStorage, now: clock.now });
    expect(() => mgr4.recordAdCompleted('double_offline')).not.toThrow();
    expect(mgr4.getSnapshot().todayUtc.impressionsCompleted).toBe(1);
  });

  it('tracks optional A/B sandbox paid events without corrupting core placement counts', () => {
    const clock = createClock('2026-12-25T10:00:00Z');
    const mgr = new AdRevenueManager({ storage: createMemoryStorage(), now: clock.now });

    const ev = mgr.simulateSandboxPaidEvent('mystery_cargo_crate');
    expect(ev.isSandbox).toBe(true);
    expect(ev.placementId).toBe('mystery_cargo_crate');
    expect(ev.revenueUsd).toBeCloseTo(0.018, 6);

    const snap = mgr.getSnapshot();
    expect(snap.todayUtc.estimatedRevenueUsd).toBeCloseTo(0.018, 6);
    expect(snap.todayUtc.weightedEcpmUsd).toBe(0); // safe div-by-zero when core completed is 0
    expect(Number.isFinite(snap.todayUtc.weightedEcpmUsd)).toBe(true);
  });
});
