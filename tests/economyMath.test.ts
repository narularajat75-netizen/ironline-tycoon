import { describe, expect, it } from 'vitest';
import type { ActiveEvent, ManagerDef, RegionDef, SaveStateV1 } from '../src/core/types.ts';
import {
  ECONOMY_CONSTANTS,
  TRAIN_MILESTONE_LEVELS,
  calcBulkCost,
  calcCashForIpoShares,
  calcContractCashReward,
  calcEffectiveDiscount,
  calcLevelMilestoneMultiplier,
  calcMaxAffordable,
  calcOfflineEarnings,
  calcOfflineExtraCapHours,
  calcPendingIpoShares,
  calcPrestigeMultiplier,
  calcRegionModifiers,
  calcSurgeChanceBonus,
  calcTotalCashPerSec,
  calcTrackIncomePerTrip,
  calcTrackSpeed,
  calcTrainsForLevel,
  calcUpgradeQuote,
  formatMoney,
} from '../src/economy/math.ts';

function naiveBulkSum(
  baseCost: number,
  growth: number,
  currentLevel: number,
  count: number,
  discountPct: number,
): number {
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    sum += baseCost * (1 - discountPct) * Math.pow(growth, currentLevel + i);
  }
  return Math.ceil(sum - 1e-9);
}

function makeMockRegion(): RegionDef {
  return {
    id: 'oakridge',
    index: 0,
    name: 'Oakridge Valley',
    subtitle: 'Timber & Coal Line',
    locoClass: 'steam',
    unlockCost: 0,
    baseIncomeMultiplier: 1,
    cargoName: 'Timber',
    cargoIcon: 'log',
    palette: {
      skyTop: '#1',
      skyBottom: '#2',
      horizon: '#3',
      groundPrimary: '#4',
      groundSecondary: '#5',
      accent: '#6',
      railGlow: '#7',
    },
    tracks: [
      {
        id: 'oak_1',
        regionId: 'oakridge',
        slotIndex: 0,
        name: 'Pine Run',
        locoClass: 'steam',
        locoName: 'Iron Puff',
        baseCost: 15,
        costGrowth: 1.12,
        baseIncomePerTrip: 4,
        baseSpeed: 0.4,
        baseCapacity: 10,
        unlockCost: 0,
      },
    ],
    factories: [
      {
        id: 'oak_mill',
        regionId: 'oakridge',
        name: 'Sawmill',
        cargoType: 'Timber',
        baseCost: 200,
        costGrowth: 1.25,
        baseBonusPct: 0.25,
        unlockCost: 100,
      },
    ],
  };
}

function makeMockManagers(): ManagerDef[] {
  return [
    {
      id: 'm_auto',
      name: 'Ada',
      title: 'Dispatcher',
      regionId: 'oakridge',
      role: 'auto_dispatch',
      bonusPerRank: 1,
      hireCost: 500,
      maxRank: 1,
      avatarColor: '#fff',
      initials: 'AD',
    },
    {
      id: 'm_val',
      name: 'Ben',
      title: 'Broker',
      regionId: 'oakridge',
      role: 'cargo_value',
      bonusPerRank: 0.3,
      hireCost: 1000,
      maxRank: 5,
      avatarColor: '#fff',
      initials: 'BN',
    },
    {
      id: 'm_spd',
      name: 'Clara',
      title: 'Engineer',
      regionId: 'global',
      role: 'speed_boost',
      bonusPerRank: 0.15,
      hireCost: 2000,
      maxRank: 5,
      avatarColor: '#fff',
      initials: 'CL',
    },
    {
      id: 'm_disc',
      name: 'Devon',
      title: 'Buyer',
      regionId: 'global',
      role: 'upgrade_discount',
      bonusPerRank: 0.05,
      hireCost: 3000,
      maxRank: 5,
      avatarColor: '#fff',
      initials: 'DV',
    },
    {
      id: 'm_off',
      name: 'Elena',
      title: 'Night Lead',
      regionId: 'global',
      role: 'offline_cap',
      bonusPerRank: 2,
      hireCost: 4000,
      maxRank: 5,
      avatarColor: '#fff',
      initials: 'EL',
    },
    {
      id: 'm_srg',
      name: 'Felix',
      title: 'Speculator',
      regionId: 'global',
      role: 'surge_chance',
      bonusPerRank: 0.04,
      hireCost: 5000,
      maxRank: 5,
      avatarColor: '#fff',
      initials: 'FX',
    },
  ];
}

function makeMockState(overrides: Partial<SaveStateV1> = {}): SaveStateV1 {
  return {
    schemaVersion: 1,
    playerId: 'test',
    revision: 1,
    lastSavedAt: 0,
    lastMonotonicMark: 0,
    cash: 0,
    lifetimeCash: 0,
    runCash: 0,
    gems: 0,
    prestigeShares: 0,
    ipoCount: 0,
    activeRegionId: 'oakridge',
    unlockedRegions: ['oakridge'],
    tracks: {
      oak_1: { level: 1, unlocked: true, trainCount: 1, dispatchCooldown: 0, autoDispatch: false },
    },
    factories: {
      oak_mill: { level: 0, unlocked: false },
    },
    managers: {},
    contracts: [],
    dailyStreak: { currentDay: 1, lastClaimDate: '2026-12-25', claimedDays: [] },
    entitlements: { vipActive: false, noAds: false, starterPackOwned: false },
    activeBoostSec: 0,
    stats: {
      totalDeliveries: 0,
      totalTaps: 0,
      totalUpgrades: 0,
      totalPlaySec: 0,
      bestCashPerSec: 0,
    },
    settings: { sfxEnabled: true, musicEnabled: true, hapticsEnabled: true, lowPowerMode: false },
    checksum: '',
    ...overrides,
  };
}

describe('formatMoney', () => {
  it('formats zero, small integers, decimals, and negatives', () => {
    expect(formatMoney(0)).toBe('$0');
    expect(formatMoney(-0)).toBe('$0');
    expect(formatMoney(42)).toBe('$42');
    expect(formatMoney(12.5)).toBe('$12.50');
    expect(formatMoney(999)).toBe('$999');
    expect(formatMoney(-1250)).toBe('-$1.25K');
  });

  it('formats compact suffixes K through Oc cleanly', () => {
    expect(formatMoney(1e3)).toBe('$1.00K');
    expect(formatMoney(12.34e6)).toBe('$12.34M');
    expect(formatMoney(456.7e9)).toBe('$456.7B');
    expect(formatMoney(3.5e12)).toBe('$3.50T');
    expect(formatMoney(7.89e15)).toBe('$7.89Qa');
    expect(formatMoney(2.1e18)).toBe('$2.10Qi');
    expect(formatMoney(9.5e21)).toBe('$9.50Sx');
    expect(formatMoney(4.2e24)).toBe('$4.20Sp');
    expect(formatMoney(8.88e27)).toBe('$8.88Oc');
  });

  it('rolls over boundary values cleanly and uses scientific >= 1e30', () => {
    expect(formatMoney(999_999.9)).toBe('$1.00M');
    expect(formatMoney(999.999e27)).toBe('$1.00e30');
    expect(formatMoney(1e30)).toBe('$1.00e30');
    expect(formatMoney(2.45e42)).toBe('$2.45e42');
  });

  it('handles NaN and Infinity safely', () => {
    expect(formatMoney(Number.NaN)).toBe('$0');
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe('∞');
    expect(formatMoney(Number.NEGATIVE_INFINITY)).toBe('-∞');
  });
});

describe('calcBulkCost (O(1) geometric series)', () => {
  it('matches iterative geometric sum for x1, x10, x100 across growth rates', () => {
    for (const g of [1.07, 1.12, 1.15, 1.25]) {
      for (const n of [1, 10, 100]) {
        for (const lvl of [0, 5, 25]) {
          expect(calcBulkCost(100, g, lvl, n, 0)).toBe(naiveBulkSum(100, g, lvl, n, 0));
          expect(calcBulkCost(100, g, lvl, n, 0.25)).toBe(naiveBulkSum(100, g, lvl, n, 0.25));
        }
      }
    }
  });

  it('handles growth === 1 and invalid growth rates without NaN/div-by-zero', () => {
    expect(calcBulkCost(50, 1, 10, 5, 0)).toBe(250);
    expect(calcBulkCost(50, 0, 10, 5, 0)).toBe(250);
    expect(calcBulkCost(50, -2, 10, 5, 0)).toBe(250);
    expect(calcBulkCost(50, Number.NaN, 10, 5, 0)).toBe(250);
  });

  it('clamps discountPct to prevent free or negative upgrades', () => {
    const cappedCost = calcBulkCost(100, 1.15, 0, 10, ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT);
    expect(calcBulkCost(100, 1.15, 0, 10, 0.99)).toBe(cappedCost);
    expect(calcBulkCost(100, 1.15, 0, 10, 5)).toBe(cappedCost);
    expect(calcBulkCost(100, 1.15, 0, 10, -0.5)).toBe(calcBulkCost(100, 1.15, 0, 10, 0));
  });

  it('guards NaN, Infinity, zero, negative count, and massive level overflow', () => {
    expect(calcBulkCost(100, 1.15, 0, 0, 0)).toBe(0);
    expect(calcBulkCost(100, 1.15, 0, -5, 0)).toBe(0);
    expect(calcBulkCost(-100, 1.15, 0, 5, 0)).toBe(0);
    expect(calcBulkCost(Number.NaN, 1.15, 0, 5, 0)).toBe(0);
    const huge = calcBulkCost(100, 1.15, 10_000, 100, 0);
    expect(Number.isFinite(huge)).toBe(true);
    expect(huge).toBe(Number.MAX_VALUE);
  });
});

describe('calcMaxAffordable & calcUpgradeQuote', () => {
  it('returns exact maximal count matching calcBulkCost boundary', () => {
    const cases = [
      { base: 15, g: 1.12, lvl: 0, cash: 500, disc: 0 },
      { base: 100, g: 1.15, lvl: 12, cash: 25_000, disc: 0.3 },
      { base: 50, g: 1.0, lvl: 3, cash: 500, disc: 0 },
      { base: 20, g: 1.07, lvl: 50, cash: 1e9, disc: 0.4 },
      { base: 10, g: 1.15, lvl: 0, cash: 1e250, disc: 0 },
      { base: 10, g: 1.15, lvl: 0, cash: 1e308, disc: 0 },
    ];

    for (const c of cases) {
      const res = calcMaxAffordable(c.base, c.g, c.lvl, c.cash, c.disc);
      expect(Number.isFinite(res.count)).toBe(true);
      expect(Number.isFinite(res.totalCost)).toBe(true);
      expect(res.totalCost).toBeLessThanOrEqual(c.cash);
      expect(res.totalCost).toBe(calcBulkCost(c.base, c.g, c.lvl, res.count, c.disc));
      if (res.count < ECONOMY_CONSTANTS.MAX_BULK_COUNT) {
        const nextCost = calcBulkCost(c.base, c.g, c.lvl, res.count + 1, c.disc);
        expect(nextCost).toBeGreaterThan(c.cash);
      }
    }
  });

  it('guards negative, zero, NaN, and Infinity cash', () => {
    expect(calcMaxAffordable(100, 1.15, 0, -50, 0)).toEqual({ count: 0, totalCost: 0 });
    expect(calcMaxAffordable(100, 1.15, 0, 0, 0)).toEqual({ count: 0, totalCost: 0 });
    expect(calcMaxAffordable(100, 1.15, 0, Number.NaN, 0)).toEqual({ count: 0, totalCost: 0 });
    expect(calcMaxAffordable(100, 1.15, 0, Number.POSITIVE_INFINITY, 0)).toEqual({
      count: 0,
      totalCost: 0,
    });
  });

  it('calcUpgradeQuote handles x1/x10/x100/MAX and never shows $0 when unaffordable', () => {
    const q10 = calcUpgradeQuote(100, 1.15, 0, 3000, 10, 0);
    expect(q10.affordable).toBe(true);
    expect(q10.count).toBe(10);

    const q100 = calcUpgradeQuote(100, 1.15, 0, 3000, 100, 0);
    expect(q100.affordable).toBe(false);
    expect(q100.count).toBe(100);

    const qMaxAff = calcUpgradeQuote(100, 1.15, 0, 3000, 'MAX', 0);
    expect(qMaxAff.affordable).toBe(true);
    expect(qMaxAff.count).toBeGreaterThan(10);

    const qMaxUn = calcUpgradeQuote(100, 1.15, 0, 10, 'MAX', 0);
    expect(qMaxUn.affordable).toBe(false);
    expect(qMaxUn.count).toBe(1);
    expect(qMaxUn.totalCost).toBe(100);
  });
});

describe('calcTrainsForLevel', () => {
  it('hits exact visible train milestones and caps at 25', () => {
    expect(calcTrainsForLevel(-5)).toBe(1);
    expect(calcTrainsForLevel(0)).toBe(1);
    expect(calcTrainsForLevel(1)).toBe(1);
    expect(calcTrainsForLevel(4)).toBe(1);
    expect(calcTrainsForLevel(5)).toBe(2);
    expect(calcTrainsForLevel(10)).toBe(3);
    expect(calcTrainsForLevel(20)).toBe(4);
    expect(calcTrainsForLevel(35)).toBe(5);
    expect(calcTrainsForLevel(50)).toBe(6);
    expect(calcTrainsForLevel(75)).toBe(7);
    expect(calcTrainsForLevel(100)).toBe(8);
    expect(calcTrainsForLevel(750)).toBe(25);
    expect(calcTrainsForLevel(9999)).toBe(25);
    expect(TRAIN_MILESTONE_LEVELS).toHaveLength(25);
  });
});

describe('income & speed scaling', () => {
  it('computes track income with milestones, fleet, surge, dip, boost, and VIP', () => {
    const base = calcTrackIncomePerTrip(4, 1, 1, 1, 0, 0, 0, 1, 1, false);
    expect(base).toBe(4);

    const surged = calcTrackIncomePerTrip(4, 1, 1, 1, 0, 0, 0, 3, 2, true);
    expect(surged).toBeCloseTo(4 * 3 * 2 * ECONOMY_CONSTANTS.VIP_INCOME_MULT, 6);

    const dipped = calcTrackIncomePerTrip(4, 1, 1, 1, 0, 0, 0, 0.65, 1, false);
    expect(dipped).toBeCloseTo(4 * 0.65, 6);

    expect(calcLevelMilestoneMultiplier(24)).toBe(1);
    expect(calcLevelMilestoneMultiplier(25)).toBe(1.5);
    expect(calcLevelMilestoneMultiplier(50)).toBe(2);
    expect(calcLevelMilestoneMultiplier(100)).toBe(3);
  });

  it('guards NaN/Infinity/negative inputs in income and caps track speed', () => {
    expect(calcTrackIncomePerTrip(4, 0, 1, 1, 0, 0, 0, 1, 1, false)).toBe(0);
    expect(calcTrackIncomePerTrip(Number.NaN, 1, 1, 1, 0, 0, 0, 1, 1, false)).toBe(0);
    expect(
      Number.isFinite(calcTrackIncomePerTrip(4, 1, 2, 1, 0, 0, 0, Number.NaN, Number.NaN, false)),
    ).toBe(true);

    const s1 = calcTrackSpeed(0.4, 1, 0, false);
    const s50 = calcTrackSpeed(0.4, 50, 0, false);
    const sOver = calcTrackSpeed(0.4, 50, 0, true);
    expect(s50).toBeGreaterThan(s1);
    expect(sOver).toBeCloseTo(s50 * ECONOMY_CONSTANTS.OVERDRIVE_SPEED_MULT, 6);
    expect(calcTrackSpeed(2.0, 500, 10, true)).toBe(ECONOMY_CONSTANTS.MAX_TRACK_SPEED);
    expect(calcTrackSpeed(Number.NaN, 10, 0, false)).toBe(0);
  });

  it('ensures zero dead-zones in the first 5 minutes for Oakridge Track 1', () => {
    const startCps =
      calcTrackIncomePerTrip(4, 1, 1, 1, 0, 0, 0, 1, 1, false) * calcTrackSpeed(0.4, 1, 0, false);
    const firstUpgradeCost = calcBulkCost(15, 1.12, 1, 1, 0);
    // Affordable within ~11s even with 0 starting cash, and immediately with $20 starter cash
    expect(firstUpgradeCost / startCps).toBeLessThan(12);

    const lv5Cost = calcBulkCost(15, 1.12, 1, 4, 0);
    const lv5Cps =
      calcTrackIncomePerTrip(4, 5, calcTrainsForLevel(5), 1, 0, 0, 0, 1, 1, false) *
      calcTrackSpeed(0.4, 5, 0, false);
    expect(lv5Cost).toBeLessThan(100);
    expect(lv5Cps).toBeGreaterThan(startCps * 10);
  });
});

describe('prestige / IPO math', () => {
  it('computes multiplicative prestige bonus with soft milestones', () => {
    expect(calcPrestigeMultiplier(0)).toBe(1);
    expect(calcPrestigeMultiplier(1)).toBeCloseTo(1.1, 6);
    expect(calcPrestigeMultiplier(9)).toBeCloseTo(1.9, 6);
    expect(calcPrestigeMultiplier(10)).toBeCloseTo(2.0 * 1.1, 6);
    expect(calcPrestigeMultiplier(50)).toBeCloseTo(6.0 * 1.25, 6);
    expect(calcPrestigeMultiplier(100)).toBeCloseTo(11.0 * 1.5, 6);
    expect(calcPrestigeMultiplier(1000)).toBeCloseTo(101.0 * 2.5, 6);
    expect(calcPrestigeMultiplier(-5)).toBe(1);
    expect(calcPrestigeMultiplier(Number.NaN)).toBe(1);
  });

  it('computes pending IPO shares and inverse runCash threshold cleanly', () => {
    expect(calcPendingIpoShares(0, 0)).toBe(0);
    expect(calcPendingIpoShares(999_999, 0)).toBe(0);
    expect(calcPendingIpoShares(1_000_000, 0)).toBe(1);
    expect(calcPendingIpoShares(9_000_000, 5)).toBe(3);
    expect(calcPendingIpoShares(-1_000_000, 0)).toBe(0);
    expect(calcPendingIpoShares(Number.NaN, 0)).toBe(0);
    expect(calcPendingIpoShares(1_000_000, Number.MAX_SAFE_INTEGER)).toBe(0);
    expect(calcCashForIpoShares(10)).toBe(100_000_000);
  });
});

describe('calcOfflineEarnings', () => {
  it('enforces 8h free cap, 24h VIP cap, extra cap hours, and 0.75 efficiency', () => {
    const freeShort = calcOfflineEarnings(100, 3600, false, 0);
    expect(freeShort).toEqual({
      cappedSec: 3600,
      maxCapSec: 8 * 3600,
      earned: 100 * 3600 * 0.75,
      wasCapped: false,
    });

    const freeCapped = calcOfflineEarnings(100, 20 * 3600, false, 0);
    expect(freeCapped.cappedSec).toBe(8 * 3600);
    expect(freeCapped.wasCapped).toBe(true);
    expect(freeCapped.earned).toBe(100 * 8 * 3600 * 0.75);

    const vipCap = calcOfflineEarnings(100, 30 * 3600, true, 4);
    expect(vipCap.maxCapSec).toBe(28 * 3600);
    expect(vipCap.cappedSec).toBe(28 * 3600);
    expect(vipCap.wasCapped).toBe(true);
  });

  it('blocks clock-rollback and non-finite exploit inputs', () => {
    expect(calcOfflineEarnings(100, -5000, false, 0)).toEqual({
      cappedSec: 0,
      maxCapSec: 8 * 3600,
      earned: 0,
      wasCapped: false,
    });
    expect(calcOfflineEarnings(100, Number.POSITIVE_INFINITY, true, 0).earned).toBe(0);
    expect(calcOfflineEarnings(100, Number.NaN, true, 0).earned).toBe(0);
    expect(calcOfflineEarnings(100, 1000, false, 999).maxCapSec).toBe((8 + 48) * 3600);
  });
});

describe('pure region & manager aggregation helpers', () => {
  it('aggregates factory, manager, event, and contract helpers accurately', () => {
    const region = makeMockRegion();
    const managers = makeMockManagers();
    const dipEvent: ActiveEvent = {
      type: 'dip',
      label: 'Market Dip',
      incomeMultiplier: 0.65,
      upgradeDiscount: 0.35,
      remainingSec: 30,
      durationSec: 40,
    };
    const state = makeMockState({
      factories: { oak_mill: { level: 2, unlocked: true } },
      managers: { m_auto: 1, m_val: 2, m_spd: 1, m_disc: 3, m_off: 2, m_srg: 3 },
      tracks: {
        oak_1: { level: 5, unlocked: true, trainCount: 2, dispatchCooldown: 0, autoDispatch: true },
      },
    });

    const mods = calcRegionModifiers(region, managers, state, dipEvent);
    expect(mods.hasAutoDispatch).toBe(true);
    expect(mods.factoryBonusPct).toBeCloseTo(0.5, 6);
    expect(mods.managerValuePct).toBeCloseTo(0.6, 6);
    expect(mods.managerSpeedPct).toBeCloseTo(0.15, 6);
    expect(mods.upgradeDiscountPct).toBeCloseTo(0.5, 6);

    expect(calcEffectiveDiscount('oakridge', managers, state, dipEvent)).toBeCloseTo(0.5, 6);
    expect(calcOfflineExtraCapHours(managers, state)).toBe(4);
    expect(calcSurgeChanceBonus(managers, state)).toBeCloseTo(0.12, 6);
    expect(calcTotalCashPerSec(state, [region], managers, dipEvent)).toBeGreaterThan(0);
    expect(calcContractCashReward(0, 10)).toBe(ECONOMY_CONSTANTS.DEFAULT_CONTRACT_FLOOR);
    expect(calcContractCashReward(500, 10)).toBe(5000);
  });
});
