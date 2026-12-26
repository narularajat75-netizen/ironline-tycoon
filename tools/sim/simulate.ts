/**
 * Headless economy simulator for Ironline Tycoon.
 * Uses live math from src/economy/math.ts and live data from src/data/gameData.ts.
 */

import type { ActiveEvent, RegionId } from '../../src/core/types.ts';
import {
  calcBulkCost,
  calcContractCashReward,
  calcLevelMilestoneMultiplier,
  calcOfflineEarnings,
  calcPendingIpoShares,
  calcPrestigeMultiplier,
  calcTrackIncomePerTrip,
  calcTrackSpeed,
  calcTrainsForLevel,
  ECONOMY_CONSTANTS,
} from '../../src/economy/math.ts';
import type { EconomyCatalog } from './overlay.ts';
import {
  isInSession,
  secondsUntilSessionChange,
  type PlayerProfile,
} from './profiles.ts';

const STARTER_TRACK = 'oak_t0';
const REGION_ORDER: RegionId[] = ['oakridge', 'redrock', 'alpine', 'neotokyo'];

export interface TrackSim {
  level: number;
  unlocked: boolean;
  autoDispatch: boolean;
}

export interface FactorySim {
  level: number;
  unlocked: boolean;
}

export interface SimState {
  cash: number;
  runCash: number;
  lifetimeCash: number;
  gems: number;
  prestigeShares: number;
  ipoCount: number;
  unlockedRegions: RegionId[];
  tracks: Record<string, TrackSim>;
  factories: Record<string, FactorySim>;
  managers: Record<string, number>;
  activeBoostSec: number;
  deliveries: number;
  taps: number;
  upgrades: number;
  earnings: number;
  trains: number;
}

export interface MilestoneHit {
  id: string;
  label: string;
  wallSec: number;
  playSec: number;
  cash: number;
  cps: number;
}

export interface DeadZone {
  startWallSec: number;
  durationSec: number;
  playSecAtStart: number;
  cheapestLabel: string;
  cheapestCost: number;
  cps: number;
  thresholdSec: number;
}

export interface SamplePoint {
  wallSec: number;
  playSec: number;
  cash: number;
  cps: number;
  inSession: boolean;
}

export interface ChoiceGap {
  wallSec: number;
  gapSec: number;
  affordableCount: number;
}

export interface SimResult {
  profileId: string;
  overlayName: string;
  reached: Record<string, number | null>;
  milestones: MilestoneHit[];
  deadZones: DeadZone[];
  samples: SamplePoint[];
  firstUpgradeSec: number | null;
  firstTenMinMedianGapSec: number | null;
  firstTenMinChoiceShare: number;
  firstTenMinPurchases: number;
  adsWatched: number;
  ipoCount: number;
  endWallSec: number;
  endPlaySec: number;
  endCash: number;
  endCps: number;
  notes: string[];
}

interface ContractSim {
  id: string;
  metric: 'deliveries' | 'taps' | 'upgrades' | 'earnings' | 'trains';
  target: number;
  rewardCashMult: number;
  progress: number;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function managerCost(hireCost: number, rank: number, growth: number): number {
  return Math.ceil(hireCost * Math.pow(growth, rank));
}

function cloneState(catalog: EconomyCatalog): SimState {
  const tracks: Record<string, TrackSim> = {};
  const factories: Record<string, FactorySim> = {};
  const managers: Record<string, number> = {};
  for (const region of catalog.regions) {
    for (const track of region.tracks) {
      const starter = track.id === STARTER_TRACK;
      tracks[track.id] = {
        level: starter ? 1 : 0,
        unlocked: starter,
        autoDispatch: starter,
      };
    }
    for (const factory of region.factories) {
      factories[factory.id] = { level: 0, unlocked: false };
    }
  }
  for (const manager of catalog.managers) managers[manager.id] = 0;
  return {
    cash: catalog.starterCash,
    runCash: catalog.starterCash,
    lifetimeCash: catalog.starterCash,
    gems: 50,
    prestigeShares: 0,
    ipoCount: 0,
    unlockedRegions: ['oakridge'],
    tracks,
    factories,
    managers,
    activeBoostSec: 0,
    deliveries: 0,
    taps: 0,
    upgrades: 0,
    earnings: 0,
    trains: 1,
  };
}

function credit(state: SimState, amount: number): void {
  if (!(amount > 0) || !Number.isFinite(amount)) return;
  state.cash += amount;
  state.runCash += amount;
  state.lifetimeCash += amount;
  state.earnings += amount;
}

function regionById(catalog: EconomyCatalog, id: RegionId) {
  return catalog.regions.find((r) => r.id === id)!;
}

function factoryBonus(catalog: EconomyCatalog, state: SimState, regionId: RegionId): number {
  const region = regionById(catalog, regionId);
  let bonus = 0;
  for (const factory of region.factories) {
    const fs = state.factories[factory.id];
    if (fs?.unlocked && fs.level > 0) bonus += factory.baseBonusPct * fs.level;
  }
  return bonus;
}

function managerMods(catalog: EconomyCatalog, state: SimState, regionId: RegionId) {
  let valuePct = 0;
  let speedPct = 0;
  let discountPct = 0;
  let auto = false;
  let extraCap = 0;
  for (const manager of catalog.managers) {
    const rank = state.managers[manager.id] ?? 0;
    if (rank <= 0) continue;
    const clamped = Math.min(rank, manager.maxRank);
    const total = manager.bonusPerRank * clamped;
    const inScope = manager.regionId === regionId || manager.regionId === 'global';
    if (manager.role === 'offline_cap') extraCap += total;
    if (!inScope) continue;
    if (manager.role === 'auto_dispatch') auto = true;
    if (manager.role === 'cargo_value') valuePct += total;
    if (manager.role === 'speed_boost') speedPct += total;
    if (manager.role === 'upgrade_discount') discountPct += total;
  }
  return {
    valuePct,
    speedPct: Math.min(ECONOMY_CONSTANTS.MAX_MANAGER_SPEED_PCT, speedPct),
    discountPct: Math.min(ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT, discountPct),
    auto,
    extraCap: Math.min(ECONOMY_CONSTANTS.MAX_OFFLINE_EXTRA_CAP_HOURS, extraCap),
  };
}

function discountFor(
  catalog: EconomyCatalog,
  state: SimState,
  regionId: RegionId,
  event: ActiveEvent | null,
): number {
  const mods = managerMods(catalog, state, regionId);
  const eventDisc = event && event.remainingSec > 0 ? event.upgradeDiscount : 0;
  return Math.min(ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT, mods.discountPct + eventDisc);
}

function countTrains(catalog: EconomyCatalog, state: SimState): number {
  let total = 0;
  for (const region of catalog.regions) {
    if (!state.unlockedRegions.includes(region.id)) continue;
    for (const track of region.tracks) {
      const ts = state.tracks[track.id];
      if (ts?.unlocked) total += calcTrainsForLevel(ts.level);
    }
  }
  return total;
}

export function cashPerSec(
  catalog: EconomyCatalog,
  state: SimState,
  event: ActiveEvent | null,
  overdrive: boolean,
  attend: number,
): number {
  const eventMult = event && event.remainingSec > 0 ? event.incomeMultiplier : 1;
  const boostMult = state.activeBoostSec > 0 ? 2 : 1;
  let total = 0;
  for (const region of catalog.regions) {
    if (!state.unlockedRegions.includes(region.id)) continue;
    const mods = managerMods(catalog, state, region.id);
    const factory = factoryBonus(catalog, state, region.id);
    for (const track of region.tracks) {
      const ts = state.tracks[track.id];
      if (!ts?.unlocked || ts.level <= 0) continue;
      const trains = calcTrainsForLevel(ts.level);
      const trip = calcTrackIncomePerTrip(
        track.baseIncomePerTrip,
        ts.level,
        trains,
        region.baseIncomeMultiplier,
        factory,
        mods.valuePct,
        state.prestigeShares,
        eventMult,
        boostMult,
        false,
      );
      const speed = calcTrackSpeed(track.baseSpeed, ts.level, mods.speedPct, overdrive);
      const running = ts.autoDispatch || mods.auto ? 1 : attend;
      total += trip * speed * running;
    }
  }
  return total;
}

interface Action {
  kind: 'upgrade_track' | 'unlock_track' | 'unlock_factory' | 'upgrade_factory' | 'hire' | 'unlock_region' | 'ipo';
  id: string;
  label: string;
  cost: number;
  deltaCps: number;
}

function nextRegion(state: SimState): RegionId | null {
  for (const id of REGION_ORDER) {
    if (!state.unlockedRegions.includes(id)) return id;
  }
  return null;
}

function listActions(
  catalog: EconomyCatalog,
  state: SimState,
  event: ActiveEvent | null,
  overdrive: boolean,
  attend: number,
  prestigeOk: boolean,
): Action[] {
  const baseCps = cashPerSec(catalog, state, event, overdrive, attend);
  const actions: Action[] = [];

  const consider = (action: Omit<Action, 'deltaCps'>, mutate: (s: SimState) => void) => {
    const copy: SimState = structuredClone(state);
    mutate(copy);
    const next = cashPerSec(catalog, copy, event, overdrive, attend);
    actions.push({ ...action, deltaCps: next - baseCps });
  };

  for (const region of catalog.regions) {
    if (!state.unlockedRegions.includes(region.id)) continue;
    const discount = discountFor(catalog, state, region.id, event);
    for (const track of region.tracks) {
      const ts = state.tracks[track.id];
      if (!ts.unlocked) {
        consider(
          {
            kind: 'unlock_track',
            id: track.id,
            label: `Unlock ${track.name}`,
            cost: track.unlockCost,
          },
          (s) => {
            s.tracks[track.id] = { level: 1, unlocked: true, autoDispatch: managerMods(catalog, s, region.id).auto };
          },
        );
        continue;
      }
      const cost = calcBulkCost(track.baseCost, track.costGrowth, ts.level, 1, discount);
      consider(
        {
          kind: 'upgrade_track',
          id: track.id,
          label: `Upgrade ${track.name} to Lv ${ts.level + 1}`,
          cost,
        },
        (s) => {
          s.tracks[track.id].level += 1;
        },
      );
    }
    for (const factory of region.factories) {
      const fs = state.factories[factory.id];
      if (!fs.unlocked) {
        consider(
          {
            kind: 'unlock_factory',
            id: factory.id,
            label: `Unlock ${factory.name}`,
            cost: factory.unlockCost,
          },
          (s) => {
            s.factories[factory.id] = { level: 1, unlocked: true };
          },
        );
        continue;
      }
      const cost = calcBulkCost(factory.baseCost, factory.costGrowth, fs.level, 1, discount);
      consider(
        {
          kind: 'upgrade_factory',
          id: factory.id,
          label: `Upgrade ${factory.name} to Lv ${fs.level + 1}`,
          cost,
        },
        (s) => {
          s.factories[factory.id].level += 1;
        },
      );
    }
  }

  for (const manager of catalog.managers) {
    const rank = state.managers[manager.id] ?? 0;
    if (rank >= manager.maxRank) continue;
    if (manager.regionId !== 'global' && !state.unlockedRegions.includes(manager.regionId)) continue;
    if (manager.role === 'auto_dispatch' && rank >= 1) continue;
    const cost = managerCost(manager.hireCost, rank, catalog.managerRankGrowth);
    consider(
      {
        kind: 'hire',
        id: manager.id,
        label: rank === 0 ? `Hire ${manager.name}` : `Promote ${manager.name} to rank ${rank + 1}`,
        cost,
      },
      (s) => {
        s.managers[manager.id] = rank + 1;
        if (manager.role === 'auto_dispatch') {
          for (const region of catalog.regions) {
            if (manager.regionId !== 'global' && region.id !== manager.regionId) continue;
            for (const track of region.tracks) {
              if (s.tracks[track.id]) s.tracks[track.id].autoDispatch = true;
            }
          }
        }
      },
    );
  }

  const upcoming = nextRegion(state);
  if (upcoming) {
    const region = regionById(catalog, upcoming);
    consider(
      {
        kind: 'unlock_region',
        id: region.id,
        label: `Unlock ${region.name}`,
        cost: region.unlockCost,
      },
      (s) => {
        s.unlockedRegions = [...s.unlockedRegions, region.id];
        const first = region.tracks[0];
        s.tracks[first.id] = {
          level: 1,
          unlocked: true,
          autoDispatch: managerMods(catalog, s, region.id).auto,
        };
      },
    );
  }

  if (prestigeOk) {
    const pending = calcPendingIpoShares(state.runCash, state.prestigeShares, catalog.prestigeThreshold);
    if (pending > 0) {
      actions.push({
        kind: 'ipo',
        id: 'ipo',
        label: `IPO for ${pending} shares`,
        cost: 0,
        deltaCps: 0,
      });
    }
  }

  return actions;
}

function applyAction(catalog: EconomyCatalog, state: SimState, action: Action): void {
  if (action.kind !== 'ipo') {
    state.cash -= action.cost;
  }
  if (action.kind === 'upgrade_track') {
    state.tracks[action.id].level += 1;
    state.upgrades += 1;
  } else if (action.kind === 'unlock_track') {
    const regionId = catalog.regions.find((r) => r.tracks.some((t) => t.id === action.id))!.id;
    state.tracks[action.id] = {
      level: 1,
      unlocked: true,
      autoDispatch: managerMods(catalog, state, regionId).auto,
    };
    state.upgrades += 1;
  } else if (action.kind === 'unlock_factory') {
    state.factories[action.id] = { level: 1, unlocked: true };
    state.upgrades += 1;
  } else if (action.kind === 'upgrade_factory') {
    state.factories[action.id].level += 1;
    state.upgrades += 1;
  } else if (action.kind === 'hire') {
    const def = catalog.managers.find((m) => m.id === action.id)!;
    state.managers[action.id] = (state.managers[action.id] ?? 0) + 1;
    if (def.role === 'auto_dispatch') {
      for (const region of catalog.regions) {
        if (def.regionId !== 'global' && region.id !== def.regionId) continue;
        for (const track of region.tracks) {
          state.tracks[track.id].autoDispatch = true;
        }
      }
    }
  } else if (action.kind === 'unlock_region') {
    const region = regionById(catalog, action.id as RegionId);
    state.unlockedRegions.push(region.id);
    const first = region.tracks[0];
    state.tracks[first.id] = {
      level: 1,
      unlocked: true,
      autoDispatch: managerMods(catalog, state, region.id).auto,
    };
  } else if (action.kind === 'ipo') {
    const pending = calcPendingIpoShares(state.runCash, state.prestigeShares, catalog.prestigeThreshold);
    state.prestigeShares += pending;
    state.ipoCount += 1;
    state.runCash = 0;
    state.cash = 100;
    state.unlockedRegions = ['oakridge'];
    for (const region of catalog.regions) {
      for (const track of region.tracks) {
        const starter = track.id === STARTER_TRACK;
        state.tracks[track.id] = {
          level: starter ? 1 : 0,
          unlocked: starter,
          autoDispatch: starter || managerMods(catalog, state, region.id).auto,
        };
      }
      for (const factory of region.factories) {
        state.factories[factory.id] = { level: 0, unlocked: false };
      }
    }
  }
  state.trains = countTrains(catalog, state);
}

function pickAction(actions: Action[], cash: number, savingFor: number | null): Action | null {
  const affordable = actions.filter((a) => a.kind !== 'ipo' && a.cost <= cash + 1e-9);
  if (affordable.length === 0) return null;

  const regionUnlock = affordable.find((a) => a.kind === 'unlock_region');
  if (regionUnlock) return regionUnlock;

  const autoHire = affordable.find((a) => a.kind === 'hire' && a.deltaCps > 0 && a.cost <= cash * 0.9);
  if (autoHire && autoHire.deltaCps / Math.max(autoHire.cost, 1) > 0) {
    const bestUpgrade = affordable
      .filter((a) => a.kind !== 'hire')
      .sort((x, y) => y.deltaCps / Math.max(y.cost, 1) - x.deltaCps / Math.max(x.cost, 1))[0];
    if (!bestUpgrade || autoHire.deltaCps / autoHire.cost >= (bestUpgrade.deltaCps / Math.max(bestUpgrade.cost, 1)) * 0.45) {
      return autoHire;
    }
  }

  const scored = affordable
    .filter((a) => {
      if (savingFor !== null && cash - a.cost < savingFor && a.cost > cash * 0.35) {
        // Keep a reserve when a district unlock is the next savings goal,
        // unless the buy is cheap relative to current cash.
        return a.deltaCps > 0 && a.cost / Math.max(a.deltaCps, 1e-9) < 25;
      }
      return true;
    })
    .map((a) => {
      const payback = a.cost / Math.max(a.deltaCps, 1e-6);
      let score = a.deltaCps / Math.max(a.cost, 1);
      if (a.kind === 'unlock_track' || a.kind === 'unlock_factory' || a.kind === 'hire') {
        score *= 1.35;
      }
      if (a.deltaCps <= 0) score = 1 / Math.max(a.cost, 1) * 0.01;
      return { a, score, payback };
    })
    .sort((x, y) => y.score - x.score);

  return scored[0]?.a ?? affordable[0];
}

function shouldPrestige(
  catalog: EconomyCatalog,
  state: SimState,
  wallSec: number,
  reachedNeo: boolean,
): boolean {
  // District unlock timing is measured on the first empire. IPO resets regions,
  // so a rational player waits until Neo-Tokyo is open before floating.
  if (!reachedNeo) return false;
  const pending = calcPendingIpoShares(state.runCash, state.prestigeShares, catalog.prestigeThreshold);
  if (pending <= 0) return false;
  const nextMult = calcPrestigeMultiplier(state.prestigeShares + pending);
  const curMult = calcPrestigeMultiplier(state.prestigeShares);
  const gain = nextMult / curMult;
  if (state.ipoCount === 0 && pending < 3) return false;
  return pending >= 3 || gain >= 1.4;
}

function initContracts(catalog: EconomyCatalog): ContractSim[] {
  return catalog.contracts.map((c) => ({
    id: c.id,
    metric: c.metric,
    target: c.target,
    rewardCashMult: c.rewardCashMult,
    progress: c.metric === 'trains' ? 1 : 0,
  }));
}

function bumpContracts(contracts: ContractSim[], metric: ContractSim['metric'], amount: number): void {
  for (const c of contracts) {
    if (c.metric === metric && metric !== 'trains') c.progress += amount;
  }
}

function syncTrainContracts(contracts: ContractSim[], trains: number): void {
  for (const c of contracts) {
    if (c.metric === 'trains') c.progress = trains;
  }
}

function formatDuration(sec: number): string {
  if (sec < 90) return `${sec.toFixed(1)}s`;
  if (sec < 3600) return `${(sec / 60).toFixed(1)}m`;
  if (sec < 86400) return `${(sec / 3600).toFixed(2)}h`;
  return `${(sec / 86400).toFixed(2)}d`;
}

export { formatDuration };

export function simulate(
  catalog: EconomyCatalog,
  profile: PlayerProfile,
  overlayName: string,
  seed = 12,
): SimResult {
  const rng = mulberry32(seed);
  const state = cloneState(catalog);
  const contracts = initContracts(catalog);
  const milestones: MilestoneHit[] = [];
  const deadZones: DeadZone[] = [];
  const samples: SamplePoint[] = [];
  const choiceGaps: ChoiceGap[] = [];
  const notes: string[] = [];
  const reached: Record<string, number | null> = {
    first_upgrade: null,
    clara: null,
    oak_t1: null,
    oak_sawmill: null,
    redrock: null,
    alpine: null,
    neotokyo: null,
    first_ipo: null,
  };

  let wallSec = 0;
  let playSec = 0;
  let lastPurchaseWall = 0;
  let lastSample = -999;
  let adsWatched = 0;
  let boostAdsToday = 0;
  let surgeAdsToday = 0;
  let lastBoostAdWall = -999;
  let lastSurgeAdWall = -999;
  let currentDay = 0;
  let dailyClaimedDay = -1;
  let event: ActiveEvent | null = null;
  let nextEventIn = 50 + rng() * 30;
  let overdriveLeft = 0;
  let tapCharge = 0;
  let waitingDeadStart: number | null = null;
  let waitingDeadPlay = 0;
  let waitingCheapest: Action | null = null;
  let surgeAdLeft = 0;

  const mark = (id: string, label: string) => {
    if (reached[id] !== null && reached[id] !== undefined) return;
    reached[id] = wallSec;
    milestones.push({
      id,
      label,
      wallSec,
      playSec,
      cash: state.cash,
      cps: cashPerSec(catalog, state, event, overdriveLeft > 0, isInSession(profile, wallSec) ? profile.dispatchAttend : 0),
    });
  };

  const maybeMarkContent = () => {
    if (state.tracks.oak_t0.level >= 2) mark('first_upgrade', 'First track upgrade');
    if ((state.managers.mgr_clara ?? 0) > 0) mark('clara', 'Hire Clara Vance');
    if (state.tracks.oak_t1.unlocked) mark('oak_t1', 'Unlock Millbrook Branch');
    if (state.factories.oak_sawmill.unlocked) mark('oak_sawmill', 'Unlock Oakridge Sawmill');
    if (state.unlockedRegions.includes('redrock')) mark('redrock', 'Unlock Redrock Canyon');
    if (state.unlockedRegions.includes('alpine')) mark('alpine', 'Unlock Alpine Express');
    if (state.unlockedRegions.includes('neotokyo')) mark('neotokyo', 'Unlock Neo-Tokyo Megacity');
    if (state.ipoCount > 0) mark('first_ipo', 'First Rail Baron IPO');
  };

  const claimReadyContracts = (cps: number) => {
    if (!profile.claimContracts) return;
    syncTrainContracts(contracts, state.trains);
    for (const c of contracts) {
      if (c.progress < c.target) continue;
      const reward = Math.round(calcContractCashReward(cps, c.rewardCashMult));
      credit(state, reward);
      c.progress = 0;
      c.target = Math.round(c.target * 2.2);
      c.rewardCashMult = Math.round(c.rewardCashMult * 1.25);
    }
  };

  const maybeDaily = (cps: number) => {
    if (!profile.claimDaily) return;
    const day = Math.floor(wallSec / 86400);
    if (dailyClaimedDay === day) return;
    if (!isInSession(profile, wallSec) && wallSec >= profile.firstSessionSec) return;
    const def = catalog.dailyRewards[day % 7];
    const cashReward = Math.max(50, Math.round(cps * def.cashSeconds));
    credit(state, cashReward);
    state.gems += def.gems;
    if (def.boostMinutes) {
      state.activeBoostSec = Math.min(24 * 3600, state.activeBoostSec + def.boostMinutes * 60);
    }
    dailyClaimedDay = day;
  };

  const maybeAds = () => {
    if (!profile.watchAds) return;
    if (!isInSession(profile, wallSec)) return;
    const day = Math.floor(wallSec / 86400);
    if (day !== currentDay) {
      currentDay = day;
      boostAdsToday = 0;
      surgeAdsToday = 0;
    }
    if (
      boostAdsToday < catalog.ads.boostDailyCap &&
      wallSec - lastBoostAdWall >= catalog.ads.boostCooldownSec &&
      state.activeBoostSec < 8 * 3600
    ) {
      state.activeBoostSec = Math.min(24 * 3600, state.activeBoostSec + catalog.ads.boostSeconds);
      boostAdsToday += 1;
      adsWatched += 1;
      lastBoostAdWall = wallSec;
    }
    if (
      surgeAdsToday < catalog.ads.surgeDailyCap &&
      wallSec - lastSurgeAdWall >= catalog.ads.surgeCooldownSec
    ) {
      surgeAdLeft = Math.max(surgeAdLeft, catalog.ads.surgeSeconds);
      surgeAdsToday += 1;
      adsWatched += 1;
      lastSurgeAdWall = wallSec;
    }
  };

  const tickTimers = (dt: number) => {
    if (state.activeBoostSec > 0) {
      state.activeBoostSec = Math.max(0, state.activeBoostSec - dt);
    }
    if (overdriveLeft > 0) overdriveLeft = Math.max(0, overdriveLeft - dt);
    if (surgeAdLeft > 0) surgeAdLeft = Math.max(0, surgeAdLeft - dt);
    if (event) {
      event.remainingSec -= dt;
      if (event.remainingSec <= 0) {
        event = null;
        nextEventIn = 50 + rng() * 30;
      }
    } else {
      nextEventIn -= dt;
      if (nextEventIn <= 0) spawnEvent();
    }
  };

  const earnDuring = (dt: number, attend: number) => {
    let tickCps = cashPerSec(catalog, state, event, overdriveLeft > 0, attend);
    if (surgeAdLeft > 0) tickCps *= catalog.ads.surgeMultiplier;
    const earned = tickCps * dt;
    credit(state, earned);
    bumpContracts(contracts, 'earnings', earned);
    const taps = profile.tapsPerSec * dt;
    if (taps > 0) {
      state.taps += taps;
      bumpContracts(contracts, 'taps', taps);
      tapCharge += taps * 10;
      if (overdriveLeft <= 0 && tapCharge >= 100) {
        overdriveLeft = 12;
        tapCharge = 0;
      }
      const tapPay = Math.max(1, Math.round(tickCps * 1.2 * (overdriveLeft > 0 ? 2 : 1))) * taps;
      credit(state, tapPay);
      bumpContracts(contracts, 'earnings', tapPay);
    }
    const deliveries = Math.max(0, tickCps > 0 ? dt * 0.8 : 0);
    state.deliveries += deliveries;
    bumpContracts(contracts, 'deliveries', deliveries);
    return tickCps;
  };

  const spawnEvent = () => {
    const roll = rng();
    if (roll < 0.18) {
      event = {
        type: 'golden_express',
        label: 'Golden Express',
        incomeMultiplier: 4,
        upgradeDiscount: 0,
        remainingSec: 18,
        durationSec: 18,
      };
    } else if (roll < 0.72) {
      const mult = Math.round((2.5 + rng() * 1.0) * 10) / 10;
      event = {
        type: 'surge',
        label: 'Surge',
        incomeMultiplier: mult,
        upgradeDiscount: 0,
        remainingSec: 25,
        durationSec: 25,
      };
    } else {
      event = {
        type: 'dip',
        label: 'Dip',
        incomeMultiplier: 0.65,
        upgradeDiscount: 0.35,
        remainingSec: 20,
        durationSec: 20,
      };
    }
  };

  maybeMarkContent();

  while (wallSec < profile.horizonSec) {
    if (reached.neotokyo !== null && wallSec > (reached.neotokyo ?? 0) + 120) {
      break;
    }
    const inSession = isInSession(profile, wallSec);
    const attend = inSession ? profile.dispatchAttend : 0;
    const overdrive = overdriveLeft > 0;
    let cps = cashPerSec(catalog, state, event, overdrive, inSession ? attend : 1);
    if (surgeAdLeft > 0) cps *= catalog.ads.surgeMultiplier;

    if (inSession) maybeDaily(cps);
    if (inSession) maybeAds();
    cps = cashPerSec(catalog, state, event, overdrive, inSession ? attend : 1);
    if (surgeAdLeft > 0) cps *= catalog.ads.surgeMultiplier;

    if (wallSec - lastSample >= (wallSec < 600 ? 5 : wallSec < 7200 ? 30 : 300)) {
      samples.push({ wallSec, playSec, cash: state.cash, cps, inSession });
      lastSample = wallSec;
    }

    if (inSession) {
      const prestigeOk =
        profile.prestige && shouldPrestige(catalog, state, wallSec, reached.neotokyo !== null);
      const actions = listActions(catalog, state, event, overdrive, attend, prestigeOk);
      const affordable = actions.filter((a) => a.kind !== 'ipo' && a.cost <= state.cash);
      const ipo = actions.find((a) => a.kind === 'ipo');
      if (ipo && prestigeOk) {
        applyAction(catalog, state, ipo);
        maybeMarkContent();
        lastPurchaseWall = wallSec;
        wallSec += profile.buyDelaySec;
        playSec += profile.buyDelaySec;
        continue;
      }

      const upcoming = nextRegion(state);
      const saveTarget = upcoming ? regionById(catalog, upcoming).unlockCost : null;
      const savingFor =
        saveTarget !== null && state.cash < saveTarget && state.cash > saveTarget * 0.45
          ? saveTarget - state.cash
          : null;

      const choice = pickAction(actions, state.cash, savingFor);
      if (choice) {
        if (waitingDeadStart !== null) {
          const duration = wallSec - waitingDeadStart;
          const threshold = waitingDeadPlay < 600 ? 60 : 600;
          if (duration > threshold) {
            deadZones.push({
              startWallSec: waitingDeadStart,
              durationSec: duration,
              playSecAtStart: waitingDeadPlay,
              cheapestLabel: waitingCheapest?.label ?? 'unknown',
              cheapestCost: waitingCheapest?.cost ?? 0,
              cps,
              thresholdSec: threshold,
            });
          }
          waitingDeadStart = null;
        }
        if (wallSec <= 600) {
          choiceGaps.push({
            wallSec,
            gapSec: wallSec - lastPurchaseWall,
            affordableCount: Math.max(affordable.length, 1),
          });
        }
        applyAction(catalog, state, choice);
        maybeMarkContent();
        claimReadyContracts(cps);
        lastPurchaseWall = wallSec;
        earnDuring(profile.buyDelaySec, attend);
        tickTimers(profile.buyDelaySec);
        wallSec += profile.buyDelaySec;
        playSec += profile.buyDelaySec;
        continue;
      }

      const locked = actions.filter((a) => a.kind !== 'ipo');
      locked.sort((a, b) => a.cost - b.cost);
      waitingCheapest = locked[0] ?? null;
      if (waitingDeadStart === null) {
        waitingDeadStart = wallSec;
        waitingDeadPlay = playSec;
      }
    } else if (waitingDeadStart !== null) {
      // Offline gaps are not dead zones; the player is away on purpose.
      waitingDeadStart = null;
    }

    // Advance time.
    let dt = inSession ? 0.5 : secondsUntilSessionChange(profile, wallSec);
    if (inSession && waitingCheapest && cps > 0) {
      const need = Math.max(0, waitingCheapest.cost - state.cash);
      const eta = need / Math.max(cps, 1e-6);
      dt = Math.min(Math.max(0.25, eta), 8);
    }
    dt = Math.min(dt, secondsUntilSessionChange(profile, wallSec), profile.horizonSec - wallSec);
    if (dt <= 0) break;

    const sessionNow = isInSession(profile, wallSec);
    if (!sessionNow) {
      // Offline jump: freeze boost (saved, not ticked), pay offline earnings at return.
      const extra = managerMods(catalog, state, 'oakridge').extraCap;
      const offlineCps = cashPerSec(catalog, state, null, false, 1);
      const offline = calcOfflineEarnings(offlineCps, dt, false, extra);
      const earned = offline.earned * (catalog.offlineEfficiency / ECONOMY_CONSTANTS.OFFLINE_EFFICIENCY);
      const payout = profile.watchAds ? earned * 2 : earned;
      credit(state, payout);
      bumpContracts(contracts, 'earnings', payout);
      wallSec += dt;
      // Returning player claims daily / ads at the next loop.
      continue;
    }

    const tickCps = earnDuring(dt, profile.dispatchAttend);
    tickTimers(dt);

    wallSec += dt;
    playSec += dt;
    claimReadyContracts(tickCps);
    maybeMarkContent();

  }

  if (waitingDeadStart !== null) {
    const duration = wallSec - waitingDeadStart;
    const threshold = waitingDeadPlay < 600 ? 60 : 600;
    if (duration > threshold) {
      deadZones.push({
        startWallSec: waitingDeadStart,
        durationSec: duration,
        playSecAtStart: waitingDeadPlay,
        cheapestLabel: waitingCheapest?.label ?? 'unknown',
        cheapestCost: waitingCheapest?.cost ?? 0,
        cps: cashPerSec(catalog, state, null, false, 1),
        thresholdSec: threshold,
      });
    }
  }

  const firstTen = choiceGaps.filter((g) => g.wallSec <= 600);
  const gaps = firstTen.map((g) => g.gapSec).sort((a, b) => a - b);
  const median = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
  const choiceShare =
    firstTen.length === 0 ? 0 : firstTen.filter((g) => g.affordableCount >= 2).length / firstTen.length;
  const firstUpgradeSec = reached.first_upgrade;
  if (firstUpgradeSec !== null && firstUpgradeSec > 10) {
    notes.push(`First upgrade lands at ${formatDuration(firstUpgradeSec)}, slower than the 10s target.`);
  }
  if (reached.redrock !== null && (reached.redrock < 20 * 60 || reached.redrock > 40 * 60)) {
    notes.push(`Redrock unlock at ${formatDuration(reached.redrock)} sits outside the 20–40 minute target.`);
  }
  if (reached.neotokyo !== null && (reached.neotokyo < 3 * 86400 || reached.neotokyo > 7 * 86400)) {
    notes.push(`Neo-Tokyo unlock at ${formatDuration(reached.neotokyo)} sits outside the 3–7 day target.`);
  }
  if (reached.neotokyo === null) {
    notes.push(`Neo-Tokyo was not reached inside the ${formatDuration(profile.horizonSec)} horizon.`);
  }

  return {
    profileId: profile.id,
    overlayName,
    reached,
    milestones,
    deadZones,
    samples,
    firstUpgradeSec,
    firstTenMinMedianGapSec: median,
    firstTenMinChoiceShare: choiceShare,
    firstTenMinPurchases: firstTen.filter((g) => g.gapSec <= 0.05).length,
    adsWatched,
    ipoCount: state.ipoCount,
    endWallSec: wallSec,
    endPlaySec: playSec,
    endCash: state.cash,
    endCps: cashPerSec(catalog, state, null, false, 1),
    notes,
  };
}

export function startingSnapshot(catalog: EconomyCatalog) {
  const state = cloneState(catalog);
  const cps = cashPerSec(catalog, state, null, false, 1);
  const firstCost = calcBulkCost(
    catalog.regions[0].tracks[0].baseCost,
    catalog.regions[0].tracks[0].costGrowth,
    1,
    1,
    0,
  );
  return {
    starterCash: catalog.starterCash,
    startCps: cps,
    firstUpgradeCost: firstCost,
    firstUpgradeAffordableImmediately: catalog.starterCash >= firstCost,
    oakTrip: catalog.regions[0].tracks[0].baseIncomePerTrip,
    oakSpeed: catalog.regions[0].tracks[0].baseSpeed,
    milestoneLv25: calcLevelMilestoneMultiplier(25),
  };
}
