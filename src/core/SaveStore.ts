/**
 * Tamper-Resistant Local-First Save Store for Ironline Tycoon: Rail Empire
 *
 * Guarantees:
 * - Zero runtime dependencies; browser- and headless/Vitest-safe.
 * - Never throws when `localStorage` is blocked, full, or corrupted.
 * - Deterministic FNV-1a checksum validation matching `EdgeSyncClient` & Edge Worker.
 * - Monotonic clock high-water mark (`lastMonotonicMark`) defeating time-travel cheats.
 * - Safe schema migration preserving forward compatibility and CRDT merge readiness.
 */

import type {
  ContractProgress,
  FactoryState,
  RegionId,
  SaveStateV1,
  TrackState,
} from './types.ts';
import { CONTRACTS, MANAGERS, REGIONS } from '../data/gameData.ts';
import { computeSaveChecksum } from '../sync/EdgeSyncClient.ts';

export const SAVE_STORAGE_KEY = 'ironline_save_v1';

const STARTER_CASH = 25;
const STARTER_GEMS = 50;
const STARTER_REGION: RegionId = 'oakridge';
const STARTER_TRACK_ID = 'oak_t0';
const CANONICAL_REGIONS: readonly RegionId[] = ['oakridge', 'redrock', 'alpine', 'neotokyo'];

export interface LoadSaveResult {
  state: SaveStateV1;
  offlineElapsedSec: number;
  tampered: boolean;
  clockRollback: boolean;
}

function resolveNowMs(nowMs?: number): number {
  if (typeof nowMs === 'number' && Number.isFinite(nowMs) && nowMs >= 0) {
    return Math.floor(nowMs);
  }
  return Date.now();
}

function generatePlayerId(): string {
  try {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall through to pure JS UUIDv4 fallback.
  }

  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4';
    } else {
      const r = Math.floor(Math.random() * 16);
      const v = i === 19 ? (r & 0x3) | 0x8 : r;
      out += v.toString(16);
    }
  }
  return out;
}

function safeFiniteNonNeg(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function safeFiniteInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function buildDefaultTracks(): Record<string, TrackState> {
  const tracks: Record<string, TrackState> = {};
  for (let r = 0; r < REGIONS.length; r++) {
    const region = REGIONS[r];
    for (let t = 0; t < region.tracks.length; t++) {
      const track = region.tracks[t];
      const isStarter = track.id === STARTER_TRACK_ID;
      tracks[track.id] = {
        level: isStarter ? 1 : 0,
        unlocked: isStarter,
        trainCount: isStarter ? 1 : 0,
        dispatchCooldown: 0,
        autoDispatch: isStarter,
      };
    }
  }
  return tracks;
}

function buildDefaultFactories(): Record<string, FactoryState> {
  const factories: Record<string, FactoryState> = {};
  for (let r = 0; r < REGIONS.length; r++) {
    const region = REGIONS[r];
    for (let f = 0; f < region.factories.length; f++) {
      factories[region.factories[f].id] = {
        level: 0,
        unlocked: false,
      };
    }
  }
  return factories;
}

function buildDefaultManagers(): Record<string, number> {
  const managers: Record<string, number> = {};
  for (let i = 0; i < MANAGERS.length; i++) {
    managers[MANAGERS[i].id] = 0;
  }
  return managers;
}

function buildDefaultContracts(): ContractProgress[] {
  const contracts: ContractProgress[] = [];
  for (let i = 0; i < CONTRACTS.length; i++) {
    const def = CONTRACTS[i];
    contracts.push({
      id: def.id,
      progress: def.metric === 'trains' ? 1 : 0,
      claimed: false,
    });
  }
  return contracts;
}

function safeReadStorage(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Ignore quota exceeded / private browsing / sandboxed WebView failures.
  }
}

function safeRemoveStorage(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // Ignore blocked storage failures.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRegionId(value: unknown): value is RegionId {
  return (
    value === 'oakridge' ||
    value === 'redrock' ||
    value === 'alpine' ||
    value === 'neotokyo'
  );
}

/**
 * Safely normalizes/migrates any parsed save object onto the canonical `SaveStateV1` shape
 * without dropping valid earned progress.
 */
function migrateSaveShape(raw: Record<string, unknown>, nowMs: number): SaveStateV1 {
  const defaults = createDefaultSave(nowMs);

  const rawRegions = Array.isArray(raw.unlockedRegions)
    ? raw.unlockedRegions.filter(isRegionId)
    : [];
  const regionSet = new Set<RegionId>([STARTER_REGION, ...rawRegions]);
  const unlockedRegions = CANONICAL_REGIONS.filter((r) => regionSet.has(r));

  const activeRegionId: RegionId =
    isRegionId(raw.activeRegionId) && regionSet.has(raw.activeRegionId)
      ? raw.activeRegionId
      : STARTER_REGION;

  const tracks = buildDefaultTracks();
  if (isRecord(raw.tracks)) {
    for (const [trackId, val] of Object.entries(raw.tracks)) {
      if (!isRecord(val)) continue;
      const fallback = tracks[trackId] ?? {
        level: 0,
        unlocked: false,
        trainCount: 0,
        dispatchCooldown: 0,
        autoDispatch: false,
      };
      tracks[trackId] = {
        level: safeFiniteInt(val.level, fallback.level),
        unlocked: typeof val.unlocked === 'boolean' ? val.unlocked : fallback.unlocked,
        trainCount: safeFiniteInt(val.trainCount, fallback.trainCount),
        dispatchCooldown: safeFiniteNonNeg(val.dispatchCooldown, 0),
        autoDispatch:
          typeof val.autoDispatch === 'boolean' ? val.autoDispatch : fallback.autoDispatch,
      };
    }
  }
  // Guarantee starter track is always playable.
  if (!tracks[STARTER_TRACK_ID].unlocked || tracks[STARTER_TRACK_ID].level < 1) {
    tracks[STARTER_TRACK_ID].unlocked = true;
    tracks[STARTER_TRACK_ID].level = Math.max(1, tracks[STARTER_TRACK_ID].level);
    tracks[STARTER_TRACK_ID].trainCount = Math.max(1, tracks[STARTER_TRACK_ID].trainCount);
  }

  const factories = buildDefaultFactories();
  if (isRecord(raw.factories)) {
    for (const [factoryId, val] of Object.entries(raw.factories)) {
      if (!isRecord(val)) continue;
      const fallback = factories[factoryId] ?? { level: 0, unlocked: false };
      factories[factoryId] = {
        level: safeFiniteInt(val.level, fallback.level),
        unlocked: typeof val.unlocked === 'boolean' ? val.unlocked : fallback.unlocked,
      };
    }
  }

  const managers = buildDefaultManagers();
  if (isRecord(raw.managers)) {
    for (const [managerId, val] of Object.entries(raw.managers)) {
      managers[managerId] = safeFiniteInt(val, managers[managerId] ?? 0);
    }
  }

  let contracts: ContractProgress[] = [];
  if (Array.isArray(raw.contracts)) {
    for (let i = 0; i < raw.contracts.length; i++) {
      const item = raw.contracts[i];
      if (!isRecord(item) || typeof item.id !== 'string' || item.id.length === 0) continue;
      contracts.push({
        id: item.id,
        progress: safeFiniteNonNeg(item.progress, 0),
        claimed: Boolean(item.claimed),
      });
    }
  }
  if (contracts.length === 0) {
    contracts = defaults.contracts;
  }

  const rawDaily = isRecord(raw.dailyStreak) ? raw.dailyStreak : {};
  const claimedDaysRaw = Array.isArray(rawDaily.claimedDays) ? rawDaily.claimedDays : [];
  const claimedDays = claimedDaysRaw
    .map((d) => safeFiniteInt(d, 0))
    .filter((d) => d >= 1 && d <= 7);
  const currentDayRaw = safeFiniteInt(rawDaily.currentDay, 1);
  const currentDay = Math.max(1, Math.min(7, currentDayRaw));
  const lastClaimDate =
    typeof rawDaily.lastClaimDate === 'string' ? rawDaily.lastClaimDate : '';

  const rawEnt = isRecord(raw.entitlements) ? raw.entitlements : {};
  const rawStats = isRecord(raw.stats) ? raw.stats : {};
  const rawSettings = isRecord(raw.settings) ? raw.settings : {};

  const lastSavedAt = safeFiniteInt(raw.lastSavedAt, nowMs);
  const lastMonotonicMark = Math.max(
    safeFiniteInt(raw.lastMonotonicMark, lastSavedAt),
    lastSavedAt,
  );

  const playerId =
    typeof raw.playerId === 'string' && raw.playerId.trim().length > 0
      ? raw.playerId
      : defaults.playerId;

  const migrated: SaveStateV1 = {
    schemaVersion: 1,
    playerId,
    revision: Math.max(1, safeFiniteInt(raw.revision, 1)),
    lastSavedAt,
    lastMonotonicMark,
    cash: safeFiniteNonNeg(raw.cash, defaults.cash),
    lifetimeCash: safeFiniteNonNeg(raw.lifetimeCash, defaults.lifetimeCash),
    runCash: safeFiniteNonNeg(raw.runCash, defaults.runCash),
    gems: safeFiniteInt(raw.gems, defaults.gems),
    prestigeShares: safeFiniteInt(raw.prestigeShares, 0),
    ipoCount: safeFiniteInt(raw.ipoCount, 0),
    activeRegionId,
    unlockedRegions,
    tracks,
    factories,
    managers,
    contracts,
    dailyStreak: {
      currentDay,
      lastClaimDate,
      claimedDays: [...new Set(claimedDays)].sort((a, b) => a - b),
    },
    entitlements: {
      vipActive: Boolean(rawEnt.vipActive),
      noAds: Boolean(rawEnt.noAds),
      starterPackOwned: Boolean(rawEnt.starterPackOwned),
    },
    activeBoostSec: safeFiniteNonNeg(raw.activeBoostSec, 0),
    stats: {
      totalDeliveries: safeFiniteInt(rawStats.totalDeliveries, 0),
      totalTaps: safeFiniteInt(rawStats.totalTaps, 0),
      totalUpgrades: safeFiniteInt(rawStats.totalUpgrades, 0),
      totalPlaySec: safeFiniteNonNeg(rawStats.totalPlaySec, 0),
      bestCashPerSec: safeFiniteNonNeg(rawStats.bestCashPerSec, 0),
    },
    settings: {
      sfxEnabled: typeof rawSettings.sfxEnabled === 'boolean' ? rawSettings.sfxEnabled : true,
      musicEnabled:
        typeof rawSettings.musicEnabled === 'boolean' ? rawSettings.musicEnabled : false,
      hapticsEnabled:
        typeof rawSettings.hapticsEnabled === 'boolean' ? rawSettings.hapticsEnabled : true,
      lowPowerMode:
        typeof rawSettings.lowPowerMode === 'boolean' ? rawSettings.lowPowerMode : false,
    },
    checksum: '',
  };

  migrated.checksum = computeSaveChecksum(migrated);
  return migrated;
}

/**
 * Creates a pristine starter `SaveStateV1`:
 * - Oakridge Valley unlocked
 * - Only `oak_t0` unlocked at level 1 with 1 train
 * - Starter cash `$25`, 50 starter gems
 * - 8 rotating contracts initialized
 * - Day 1 daily reward ready to claim
 */
export function createDefaultSave(nowMs?: number): SaveStateV1 {
  const now = resolveNowMs(nowMs);
  const state: SaveStateV1 = {
    schemaVersion: 1,
    playerId: generatePlayerId(),
    revision: 1,
    lastSavedAt: now,
    lastMonotonicMark: now,
    cash: STARTER_CASH,
    lifetimeCash: STARTER_CASH,
    runCash: STARTER_CASH,
    gems: STARTER_GEMS,
    prestigeShares: 0,
    ipoCount: 0,
    activeRegionId: STARTER_REGION,
    unlockedRegions: [STARTER_REGION],
    tracks: buildDefaultTracks(),
    factories: buildDefaultFactories(),
    managers: buildDefaultManagers(),
    contracts: buildDefaultContracts(),
    dailyStreak: {
      currentDay: 1,
      lastClaimDate: '',
      claimedDays: [],
    },
    entitlements: {
      vipActive: false,
      noAds: false,
      starterPackOwned: false,
    },
    activeBoostSec: 0,
    stats: {
      totalDeliveries: 0,
      totalTaps: 0,
      totalUpgrades: 0,
      totalPlaySec: 0,
      bestCashPerSec: 0,
    },
    settings: {
      sfxEnabled: true,
      musicEnabled: false,
      hapticsEnabled: true,
      lowPowerMode: false,
    },
    checksum: '',
  };
  state.checksum = computeSaveChecksum(state);
  return state;
}

/**
 * Loads, verifies checksum, migrates safely, and applies monotonic clock guard.
 * Never throws if `localStorage` is unavailable or corrupted.
 */
export function loadSave(nowMs?: number): LoadSaveResult {
  const now = resolveNowMs(nowMs);
  const rawJson = safeReadStorage(SAVE_STORAGE_KEY);
  if (!rawJson) {
    return {
      state: createDefaultSave(now),
      offlineElapsedSec: 0,
      tampered: false,
      clockRollback: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      state: createDefaultSave(now),
      offlineElapsedSec: 0,
      tampered: true,
      clockRollback: false,
    };
  }

  if (!isRecord(parsed)) {
    return {
      state: createDefaultSave(now),
      offlineElapsedSec: 0,
      tampered: true,
      clockRollback: false,
    };
  }

  // Validate checksum strictly on all payloads before migrating or trusting
  // balances/progress, regardless of schemaVersion (prevents forged-version bypass).
  const storedChecksum = typeof parsed.checksum === 'string' ? parsed.checksum : '';
  const expectedChecksum = computeSaveChecksum(parsed as unknown as SaveStateV1);
  if (!storedChecksum || storedChecksum !== expectedChecksum) {
    return {
      state: createDefaultSave(now),
      offlineElapsedSec: 0,
      tampered: true,
      clockRollback: false,
    };
  }

  const state = migrateSaveShape(parsed, now);
  const highWaterMark = Math.max(state.lastMonotonicMark, state.lastSavedAt);

  if (now < highWaterMark) {
    // Device clock moved backwards: guard monotonic mark and withhold offline payout.
    state.lastMonotonicMark = highWaterMark;
    state.checksum = computeSaveChecksum(state);
    return {
      state,
      offlineElapsedSec: 0,
      tampered: false,
      clockRollback: true,
    };
  }

  const offlineElapsedSec = Math.max(0, (now - highWaterMark) / 1000);
  state.lastMonotonicMark = now;
  state.checksum = computeSaveChecksum(state);

  return {
    state,
    offlineElapsedSec,
    tampered: false,
    clockRollback: false,
  };
}

/**
 * Updates monotonic clock metadata, increments CRDT revision, recomputes checksum,
 * and persists safely to `localStorage`.
 */
export function persistSave(state: SaveStateV1, nowMs?: number): void {
  const now = resolveNowMs(nowMs);
  const prevMark = safeFiniteInt(state.lastMonotonicMark, 0);
  state.lastSavedAt = now;
  state.lastMonotonicMark = Math.max(prevMark, now);
  state.revision = Math.max(0, safeFiniteInt(state.revision, 0)) + 1;
  state.checksum = computeSaveChecksum(state);
  try {
    safeWriteStorage(SAVE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore serialization errors defensively.
  }
}

/**
 * Clears persisted storage and returns a freshly initialized starter save.
 */
export function resetSave(nowMs?: number): SaveStateV1 {
  safeRemoveStorage(SAVE_STORAGE_KEY);
  const fresh = createDefaultSave(nowMs);
  persistSave(fresh, nowMs);
  return fresh;
}
