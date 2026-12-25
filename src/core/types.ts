/**
 * Shared Type Contracts for Ironline Tycoon: Rail Empire
 * Single source of truth across Engine, Economy, UI, Render, Audio, Sync, and Billing.
 */

export type RegionId = 'oakridge' | 'redrock' | 'alpine' | 'neotokyo';
export type LocoClass = 'steam' | 'diesel' | 'electric' | 'maglev';
export type BulkMode = 1 | 10 | 100 | 'MAX';
export type EventType = 'none' | 'surge' | 'dip' | 'golden_express';
export type TabId = 'tracks' | 'factories' | 'managers' | 'contracts' | 'prestige' | 'shop';

export interface RegionDef {
  id: RegionId;
  index: number;
  name: string;
  subtitle: string;
  locoClass: LocoClass;
  unlockCost: number;
  baseIncomeMultiplier: number;
  cargoName: string;
  cargoIcon: string;
  palette: {
    skyTop: string;
    skyBottom: string;
    horizon: string;
    groundPrimary: string;
    groundSecondary: string;
    accent: string;
    railGlow: string;
  };
  tracks: TrackDef[];
  factories: FactoryDef[];
}

export interface TrackDef {
  id: string;
  regionId: RegionId;
  slotIndex: number; // 0..3 inside region diorama
  name: string;
  locoClass: LocoClass;
  locoName: string;
  baseCost: number;
  costGrowth: number;
  baseIncomePerTrip: number;
  baseSpeed: number; // normalized track lengths / sec
  baseCapacity: number;
  unlockCost: number; // 0 for starter track
}

export interface FactoryDef {
  id: string;
  regionId: RegionId;
  name: string;
  cargoType: string;
  baseCost: number;
  costGrowth: number;
  baseBonusPct: number; // additive % bonus to region cargo value per level
  unlockCost: number;
}

export type ManagerRole =
  | 'auto_dispatch'
  | 'speed_boost'
  | 'cargo_value'
  | 'upgrade_discount'
  | 'offline_cap'
  | 'surge_chance';

export interface ManagerDef {
  id: string;
  name: string;
  title: string;
  regionId: RegionId | 'global';
  role: ManagerRole;
  bonusPerRank: number;
  hireCost: number;
  maxRank: number;
  avatarColor: string;
  initials: string;
}

export interface ContractDef {
  id: string;
  title: string;
  description: string;
  metric: 'deliveries' | 'taps' | 'upgrades' | 'earnings' | 'trains';
  target: number;
  rewardCashMult: number; // multiplier of current cash/sec (minimum floor applied)
  rewardGems: number;
}

export interface DailyRewardDef {
  day: number; // 1..7
  label: string;
  gems: number;
  cashSeconds: number; // seconds of cash/sec
  boostMinutes?: number;
}

export interface TrackState {
  level: number;
  unlocked: boolean;
  trainCount: number; // 1..25+ active trains on this track
  dispatchCooldown: number;
  autoDispatch: boolean;
}

export interface FactoryState {
  level: number;
  unlocked: boolean;
}

export interface ActiveEvent {
  type: EventType;
  label: string;
  incomeMultiplier: number;
  upgradeDiscount: number; // 0..0.4
  remainingSec: number;
  durationSec: number;
}

export interface ContractProgress {
  id: string;
  progress: number;
  claimed: boolean;
}

export interface SaveStateV1 {
  schemaVersion: 1;
  playerId: string;
  revision: number; // CRDT monotonic save counter
  lastSavedAt: number; // epoch ms
  lastMonotonicMark: number; // highest seen epoch ms (anti clock-rollback)
  cash: number;
  lifetimeCash: number;
  runCash: number; // resets on IPO prestige
  gems: number;
  prestigeShares: number; // Rail Baron IPO Shares
  ipoCount: number;
  activeRegionId: RegionId;
  unlockedRegions: RegionId[];
  tracks: Record<string, TrackState>;
  factories: Record<string, FactoryState>;
  managers: Record<string, number>; // managerId -> rank (0 = not hired)
  contracts: ContractProgress[];
  dailyStreak: {
    currentDay: number; // 1..7
    lastClaimDate: string; // YYYY-MM-DD UTC
    claimedDays: number[];
  };
  entitlements: {
    vipActive: boolean;
    noAds: boolean;
    starterPackOwned: boolean;
  };
  activeBoostSec: number; // 2x ad/boost remaining
  stats: {
    totalDeliveries: number;
    totalTaps: number;
    totalUpgrades: number;
    totalPlaySec: number;
    bestCashPerSec: number;
  };
  settings: {
    sfxEnabled: boolean;
    musicEnabled: boolean;
    hapticsEnabled: boolean;
    lowPowerMode: boolean;
  };
  checksum: string;
}

export interface SyncEnvelope {
  playerId: string;
  shardId: number;
  revision: number;
  idempotencyKey: string;
  sentAt: number;
  payload: SaveStateV1;
}

export interface RuntimeTelemetry {
  fps: number;
  frameMs: number;
  activeTrains: number;
  activeParticles: number;
  activeCoins: number;
  activeTexts: number;
  lastCommandMs: number;
  coldStartMs: number;
  poolDrops: number;
}
