import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveStateV1 } from '../src/core/types.ts';
import {
  SAVE_STORAGE_KEY,
  createDefaultSave,
  loadSave,
  persistSave,
  resetSave,
} from '../src/core/SaveStore.ts';
import {
  CONTRACTS,
  DAILY_REWARDS,
  MANAGERS,
  PRESTIGE_THRESHOLD,
  REGIONS,
  REGION_MAP,
} from '../src/data/gameData.ts';
import {
  ECONOMY_CONSTANTS,
  calcBulkCost,
  calcOfflineEarnings,
  calcOfflineExtraCapHours,
  calcPendingIpoShares,
  calcPrestigeMultiplier,
  calcTotalCashPerSec,
  calcTrainsForLevel,
  calcUpgradeQuote,
  formatMoney,
} from '../src/economy/math.ts';
import { GameEngine, MAX_TRAINS } from '../src/game/GameEngine.ts';
import {
  DEFAULT_SHARD_COUNT,
  EdgeSyncClient,
  computeBackoffDelayMs,
  computeSaveChecksum,
  computeShardId,
  fnv1a32,
  mergeSavesCRDT,
} from '../src/sync/EdgeSyncClient.ts';

// ---------------------------------------------------------------------------
// In-Memory Storage Mock & Helpers
// ---------------------------------------------------------------------------

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function assertNoNaNOrInfiniteNumbers(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `Non-finite number at ${path}: ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoNaNOrInfiniteNumbers(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      assertNoNaNOrInfiniteNumbers(nested, `${path}.${key}`);
    }
  }
}

function cloneSave(save: SaveStateV1): SaveStateV1 {
  return JSON.parse(JSON.stringify(save)) as SaveStateV1;
}

function writeRawSave(raw: SaveStateV1): void {
  localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(raw));
}

const BASE_NOW = Date.UTC(2026, 5, 15, 12, 0, 0); // 2026-06-15T12:00:00Z
const HOUR_MS = 3_600 * 1000;

let mockStorage: Storage;

beforeEach(() => {
  mockStorage = createMockStorage();
  vi.stubGlobal('localStorage', mockStorage);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 1. Default Save Invariants
// ---------------------------------------------------------------------------

describe('1. Default Save Invariants (SaveStore)', () => {
  it('initializes starter save with only oak_t0 unlocked, 1 train, starter cash, valid checksum, and zero NaN', () => {
    const save = createDefaultSave(BASE_NOW);

    expect(save.schemaVersion).toBe(1);
    expect(save.playerId.length).toBeGreaterThan(0);
    expect(save.revision).toBe(1);
    expect(save.lastSavedAt).toBe(BASE_NOW);
    expect(save.lastMonotonicMark).toBe(BASE_NOW);

    expect(save.cash).toBe(25);
    expect(save.lifetimeCash).toBe(25);
    expect(save.runCash).toBe(25);
    expect(save.gems).toBe(50);
    expect(save.prestigeShares).toBe(0);
    expect(save.ipoCount).toBe(0);

    expect(save.activeRegionId).toBe('oakridge');
    expect(save.unlockedRegions).toEqual(['oakridge']);

    // Verify only oak_t0 is unlocked with level 1 and 1 train
    const trackEntries = Object.entries(save.tracks);
    expect(trackEntries.length).toBe(16);
    const unlockedTracks = trackEntries.filter(([, ts]) => ts.unlocked);
    expect(unlockedTracks.map(([id]) => id)).toEqual(['oak_t0']);
    expect(save.tracks.oak_t0).toMatchObject({
      level: 1,
      unlocked: true,
      trainCount: 1,
      autoDispatch: true,
    });
    for (const [id, ts] of trackEntries) {
      if (id !== 'oak_t0') {
        expect(ts.level).toBe(0);
        expect(ts.trainCount).toBe(0);
        expect(ts.unlocked).toBe(false);
      }
    }

    // All factories locked at level 0
    for (const fs of Object.values(save.factories)) {
      expect(fs.unlocked).toBe(false);
      expect(fs.level).toBe(0);
    }

    // All managers un-hired
    for (const rank of Object.values(save.managers)) {
      expect(rank).toBe(0);
    }

    // Contracts and daily streak initialized
    expect(save.contracts.length).toBe(CONTRACTS.length);
    expect(save.contracts.every((c) => !c.claimed)).toBe(true);
    expect(save.dailyStreak).toEqual({
      currentDay: 1,
      lastClaimDate: '',
      claimedDays: [],
    });
    expect(save.entitlements).toEqual({
      vipActive: false,
      noAds: false,
      starterPackOwned: false,
    });

    // Checksum matches canonical FNV-1a digest
    expect(save.checksum).toMatch(/^[0-9a-f]{8}$/);
    expect(save.checksum).toBe(computeSaveChecksum(save));

    // Zero NaN or Infinity anywhere in the save object
    assertNoNaNOrInfiniteNumbers(save);
  });

  it('returns pristine save when localStorage is empty and round-trips persist/load/reset cleanly', () => {
    const emptyLoad = loadSave(BASE_NOW);
    expect(emptyLoad.tampered).toBe(false);
    expect(emptyLoad.clockRollback).toBe(false);
    expect(emptyLoad.offlineElapsedSec).toBe(0);
    expect(emptyLoad.state.cash).toBe(25);

    const save = emptyLoad.state;
    save.cash = 12_345;
    save.lifetimeCash = 12_345;
    save.runCash = 12_345;
    persistSave(save, BASE_NOW + 60_000);

    const reloaded = loadSave(BASE_NOW + 120_000);
    expect(reloaded.tampered).toBe(false);
    expect(reloaded.clockRollback).toBe(false);
    expect(reloaded.offlineElapsedSec).toBeCloseTo(60, 5);
    expect(reloaded.state.cash).toBe(12_345);
    expect(reloaded.state.revision).toBe(2);
    expect(reloaded.state.checksum).toBe(computeSaveChecksum(reloaded.state));

    const reset = resetSave(BASE_NOW + 180_000);
    expect(reset.cash).toBe(25);
    expect(reset.revision).toBe(2);
    expect(reset.checksum).toBe(computeSaveChecksum(reset));
  });

  it('never throws when localStorage throws QuotaExceededError or SecurityError', () => {
    const throwingStorage: Storage = {
      length: 0,
      clear: () => {
        throw new Error('SecurityError');
      },
      getItem: () => {
        throw new Error('SecurityError');
      },
      key: () => null,
      removeItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    vi.stubGlobal('localStorage', throwingStorage);

    expect(() => {
      const loaded = loadSave(BASE_NOW);
      persistSave(loaded.state, BASE_NOW + 5000);
      resetSave(BASE_NOW + 10000);
    }).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 2. Tamper Detection & Anti-Cheat
// ---------------------------------------------------------------------------

describe('2. Save Checksum Tamper Detection (SaveStore)', () => {
  it('flags tampered: true when cash is altered in localStorage without updating checksum', () => {
    const save = createDefaultSave(BASE_NOW);
    persistSave(save, BASE_NOW);

    const stored = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as SaveStateV1;
    stored.cash = 999_999_999;
    writeRawSave(stored);

    const loaded = loadSave(BASE_NOW + 10 * 60 * 1000);
    expect(loaded.tampered).toBe(true);
    expect(loaded.offlineElapsedSec).toBe(0);
    expect(loaded.clockRollback).toBe(false);
    // Reverts safely to pristine starter balance
    expect(loaded.state.cash).toBe(25);
    expect(loaded.state.checksum).toBe(computeSaveChecksum(loaded.state));
  });

  it('detects tampering of gems, prestigeShares, entitlements, and missing/invalid checksum', () => {
    const mutations: Array<(s: SaveStateV1) => void> = [
      (s) => {
        s.gems = 999_999;
      },
      (s) => {
        s.prestigeShares = 50_000;
      },
      (s) => {
        s.entitlements.vipActive = true;
      },
      (s) => {
        s.entitlements.noAds = true;
      },
      (s) => {
        s.checksum = '';
      },
      (s) => {
        s.checksum = 'deadbeef';
      },
    ];

    for (const mutate of mutations) {
      const save = createDefaultSave(BASE_NOW);
      persistSave(save, BASE_NOW);
      const parsed = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as SaveStateV1;
      mutate(parsed);
      writeRawSave(parsed);

      const loaded = loadSave(BASE_NOW + 60_000);
      expect(loaded.tampered).toBe(true);
      expect(loaded.state.cash).toBe(25);
      expect(loaded.state.entitlements.vipActive).toBe(false);
    }
  });

  it('flags tampered: true for malformed JSON or non-object payloads without throwing', () => {
    const badPayloads = ['{corrupt-json', '42', '"hello"', '[]', 'null', 'true'];
    for (const payload of badPayloads) {
      localStorage.setItem(SAVE_STORAGE_KEY, payload);
      const loaded = loadSave(BASE_NOW);
      expect(loaded.tampered).toBe(true);
      expect(loaded.state.cash).toBe(25);
      expect(loaded.state.tracks.oak_t0.unlocked).toBe(true);
    }
  });

  it('blocks schemaVersion bypass tampering in SaveStore (QA-SEC-01 fixed)', () => {
    const save = createDefaultSave(BASE_NOW);
    persistSave(save, BASE_NOW);
    const parsed = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as Record<string, unknown>;
    // Attacker mutates schemaVersion away from 1 AND alters cash without updating checksum
    parsed.schemaVersion = 2;
    parsed.cash = 500_000_000;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(parsed));

    const loaded = loadSave(BASE_NOW + 60_000);
    expect(loaded.tampered).toBe(true);
    expect(loaded.offlineElapsedSec).toBe(0);
    expect(loaded.state.cash).toBe(25);
  });

  it('detects tampering of tracks/managers/factories fields in computeSaveChecksum (QA-SEC-02 fixed)', () => {
    const save = createDefaultSave(BASE_NOW);
    persistSave(save, BASE_NOW);
    const parsed = JSON.parse(localStorage.getItem(SAVE_STORAGE_KEY)!) as SaveStateV1;
    parsed.tracks.oak_t0.level = 500;
    parsed.managers.mgr_clara = 5;
    writeRawSave(parsed);

    const loaded = loadSave(BASE_NOW + 60_000);
    expect(loaded.tampered).toBe(true);
    expect(loaded.state.tracks.oak_t0.level).toBe(1);
    expect(loaded.state.managers.mgr_clara ?? 0).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 3. Clock-Rollback / Time-Travel Exploit Blocking
// ---------------------------------------------------------------------------

describe('3. Clock-Rollback Exploit Blocking (lastMonotonicMark)', () => {
  it('blocks backward clock jump and preserves high-water mark', () => {
    const futureTime = BASE_NOW + 5 * HOUR_MS;
    const save = createDefaultSave(BASE_NOW);
    save.cash = 50_000;
    save.lifetimeCash = 50_000;
    save.runCash = 50_000;
    persistSave(save, futureTime);

    // Attacker sets device clock backward by 4 hours
    const rolledBackNow = BASE_NOW + 1 * HOUR_MS;
    const loaded = loadSave(rolledBackNow);

    expect(loaded.clockRollback).toBe(true);
    expect(loaded.tampered).toBe(false);
    expect(loaded.offlineElapsedSec).toBe(0);
    expect(loaded.state.lastMonotonicMark).toBe(futureTime);
    expect(loaded.state.checksum).toBe(computeSaveChecksum(loaded.state));

    // Even if saved after rollback and clock moves slightly forward (still < futureTime)
    persistSave(loaded.state, rolledBackNow + 1800_000);
    const retry = loadSave(rolledBackNow + 3600_000);
    expect(retry.clockRollback).toBe(true);
    expect(retry.offlineElapsedSec).toBe(0);
    expect(retry.state.lastMonotonicMark).toBe(futureTime);
  });

  it('prevents GameEngine from awarding offline cash on clock rollback', () => {
    const futureTime = BASE_NOW + 6 * HOUR_MS;
    const save = createDefaultSave(BASE_NOW);
    save.cash = 10_000;
    save.lifetimeCash = 10_000;
    save.runCash = 10_000;
    save.tracks.oak_t0.level = 20;
    save.tracks.oak_t0.trainCount = calcTrainsForLevel(20);
    persistSave(save, futureTime);

    const engine = new GameEngine({ now: () => BASE_NOW + 10_000 });
    expect(engine.getPendingOffline()).toBeNull();
    expect(engine.getState().cash).toBe(10_000);
    expect(engine.claimOfflineEarnings(false)).toEqual({ ok: false, payout: 0 });
    engine.destroy();
  });

  it('blocks negative, NaN, and Infinity elapsed seconds in calcOfflineEarnings', () => {
    expect(calcOfflineEarnings(1000, -3600, false, 0)).toEqual({
      cappedSec: 0,
      maxCapSec: 8 * 3600,
      earned: 0,
      wasCapped: false,
    });
    expect(calcOfflineEarnings(1000, Number.NaN, true, 0).earned).toBe(0);
    expect(calcOfflineEarnings(1000, Number.POSITIVE_INFINITY, true, 0).earned).toBe(0);
    expect(calcOfflineEarnings(Number.NaN, 3600, true, 0).earned).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 4. Offline Earnings Cap Verification (8h Free / 24h VIP + Manager Extra Hours)
// ---------------------------------------------------------------------------

describe('4. Offline Earnings Cap Verification (8h Free vs 24h VIP + Manager)', () => {
  it('enforces exact 8h free cap and 24h VIP cap with 75% efficiency', () => {
    const cps = 100;
    const freeRes = calcOfflineEarnings(cps, 12 * 3600, false, 0);
    expect(freeRes.maxCapSec).toBe(8 * 3600);
    expect(freeRes.cappedSec).toBe(8 * 3600);
    expect(freeRes.wasCapped).toBe(true);
    expect(freeRes.earned).toBeCloseTo(cps * 8 * 3600 * ECONOMY_CONSTANTS.OFFLINE_EFFICIENCY, 6);

    const vipRes = calcOfflineEarnings(cps, 36 * 3600, true, 0);
    expect(vipRes.maxCapSec).toBe(24 * 3600);
    expect(vipRes.cappedSec).toBe(24 * 3600);
    expect(vipRes.wasCapped).toBe(true);
    expect(vipRes.earned).toBeCloseTo(cps * 24 * 3600 * ECONOMY_CONSTANTS.OFFLINE_EFFICIENCY, 6);

    const underCap = calcOfflineEarnings(cps, 2 * 3600, false, 0);
    expect(underCap.wasCapped).toBe(false);
    expect(underCap.cappedSec).toBe(2 * 3600);
    expect(underCap.earned).toBeCloseTo(cps * 2 * 3600 * ECONOMY_CONSTANTS.OFFLINE_EFFICIENCY, 6);
  });

  it('adds manager offline_cap extra hours and clamps to MAX_OFFLINE_EXTRA_CAP_HOURS', () => {
    const save = createDefaultSave(BASE_NOW);
    save.managers.mgr_omar = 6; // maxRank 6 * 0.5 = 3.0 extra hours
    const extraHours = calcOfflineExtraCapHours(MANAGERS, save);
    expect(extraHours).toBeCloseTo(3.0, 6);

    const capped = calcOfflineEarnings(50, 30 * 3600, true, extraHours);
    expect(capped.maxCapSec).toBeCloseTo((24 + 3.0) * 3600, 6);
    expect(capped.cappedSec).toBeCloseTo((24 + 3.0) * 3600, 6);
    expect(capped.wasCapped).toBe(true);

    // Extreme clamping test
    const clampedHigh = calcOfflineEarnings(10, 100 * 3600, true, 999);
    expect(clampedHigh.maxCapSec).toBe(
      (ECONOMY_CONSTANTS.VIP_OFFLINE_CAP_HOURS + ECONOMY_CONSTANTS.MAX_OFFLINE_EXTRA_CAP_HOURS) *
        3600,
    );
  });

  it('applies free, VIP, and Omar manager caps end-to-end inside GameEngine', () => {
    // Case A: Free player offline for 20h -> capped at 8h
    const freeSave = createDefaultSave(BASE_NOW);
    freeSave.tracks.oak_t0.level = 15;
    freeSave.tracks.oak_t0.trainCount = calcTrainsForLevel(15);
    persistSave(freeSave, BASE_NOW);

    const freeEngine = new GameEngine({ now: () => BASE_NOW + 20 * HOUR_MS });
    const freePending = freeEngine.getPendingOffline()!;
    expect(freePending).not.toBeNull();
    expect(freePending.maxCapSec).toBe(8 * 3600);
    expect(freePending.cappedSec).toBe(8 * 3600);
    expect(freePending.wasCapped).toBe(true);
    const expectedFreeCps = calcTotalCashPerSec(freeEngine.getState(), REGIONS, MANAGERS, null, false);
    expect(freePending.earned).toBeCloseTo(
      expectedFreeCps * 8 * 3600 * ECONOMY_CONSTANTS.OFFLINE_EFFICIENCY,
      4,
    );
    const freeCashBefore = freeEngine.getState().cash;
    const claimed = freeEngine.claimOfflineEarnings(false);
    expect(claimed.ok).toBe(true);
    expect(freeEngine.getState().cash).toBe(freeCashBefore + Math.round(freePending.earned));
    // Double-claim blocked
    expect(freeEngine.claimOfflineEarnings(true)).toEqual({ ok: false, payout: 0 });
    freeEngine.destroy();

    // Case B: VIP + Omar max rank offline for 40h -> capped at 27h + 2x ad claim
    mockStorage.clear();
    const vipSave = createDefaultSave(BASE_NOW);
    vipSave.entitlements.vipActive = true;
    vipSave.managers.mgr_omar = 6;
    vipSave.tracks.oak_t0.level = 15;
    vipSave.tracks.oak_t0.trainCount = calcTrainsForLevel(15);
    persistSave(vipSave, BASE_NOW);

    const vipEngine = new GameEngine({ now: () => BASE_NOW + 40 * HOUR_MS });
    const vipPending = vipEngine.getPendingOffline()!;
    expect(vipPending).not.toBeNull();
    expect(vipPending.maxCapSec).toBeCloseTo(27 * 3600, 4);
    expect(vipPending.wasCapped).toBe(true);
    const vipCashBefore = vipEngine.getState().cash;
    const doubled = vipEngine.claimOfflineEarnings(true);
    expect(doubled.ok).toBe(true);
    expect(doubled.payout).toBe(Math.round(vipPending.earned * 2));
    expect(vipEngine.getState().cash).toBe(vipCashBefore + doubled.payout);
    vipEngine.destroy();
  });

  it('ignores short absences below 30s modal threshold', () => {
    const save = createDefaultSave(BASE_NOW);
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW + 15_000 });
    expect(engine.getPendingOffline()).toBeNull();
    engine.destroy();
  });
});

// ---------------------------------------------------------------------------
// 5. 100+ Active Train Zero-Leak Stress Test & 1e30+ Stability
// ---------------------------------------------------------------------------

describe('5. 100+ Active Train Zero-Leak Stress Test & 1e30+ Stability', () => {
  it('runs >= 100 active trains for 600 frames (10s) with bounded pool, finite economy, and fast execution', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 1e24;
    save.lifetimeCash = 1e24;
    save.runCash = 1e24;
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({
      now: () => BASE_NOW,
      rng: () => 0.5,
      autoPersistIntervalMs: 999_999,
    });

    // Unlock all 4 regions and all 16 tracks
    expect(engine.unlockRegion('redrock').ok).toBe(true);
    expect(engine.unlockRegion('alpine').ok).toBe(true);
    expect(engine.unlockRegion('neotokyo').ok).toBe(true);

    for (const region of REGIONS) {
      for (const track of region.tracks) {
        expect(engine.unlockTrack(track.id).ok).toBe(true);
      }
    }

    // Upgrade every track by +100 levels so each wants 8+ trains (16 * 8 = 128+)
    engine.setBulkMode(100);
    for (const region of REGIONS) {
      for (const track of region.tracks) {
        expect(engine.upgradeTrack(track.id).ok).toBe(true);
      }
    }

    const poolRef = engine.getTrainPool();
    const initialActiveTrains = engine.getActiveTrainCount();
    expect(initialActiveTrains).toBeGreaterThanOrEqual(100);
    expect(initialActiveTrains).toBeLessThanOrEqual(MAX_TRAINS);
    expect(poolRef.length).toBe(MAX_TRAINS);

    const cashBefore = engine.getState().cash;
    const deliveriesBefore = engine.getState().stats.totalDeliveries;

    const t0 = performance.now();
    for (let frame = 0; frame < 600; frame += 1) {
      engine.stepSimulation(1 / 60);
    }
    const elapsedMs = performance.now() - t0;

    const stateAfter = engine.getState();
    const telemetry = engine.getTelemetry();
    const cpsAfter = engine.getCashPerSec();

    expect(elapsedMs).toBeLessThan(2000);
    expect(engine.getActiveTrainCount()).toBe(initialActiveTrains);
    expect(engine.getActiveTrainCount()).toBeLessThanOrEqual(MAX_TRAINS);
    expect(engine.getTrainPool()).toBe(poolRef);
    expect(engine.getTrainPool().length).toBe(MAX_TRAINS);
    expect(telemetry.activeTrains).toBe(initialActiveTrains);
    expect(telemetry.poolDrops).toBe(0);

    expect(Number.isFinite(stateAfter.cash)).toBe(true);
    expect(stateAfter.cash).toBeGreaterThan(cashBefore);
    expect(Number.isFinite(cpsAfter)).toBe(true);
    expect(cpsAfter).toBeGreaterThan(0);
    expect(stateAfter.stats.totalDeliveries).toBeGreaterThan(deliveriesBefore);

    // Every train slot stays strictly within sane bounds
    for (let i = 0; i < MAX_TRAINS; i += 1) {
      const slot = poolRef[i];
      if (!slot.active) continue;
      expect(slot.progress).toBeGreaterThanOrEqual(0);
      expect(slot.progress).toBeLessThanOrEqual(1);
      expect(slot.direction === 1 || slot.direction === -1).toBe(true);
      expect(Number.isFinite(slot.speed) && slot.speed >= 0).toBe(true);
    }

    assertNoNaNOrInfiniteNumbers(stateAfter);
    engine.destroy();
  });

  it('produces zero NaN/Infinity under 1e30+ late-game numbers, huge dt spikes, and tap overdrive bursts', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 5.5e30;
    save.lifetimeCash = 9.2e31;
    save.runCash = 4.1e30;
    save.prestigeShares = 10_000_000;
    save.entitlements.vipActive = true;
    save.activeBoostSec = 3600;
    save.unlockedRegions = ['oakridge', 'redrock', 'alpine', 'neotokyo'];
    save.activeRegionId = 'neotokyo';
    for (const region of REGIONS) {
      for (const track of region.tracks) {
        save.tracks[track.id] = {
          level: 1000,
          unlocked: true,
          trainCount: ECONOMY_CONSTANTS.MAX_TRAINS_PER_TRACK,
          dispatchCooldown: 0,
          autoDispatch: true,
        };
      }
      for (const factory of region.factories) {
        save.factories[factory.id] = { level: 100, unlocked: true };
      }
    }
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW, rng: () => 0.3 });

    // Trigger overdrive via rapid taps
    for (let i = 0; i < 12; i += 1) {
      engine.handleCanvasTap(180, 200);
    }
    expect(engine.getOverdrive().active).toBe(true);

    // Clamp massive dt spikes (e.g. tab resume after 60s)
    engine.stepSimulation(60);
    engine.stepSimulation(-5);

    expect(Number.isFinite(engine.getState().cash)).toBe(true);
    expect(Number.isFinite(engine.getCashPerSec())).toBe(true);
    expect(formatMoney(engine.getState().cash)).toMatch(/^\$\d+\.\d{2}e\d+$/);
    expect(formatMoney(Number.NaN)).toBe('$0');
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe('∞');

    // Closed-form math check at extreme scale
    const bulkCost = calcBulkCost(210_000_000_000, 1.19, 1000, 100, 0.5);
    const quoteMax = calcUpgradeQuote(210_000_000_000, 1.19, 100, 1e35, 'MAX', 0.25);
    expect(Number.isFinite(bulkCost)).toBe(true);
    expect(Number.isFinite(quoteMax.totalCost)).toBe(true);
    expect(quoteMax.affordable).toBe(true);
    expect(calcPrestigeMultiplier(save.prestigeShares)).toBeGreaterThan(1);

    assertNoNaNOrInfiniteNumbers(engine.getState());
    engine.destroy();
  });
});

// ---------------------------------------------------------------------------
// 6. Bulk Upgrade, Manager, Region Unlock, Contracts, Daily Streak & IPO Prestige
// ---------------------------------------------------------------------------

describe('6. Core Progression Loop & IPO Prestige (GameEngine)', () => {
  it('executes bulk upgrades (x1/x10/x100/MAX) matching closed-form quotes exactly', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 1e10;
    save.lifetimeCash = 1e10;
    save.runCash = 1e10;
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW });

    for (const mode of [1, 10, 100] as const) {
      engine.setBulkMode(mode);
      const quote = engine.getTrackQuote('oak_t0');
      const levelBefore = engine.getState().tracks.oak_t0.level;
      const cashBefore = engine.getState().cash;

      expect(quote.count).toBe(mode);
      expect(quote.affordable).toBe(true);
      expect(engine.upgradeTrack('oak_t0').ok).toBe(true);
      expect(engine.getState().tracks.oak_t0.level).toBe(levelBefore + mode);
      expect(engine.getState().cash).toBeCloseTo(cashBefore - quote.totalCost, 6);
    }

    // Wait: buy MAX on oak_t1 after unlocking
    expect(engine.unlockTrack('oak_t1').ok).toBe(true);
    engine.setBulkMode('MAX');
    const maxQuote = engine.getTrackQuote('oak_t1');
    expect(maxQuote.affordable).toBe(true);
    expect(maxQuote.count).toBeGreaterThan(0);
    const t1CashBefore = engine.getState().cash;
    expect(engine.upgradeTrack('oak_t1').ok).toBe(true);
    expect(engine.getState().tracks.oak_t1.level).toBe(1 + maxQuote.count);
    expect(engine.getState().cash).toBeCloseTo(t1CashBefore - maxQuote.totalCost, 6);

    // Unlock and bulk upgrade factory
    expect(engine.unlockFactory('oak_sawmill').ok).toBe(true);
    engine.setBulkMode(1);
    const fQuote = engine.getFactoryQuote('oak_sawmill');
    if (fQuote.affordable) {
      expect(engine.upgradeFactory('oak_sawmill').ok).toBe(true);
      expect(engine.getState().factories.oak_sawmill.level).toBe(2);
    }

    engine.destroy();
  });

  it('hires auto_dispatch manager, wakes waiting trains, and enforces max rank', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 100_000;
    save.lifetimeCash = 100_000;
    save.runCash = 100_000;
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW });
    // Unlock oak_t1 before hiring Clara -> autoDispatch starts false
    expect(engine.unlockTrack('oak_t1').ok).toBe(true);
    expect(engine.getState().tracks.oak_t1.autoDispatch).toBe(false);

    const claraCost = engine.getManagerCost('mgr_clara');
    const cashBefore = engine.getState().cash;
    expect(engine.hireOrUpgradeManager('mgr_clara').ok).toBe(true);
    expect(engine.getState().cash).toBe(cashBefore - claraCost);
    expect(engine.getState().managers.mgr_clara).toBe(1);
    expect(engine.getState().tracks.oak_t1.autoDispatch).toBe(true);

    // Upgrade Clara to maxRank (5) then verify rejection
    while (engine.getState().managers.mgr_clara < 5) {
      expect(engine.hireOrUpgradeManager('mgr_clara').ok).toBe(true);
    }
    expect(engine.hireOrUpgradeManager('mgr_clara')).toEqual({ ok: false, reason: 'max_rank' });
    engine.destroy();
  });

  it('unlocks Redrock region and auto-unlocks its first track', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 1_000;
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW });
    expect(engine.setActiveRegion('redrock')).toEqual({ ok: false, reason: 'region_locked' });
    expect(engine.unlockRegion('redrock')).toEqual({ ok: false, reason: 'insufficient_cash' });

    engine.getState().cash = REGION_MAP.redrock.unlockCost + 5_000;
    expect(engine.unlockRegion('redrock').ok).toBe(true);
    expect(engine.getState().unlockedRegions).toContain('redrock');
    expect(engine.getState().activeRegionId).toBe('redrock');
    expect(engine.getState().tracks.red_t0.unlocked).toBe(true);
    expect(engine.getState().cash).toBe(5_000);
    engine.destroy();
  });

  it('claims completed contracts, awards cash/gems, rotates to tier+1, and prevents double claims', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 500_000;
    save.lifetimeCash = 500_000;
    save.runCash = 500_000;
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW });
    // Cannot claim incomplete contract
    expect(engine.claimContract('ctr_overdrive_sparks').ok).toBe(false);

    // Complete 40 taps to finish ctr_overdrive_sparks
    for (let i = 0; i < 40; i += 1) {
      engine.handleCanvasTap(100, 100);
    }
    const viewsBefore = engine.getContractViews();
    const readyContract = viewsBefore.find((c) => c.id === 'ctr_overdrive_sparks')!;
    expect(readyContract.ready).toBe(true);

    const gemsBefore = engine.getState().gems;
    const cashBefore = engine.getState().cash;
    const result = engine.claimContract('ctr_overdrive_sparks');

    expect(result.ok).toBe(true);
    expect(result.rewardGems).toBe(readyContract.rewardGems);
    expect(result.rewardCash).toBeGreaterThan(0);
    expect(result.nextContractId).toBe('ctr_overdrive_sparks__t1');
    expect(engine.getState().gems).toBe(gemsBefore + result.rewardGems);
    expect(engine.getState().cash).toBe(cashBefore + result.rewardCash);

    // Double claim rejected
    expect(engine.claimContract('ctr_overdrive_sparks').ok).toBe(false);

    // Rotated tier 1 contract exists with higher target
    const rotated = engine.getContractViews().find((c) => c.id === 'ctr_overdrive_sparks__t1')!;
    expect(rotated).toBeDefined();
    expect(rotated.tier).toBe(1);
    expect(rotated.target).toBeGreaterThan(readyContract.target);
    expect(rotated.claimed).toBe(false);
    engine.destroy();
  });

  it('claims daily streak rewards once per UTC day and wraps after day 7', () => {
    let clockMs = BASE_NOW;
    const save = createDefaultSave(clockMs);
    persistSave(save, clockMs);

    const engine = new GameEngine({ now: () => clockMs });
    expect(engine.canClaimDailyToday()).toBe(true);
    expect(engine.claimDailyReward(2)).toEqual({ ok: false, reason: 'wrong_day' });

    for (let day = 1; day <= 7; day += 1) {
      const gemsBefore = engine.getState().gems;
      expect(engine.claimDailyReward(day).ok).toBe(true);
      expect(engine.getState().gems).toBe(gemsBefore + DAILY_REWARDS[day - 1].gems);
      expect(engine.canClaimDailyToday()).toBe(false);
      // Same-day repeat claim blocked
      expect(engine.claimDailyReward(day === 7 ? 1 : day + 1)).toEqual({
        ok: false,
        reason: 'already_claimed_today',
      });
      clockMs += 24 * HOUR_MS;
    }

    // After day 7 wraps cleanly back to day 1
    expect(engine.getState().dailyStreak.currentDay).toBe(1);
    expect(engine.getState().dailyStreak.claimedDays).toEqual([]);
    expect(engine.getState().activeBoostSec).toBeGreaterThan(0);
    engine.destroy();
  });

  it('performs IPO prestige reset: increments prestigeShares, resets runCash/tracks, preserves gems/entitlements/managers', () => {
    const save = createDefaultSave(BASE_NOW);
    save.cash = 30_000_000;
    save.lifetimeCash = 50_000_000;
    save.runCash = 25_000_000; // sqrt(25M / 1M) = 5 shares
    save.gems = 777;
    save.entitlements = {
      vipActive: true,
      noAds: true,
      starterPackOwned: true,
    };
    save.unlockedRegions = ['oakridge', 'redrock'];
    save.activeRegionId = 'redrock';
    save.tracks.oak_t0.level = 50;
    save.tracks.oak_t0.trainCount = calcTrainsForLevel(50);
    save.tracks.red_t0 = {
      level: 10,
      unlocked: true,
      trainCount: calcTrainsForLevel(10),
      dispatchCooldown: 0,
      autoDispatch: true,
    };
    save.factories.oak_sawmill = { level: 5, unlocked: true };
    save.managers.mgr_clara = 2;
    persistSave(save, BASE_NOW);

    const engine = new GameEngine({ now: () => BASE_NOW });
    const expectedShares = calcPendingIpoShares(25_000_000, 0, PRESTIGE_THRESHOLD);
    expect(expectedShares).toBe(5);
    expect(engine.getPendingIpoShares()).toBe(5);

    const ipoRes = engine.triggerIpoPrestige();
    expect(ipoRes).toEqual({ ok: true, sharesEarned: 5 });

    const after = engine.getState();
    expect(after.prestigeShares).toBe(5);
    expect(after.ipoCount).toBe(1);
    expect(after.runCash).toBe(0);
    expect(after.cash).toBe(100);
    expect(after.lifetimeCash).toBe(50_000_000);

    // Gems, entitlements, and managers preserved
    expect(after.gems).toBe(777);
    expect(after.entitlements).toEqual({
      vipActive: true,
      noAds: true,
      starterPackOwned: true,
    });
    expect(after.managers.mgr_clara).toBe(2);

    // Regions, tracks, and factories reset
    expect(after.activeRegionId).toBe('oakridge');
    expect(after.unlockedRegions).toEqual(['oakridge']);
    expect(after.tracks.oak_t0.level).toBe(1);
    expect(after.tracks.oak_t0.unlocked).toBe(true);
    expect(after.tracks.red_t0.unlocked).toBe(false);
    expect(after.tracks.red_t0.level).toBe(0);
    expect(after.factories.oak_sawmill.unlocked).toBe(false);
    expect(after.factories.oak_sawmill.level).toBe(0);
    expect(engine.getActiveTrainCount()).toBe(1);

    // Second IPO blocked immediately while runCash < threshold
    expect(engine.triggerIpoPrestige()).toEqual({ ok: false, sharesEarned: 0 });
    engine.destroy();
  });

  it('applies IAP purchase entitlements and guards against negative/NaN gem grants', () => {
    const engine = new GameEngine({ now: () => BASE_NOW });
    engine.applyPurchaseResult('vip_rail_baron_monthly', 200);
    engine.applyPurchaseResult('no_ads_pass', -50);
    engine.applyPurchaseResult('starter_express', Number.NaN);

    const state = engine.getState();
    expect(state.entitlements.vipActive).toBe(true);
    expect(state.entitlements.noAds).toBe(true);
    expect(state.entitlements.starterPackOwned).toBe(true);
    expect(state.gems).toBe(250);
    expect(state.activeBoostSec).toBe(24 * 3600);
    engine.destroy();
  });
});

// ---------------------------------------------------------------------------
// 7. CRDT Sync Merge Commutativity, Idempotency, & EdgeSyncClient
// ---------------------------------------------------------------------------

describe('7. CRDT Sync Merge & EdgeSyncClient', () => {
  function buildDivergentSaves(): { a: SaveStateV1; b: SaveStateV1; c: SaveStateV1 } {
    const base = createDefaultSave(BASE_NOW);

    // Device A offline edits
    const a = cloneSave(base);
    a.revision = 12;
    a.lastSavedAt = BASE_NOW + 300_000;
    a.lastMonotonicMark = BASE_NOW + 300_000;
    a.cash = 180_000;
    a.lifetimeCash = 220_000;
    a.runCash = 220_000;
    a.gems = 120;
    a.unlockedRegions = ['oakridge', 'redrock'];
    a.activeRegionId = 'redrock';
    a.tracks.oak_t0 = {
      level: 45,
      unlocked: true,
      trainCount: 5,
      dispatchCooldown: 0,
      autoDispatch: true,
    };
    a.managers.mgr_clara = 2;
    a.dailyStreak = { currentDay: 2, lastClaimDate: '2026-06-15', claimedDays: [1] };
    a.entitlements.noAds = true;
    a.contracts[0] = { id: 'ctr_first_haul', progress: 10, claimed: false };
    a.stats.totalDeliveries = 150;
    a.checksum = computeSaveChecksum(a);

    // Device B offline edits
    const b = cloneSave(base);
    b.revision = 15;
    b.lastSavedAt = BASE_NOW + 420_000;
    b.lastMonotonicMark = BASE_NOW + 420_000;
    b.cash = 95_000;
    b.lifetimeCash = 300_000;
    b.runCash = 300_000;
    b.gems = 200;
    b.tracks.oak_t1 = {
      level: 12,
      unlocked: true,
      trainCount: 3,
      dispatchCooldown: 0.4,
      autoDispatch: false,
    };
    b.factories.oak_sawmill = { level: 3, unlocked: true };
    b.managers.mgr_hank = 1;
    b.dailyStreak = { currentDay: 3, lastClaimDate: '2026-06-16', claimedDays: [1, 2] };
    b.entitlements.vipActive = true;
    b.entitlements.starterPackOwned = true;
    b.contracts[0] = { id: 'ctr_first_haul', progress: 15, claimed: true };
    b.stats.totalTaps = 88;
    b.checksum = computeSaveChecksum(b);

    // Device C offline edits
    const c = cloneSave(base);
    c.revision = 14;
    c.lastSavedAt = BASE_NOW + 500_000;
    c.lastMonotonicMark = BASE_NOW + 500_000;
    c.cash = 500_000;
    c.unlockedRegions = ['oakridge', 'redrock', 'alpine'];
    c.activeRegionId = 'alpine';
    c.managers.mgr_marta = 3;
    c.stats.bestCashPerSec = 42_000;
    c.checksum = computeSaveChecksum(c);

    return { a, b, c };
  }

  it('satisfies idempotency: mergeSavesCRDT(a, a) equals canonical a (and merge(m, m) === m)', () => {
    const { a } = buildDivergentSaves();
    const mergedOnce = mergeSavesCRDT(a, a);
    const mergedTwice = mergeSavesCRDT(mergedOnce, mergedOnce);
    // Strict idempotency on canonicalized form (mergeContracts sorts contracts alphabetically by id)
    expect(mergedTwice).toEqual(mergedOnce);
    expect(mergedOnce.checksum).toBe(a.checksum);
    expect(mergedOnce.checksum).toBe(computeSaveChecksum(mergedOnce));
    // Verify identical state ignoring contract array ordering
    const expectedCanonical = cloneSave(a);
    expectedCanonical.contracts.sort((x, y) => x.id.localeCompare(y.id));
    expect(mergedOnce).toEqual(expectedCanonical);
  });

  it('satisfies commutativity: mergeSavesCRDT(a, b) === mergeSavesCRDT(b, a)', () => {
    const { a, b } = buildDivergentSaves();
    const ab = mergeSavesCRDT(a, b);
    const ba = mergeSavesCRDT(b, a);
    expect(ab).toEqual(ba);
  });

  it('satisfies associativity: merge((a, b), c) === merge(a, (b, c))', () => {
    const { a, b, c } = buildDivergentSaves();
    const left = mergeSavesCRDT(mergeSavesCRDT(a, b), c);
    const right = mergeSavesCRDT(a, mergeSavesCRDT(b, c));
    expect(left).toEqual(right);
  });

  it('preserves zero data loss on concurrent offline updates without mutating inputs', () => {
    const { a, b } = buildDivergentSaves();
    const snapshotA = cloneSave(a);
    const snapshotB = cloneSave(b);

    const merged = mergeSavesCRDT(a, b);

    // Inputs untouched
    expect(a).toEqual(snapshotA);
    expect(b).toEqual(snapshotB);

    // All progress & entitlements from BOTH devices retained
    expect(merged.revision).toBe(15);
    expect(merged.cash).toBe(180_000);
    expect(merged.lifetimeCash).toBe(300_000);
    expect(merged.runCash).toBe(300_000);
    expect(merged.gems).toBe(200);
    expect(merged.unlockedRegions).toEqual(['oakridge', 'redrock']);
    expect(merged.tracks.oak_t0.level).toBe(45);
    expect(merged.tracks.oak_t1.unlocked).toBe(true);
    expect(merged.tracks.oak_t1.level).toBe(12);
    expect(merged.factories.oak_sawmill).toEqual({ level: 3, unlocked: true });
    expect(merged.managers.mgr_clara).toBe(2);
    expect(merged.managers.mgr_hank).toBe(1);
    expect(merged.entitlements).toEqual({
      vipActive: true,
      noAds: true,
      starterPackOwned: true,
    });
    expect(merged.dailyStreak).toEqual({
      currentDay: 3,
      lastClaimDate: '2026-06-16',
      claimedDays: [1, 2],
    });
    const mergedFirstContract = merged.contracts.find((c) => c.id === 'ctr_first_haul')!;
    expect(mergedFirstContract).toEqual({ id: 'ctr_first_haul', progress: 15, claimed: true });
    expect(merged.stats.totalDeliveries).toBe(150);
    expect(merged.stats.totalTaps).toBe(88);
    expect(merged.checksum).toBe(computeSaveChecksum(merged));
  });

  it('uses lexicographic ipoCount for runCash so stale devices cannot undo an IPO reset', () => {
    const stale = createDefaultSave(BASE_NOW);
    stale.ipoCount = 1;
    stale.runCash = 99_000_000;
    stale.prestigeShares = 10;
    stale.revision = 20;
    stale.checksum = computeSaveChecksum(stale);

    const postIpo = cloneSave(stale);
    postIpo.ipoCount = 2;
    postIpo.runCash = 250;
    postIpo.prestigeShares = 19;
    postIpo.revision = 21;
    postIpo.checksum = computeSaveChecksum(postIpo);

    expect(mergeSavesCRDT(stale, postIpo).runCash).toBe(250);
    expect(mergeSavesCRDT(postIpo, stale).runCash).toBe(250);
    expect(mergeSavesCRDT(stale, postIpo).ipoCount).toBe(2);
  });

  it('computes deterministic shard IDs, exponential backoff, and handles offline queue/429 gracefully', async () => {
    const save = createDefaultSave(BASE_NOW);
    expect(fnv1a32(save.playerId)).toBe(fnv1a32(save.playerId));
    const shard = computeShardId(save.playerId, DEFAULT_SHARD_COUNT);
    expect(shard).toBeGreaterThanOrEqual(0);
    expect(shard).toBeLessThan(DEFAULT_SHARD_COUNT);
    expect(computeBackoffDelayMs(3, 2000, 300_000, () => 0.5)).toBe(8000);

    // Unconfigured client = silent no-op
    const noopClient = new EdgeSyncClient({ persistQueue: false });
    expect(await noopClient.flush(save)).toEqual({ status: 'noop' });

    // Configured client with HTTP 429 Retry-After
    let clock = BASE_NOW;
    const client = new EdgeSyncClient({
      endpoint: 'https://sync.example.test',
      persistQueue: false,
      now: () => clock,
      rng: () => 0.5,
      fetchFn: vi.fn(async () => {
        return new Response(JSON.stringify({ error: 'rate_limited' }), {
          status: 429,
          headers: { 'Retry-After': '12' },
        });
      }) as typeof fetch,
    });

    const res429 = await client.flush(save);
    expect(res429.status).toBe('backed_off');
    expect(res429.retryInMs).toBeGreaterThanOrEqual(12_000);
    expect(client.queueLength).toBe(1);

    // Subsequent flush before Retry-After elapses is skipped via backoff
    const resSkipped = await client.flush(save);
    expect(resSkipped.status).toBe('backed_off');

    // Enqueueing newer save compacts duplicate player entry via CRDT merge
    const newer = cloneSave(save);
    newer.revision = 5;
    newer.cash = 999;
    newer.checksum = computeSaveChecksum(newer);
    client.enqueue(newer);
    expect(client.queueLength).toBe(1);

    // Network rejection never throws and keeps envelope queued
    clock += 60_000;
    const offlineClient = new EdgeSyncClient({
      endpoint: 'https://sync.example.test',
      persistQueue: false,
      now: () => clock,
      rng: () => 0.25,
      fetchFn: vi.fn(async () => {
        throw new Error('Network unreachable');
      }) as typeof fetch,
    });
    const offlineRes = await offlineClient.flush(newer);
    expect(offlineRes.status).toBe('queued');
    expect(offlineClient.queueLength).toBe(1);

    client.destroy();
    offlineClient.destroy();
  });

  it('merges remote response seamlessly via EdgeSyncClient on HTTP 200', async () => {
    const local = createDefaultSave(BASE_NOW);
    local.gems = 60;
    local.checksum = computeSaveChecksum(local);

    const remote = cloneSave(local);
    remote.revision = 9;
    remote.gems = 500;
    remote.entitlements.vipActive = true;
    remote.checksum = computeSaveChecksum(remote);

    let receivedMerged: SaveStateV1 | null = null;
    const client = new EdgeSyncClient({
      endpoint: 'https://sync.example.test',
      persistQueue: false,
      getSaveSnapshot: () => local,
      onMergedSave: (m) => {
        receivedMerged = m;
      },
      fetchFn: vi.fn(async () => {
        return new Response(
          JSON.stringify({ ok: true, accepted: true, merged: remote, revision: 9 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    const result = await client.flush(local);
    expect(result.status).toBe('synced');
    expect(result.merged?.gems).toBe(500);
    expect(result.merged?.entitlements.vipActive).toBe(true);
    expect(receivedMerged).not.toBeNull();
    expect(client.queueLength).toBe(0);
    client.destroy();
  });
});
