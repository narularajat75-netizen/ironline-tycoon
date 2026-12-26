/**
 * Optional number overlay for pacing what-if runs.
 * Live game files stay untouched; recommended values live in recommended.json.
 */

import type {
  ContractDef,
  DailyRewardDef,
  FactoryDef,
  ManagerDef,
  RegionDef,
  TrackDef,
} from '../../src/core/types.ts';
import { CONTRACTS, DAILY_REWARDS, MANAGERS, REGIONS } from '../../src/data/gameData.ts';
import { REWARDED_AD_MAP } from '../../src/monetization/catalog.ts';

export interface NumberPatch {
  [key: string]: number | undefined;
}

export interface EconomyOverlay {
  starterCash?: number;
  offlineEfficiency?: number;
  prestigeThreshold?: number;
  managerRankGrowth?: number;
  regions?: Record<string, NumberPatch>;
  tracks?: Record<string, NumberPatch>;
  factories?: Record<string, NumberPatch>;
  managers?: Record<string, NumberPatch>;
  contracts?: Record<string, NumberPatch>;
  dailyRewards?: Record<string, NumberPatch>;
  ads?: Record<string, NumberPatch>;
}

export interface AdSimDef {
  boostSeconds: number;
  boostDailyCap: number;
  boostCooldownSec: number;
  surgeSeconds: number;
  surgeMultiplier: number;
  surgeDailyCap: number;
  surgeCooldownSec: number;
}

export interface EconomyCatalog {
  starterCash: number;
  offlineEfficiency: number;
  prestigeThreshold: number;
  managerRankGrowth: number;
  regions: RegionDef[];
  managers: ManagerDef[];
  contracts: ContractDef[];
  dailyRewards: DailyRewardDef[];
  ads: AdSimDef;
}

function cloneRegions(src: readonly RegionDef[]): RegionDef[] {
  return src.map((region) => ({
    ...region,
    palette: { ...region.palette },
    tracks: region.tracks.map((track) => ({ ...track })),
    factories: region.factories.map((factory) => ({ ...factory })),
  }));
}

function applyPatch<T extends object>(target: T, patch: NumberPatch | undefined): void {
  if (!patch) return;
  const rec = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      rec[key] = value;
    }
  }
}

export function loadCatalog(overlay?: EconomyOverlay | null): EconomyCatalog {
  const regions = cloneRegions(REGIONS);
  const managers = MANAGERS.map((manager) => ({ ...manager }));
  const contracts = CONTRACTS.map((contract) => ({ ...contract }));
  const dailyRewards = DAILY_REWARDS.map((reward) => ({ ...reward }));
  const boost = REWARDED_AD_MAP.boost_2x_4h;
  const surge = REWARDED_AD_MAP.instant_surge;

  if (overlay?.regions) {
    for (const region of regions) applyPatch(region, overlay.regions[region.id]);
  }
  if (overlay?.tracks) {
    for (const region of regions) {
      for (const track of region.tracks) applyPatch(track as TrackDef, overlay.tracks[track.id]);
    }
  }
  if (overlay?.factories) {
    for (const region of regions) {
      for (const factory of region.factories) {
        applyPatch(factory as FactoryDef, overlay.factories[factory.id]);
      }
    }
  }
  if (overlay?.managers) {
    for (const manager of managers) applyPatch(manager, overlay.managers[manager.id]);
  }
  if (overlay?.contracts) {
    for (const contract of contracts) applyPatch(contract, overlay.contracts[contract.id]);
  }
  if (overlay?.dailyRewards) {
    for (const reward of dailyRewards) {
      applyPatch(reward, overlay.dailyRewards[String(reward.day)]);
    }
  }

  const ads: AdSimDef = {
    boostSeconds: boost.reward.boostSeconds ?? 4 * 3600,
    boostDailyCap: boost.dailyCap ?? 6,
    boostCooldownSec: boost.cooldownSec,
    surgeSeconds: surge.reward.triggerSurgeSeconds ?? 180,
    surgeMultiplier: surge.reward.surgeIncomeMultiplier ?? 3,
    surgeDailyCap: surge.dailyCap ?? 8,
    surgeCooldownSec: surge.cooldownSec,
  };
  if (overlay?.ads) {
    applyPatch(ads, overlay.ads.boost_2x_4h);
    applyPatch(ads, overlay.ads.instant_surge);
    applyPatch(ads, overlay.ads.global);
  }

  return {
    starterCash: overlay?.starterCash ?? 25,
    offlineEfficiency: overlay?.offlineEfficiency ?? 0.75,
    prestigeThreshold: overlay?.prestigeThreshold ?? 1_000_000,
    managerRankGrowth: overlay?.managerRankGrowth ?? 2.4,
    regions,
    managers,
    contracts,
    dailyRewards,
    ads,
  };
}
