/**
 * Pure O(1) Mathematical Engine for Ironline Tycoon: Rail Empire.
 *
 * Design guarantees:
 * - Zero dependency on `src/data/gameData.ts` (accepts types & numeric params only).
 * - Zero loops for bulk cost & max-affordable calculations (closed-form geometric series).
 * - Zero NaN / Infinity propagation; defensive clamping on negative/invalid inputs.
 * - All `*Pct` arguments are decimal fractions (e.g. `0.25` represents `+25%` or `25%` discount).
 */

import type {
  ActiveEvent,
  BulkMode,
  FactoryDef,
  ManagerDef,
  RegionDef,
  RegionId,
  SaveStateV1,
} from '../core/types.ts';

export const ECONOMY_CONSTANTS = {
  /** Max visible trains allowed per single track (16 tracks * 25 = 400 max). */
  MAX_TRAINS_PER_TRACK: 25,
  /** Hard cap on combined upgrade discounts (prevents free/negative upgrades). */
  MAX_DISCOUNT_PCT: 0.75,
  /** Maximum bulk purchase count returned by MAX mode in a single command. */
  MAX_BULK_COUNT: 1_000_000,
  /** Free tier offline accumulation cap in hours. */
  FREE_OFFLINE_CAP_HOURS: 8,
  /** VIP Rail Pass offline accumulation cap in hours. */
  VIP_OFFLINE_CAP_HOURS: 24,
  /** Maximum bonus offline cap hours stackable from managers. */
  MAX_OFFLINE_EXTRA_CAP_HOURS: 48,
  /** Offline earnings efficiency multiplier relative to active play. */
  OFFLINE_EFFICIENCY: 0.75,
  /** Passive income multiplier granted by VIP Rail Pass. */
  VIP_INCOME_MULT: 2.0,
  /** Speed multiplier during active tap / steam overdrive. */
  OVERDRIVE_SPEED_MULT: 1.6,
  /** Maximum multiplicative speed bonus allowed from managers (+500%). */
  MAX_MANAGER_SPEED_PCT: 5.0,
  /** Absolute track speed ceiling in track lengths/sec (prevents visual tunneling). */
  MAX_TRACK_SPEED: 4.0,
  /** Default runCash required for the first IPO Rail Baron share ($1M). */
  DEFAULT_IPO_THRESHOLD: 1_000_000,
  /** Additive bonus per IPO share (+10% multiplicative per share). */
  SHARE_BONUS_PCT: 0.1,
  /** Minimum cash floor multiplier for contract rewards. */
  DEFAULT_CONTRACT_FLOOR: 150,
} as const;

/**
 * Level thresholds at which an additional visible train joins a track.
 * Index + 1 equals the resulting train count (length 25).
 */
export const TRAIN_MILESTONE_LEVELS: readonly number[] = [
  1, 5, 10, 20, 35, 50, 75, 100, 125, 150, 175, 200, 230, 260, 290, 325, 360,
  400, 440, 480, 525, 575, 625, 675, 750,
];

/** Compact money suffixes covering 10^0 through 10^27 (< 1e30). */
const MONEY_SUFFIXES: readonly string[] = [
  '',
  'K',
  'M',
  'B',
  'T',
  'Qa',
  'Qi',
  'Sx',
  'Sp',
  'Oc',
];

/**
 * Soft milestone multipliers applied to `calcPrestigeMultiplier`.
 * Checked from highest to lowest for O(1) lookup.
 */
const PRESTIGE_MILESTONES: readonly { shares: number; mult: number }[] = [
  { shares: 10_000, mult: 3.5 },
  { shares: 1_000, mult: 2.5 },
  { shares: 500, mult: 2.0 },
  { shares: 100, mult: 1.5 },
  { shares: 50, mult: 1.25 },
  { shares: 10, mult: 1.1 },
];

export interface MaxAffordableResult {
  count: number;
  totalCost: number;
}

export interface UpgradeQuote {
  count: number;
  totalCost: number;
  affordable: boolean;
}

export interface OfflineEarningsResult {
  cappedSec: number;
  maxCapSec: number;
  earned: number;
  wasCapped: boolean;
}

export interface RegionEconomyModifiers {
  factoryBonusPct: number;
  managerValuePct: number;
  managerSpeedPct: number;
  upgradeDiscountPct: number;
  hasAutoDispatch: boolean;
}

/** Returns `n` if finite and > 0, otherwise `0`. */
function safeNonNeg(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Clamps `n` to `[min, max]`, returning `min` when `n` is non-finite. */
function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

/** Caps finite overflow cleanly at `Number.MAX_VALUE`. */
function capFinite(n: number): number {
  if (Number.isNaN(n) || n <= 0) return 0;
  return Number.isFinite(n) ? n : Number.MAX_VALUE;
}

/**
 * Formats cash values cleanly for portrait mobile HUD readouts.
 * Uses compact suffixes `K/M/B/T/Qa/Qi/Sx/Sp/Oc` below `1e30` and scientific
 * notation at or above `1e30`. Safely handles `NaN`, `Infinity`, and negatives.
 */
export function formatMoney(n: number): string {
  if (Number.isNaN(n)) return '$0';
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '-∞';

  const negative = n < 0;
  const abs = Math.abs(n);
  const sign = negative ? '-' : '';

  if (abs === 0) return '$0';

  if (abs < 1000) {
    if (abs < 100 && Math.abs(abs - Math.round(abs)) > 1e-6) {
      return `${sign}$${abs.toFixed(2)}`;
    }
    return `${sign}$${Math.round(abs)}`;
  }

  if (abs >= 1e30) {
    return `${sign}$${abs.toExponential(2).replace('e+', 'e')}`;
  }

  let tier = Math.floor(Math.log10(abs) / 3);
  if (tier >= MONEY_SUFFIXES.length) tier = MONEY_SUFFIXES.length - 1;

  let scaled = abs / Math.pow(10, tier * 3);
  let decimals = scaled < 100 ? 2 : 1;

  // Handle rounding rollover (e.g. 999.999K -> 1.00M) without overflowing suffix table.
  const rounded = Number(scaled.toFixed(decimals));
  if (rounded >= 1000) {
    tier += 1;
    if (tier >= MONEY_SUFFIXES.length) {
      return `${sign}$${abs.toExponential(2).replace('e+', 'e')}`;
    }
    scaled = abs / Math.pow(10, tier * 3);
    decimals = 2;
  }

  return `${sign}$${scaled.toFixed(decimals)}${MONEY_SUFFIXES[tier]}`;
}

/**
 * Closed-form O(1) geometric series cost for purchasing `count` consecutive
 * levels starting from `currentLevel`. Zero loops.
 *
 * `discountPct` is a decimal fraction in `[0, MAX_DISCOUNT_PCT]` (e.g. `0.2` = 20% off).
 */
export function calcBulkCost(
  baseCost: number,
  growth: number,
  currentLevel: number,
  count: number,
  discountPct: number,
): number {
  const safeBase = safeNonNeg(baseCost);
  const safeCount = Math.floor(safeNonNeg(count));
  if (safeBase === 0 || safeCount === 0) return 0;

  const safeLevel = Math.floor(safeNonNeg(currentLevel));
  const safeDiscount = clamp(discountPct, 0, ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT);
  const discountedBase = safeBase * (1 - safeDiscount);
  const g = Number.isFinite(growth) && growth > 0 ? growth : 1;

  let rawCost: number;
  if (Math.abs(g - 1) < 1e-12) {
    rawCost = discountedBase * safeCount;
  } else {
    const startCost = discountedBase * Math.pow(g, safeLevel);
    if (!Number.isFinite(startCost)) return Number.MAX_VALUE;
    const ratio =
      Math.abs(g - 1) < 1e-4
        ? Math.expm1(safeCount * Math.log1p(g - 1)) / (g - 1)
        : (Math.pow(g, safeCount) - 1) / (g - 1);
    if (!Number.isFinite(ratio)) return Number.MAX_VALUE;
    rawCost = startCost * ratio;
  }

  if (!Number.isFinite(rawCost)) return Number.MAX_VALUE;
  // Tiny epsilon prevents exact integer values like 100.00000000000001 from rounding up.
  return Math.max(0, Math.ceil(rawCost - 1e-9));
}

/**
 * Closed-form O(1) inverse geometric series computing the maximum number of
 * levels affordable with `cash`. Zero loops.
 */
export function calcMaxAffordable(
  baseCost: number,
  growth: number,
  currentLevel: number,
  cash: number,
  discountPct: number,
): MaxAffordableResult {
  const safeBase = safeNonNeg(baseCost);
  const safeCash = safeNonNeg(cash);
  if (safeBase === 0 || safeCash === 0) {
    return { count: 0, totalCost: 0 };
  }

  const safeLevel = Math.floor(safeNonNeg(currentLevel));
  const safeDiscount = clamp(discountPct, 0, ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT);
  const discountedBase = safeBase * (1 - safeDiscount);
  const g = Number.isFinite(growth) && growth > 0 ? growth : 1;
  const maxN = ECONOMY_CONSTANTS.MAX_BULK_COUNT;

  let count: number;
  if (Math.abs(g - 1) < 1e-12) {
    count = Math.min(maxN, Math.floor(safeCash / discountedBase));
  } else {
    const startCost = discountedBase * Math.pow(g, safeLevel);
    if (!Number.isFinite(startCost) || startCost <= 0) {
      return { count: 0, totalCost: 0 };
    }
    const lnG = Math.log1p(g - 1);
    const arg = (safeCash * (g - 1)) / startCost + 1;

    if (g > 1) {
      if (startCost > safeCash + 1e-9) {
        return { count: 0, totalCost: 0 };
      }
      const rawCount =
        Number.isFinite(arg) && arg > 0
          ? Math.log(arg) / lnG
          : (Math.log(safeCash) + Math.log(g - 1) - Math.log(discountedBase) - safeLevel * lnG) /
            lnG;
      count = Math.min(maxN, Math.max(0, Math.floor(safeNonNeg(rawCount))));
    } else {
      // Defensive handling for rare decaying cost growth (0 < g < 1).
      count =
        arg <= 0
          ? maxN
          : Math.min(maxN, Math.max(0, Math.floor(Math.log(arg) / lnG)));
    }
  }

  // Guaranteed O(1) single-step rounding verification to match calcBulkCost's ceil().
  let totalCost = calcBulkCost(safeBase, g, safeLevel, count, safeDiscount);
  if (count > 0 && totalCost > safeCash) {
    count -= 1;
    totalCost = calcBulkCost(safeBase, g, safeLevel, count, safeDiscount);
  } else if (count < maxN) {
    const nextCost = calcBulkCost(safeBase, g, safeLevel, count + 1, safeDiscount);
    if (nextCost > 0 && nextCost <= safeCash) {
      count += 1;
      totalCost = nextCost;
    }
  }

  return { count, totalCost: count > 0 ? totalCost : 0 };
}

/**
 * Generates an upgrade purchase quote for `x1`, `x10`, `x100`, or `MAX`.
 * In `MAX` mode when nothing is affordable, returns the `x1` price with
 * `affordable: false` so UI buttons never display `$0`.
 */
export function calcUpgradeQuote(
  baseCost: number,
  growth: number,
  currentLevel: number,
  cash: number,
  mode: BulkMode,
  discountPct: number,
): UpgradeQuote {
  const safeBase = safeNonNeg(baseCost);
  const safeCash = safeNonNeg(cash);
  const safeDiscount = clamp(discountPct, 0, ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT);

  if (safeBase === 0) {
    return {
      count: mode === 'MAX' ? 1 : Math.floor(safeNonNeg(mode)),
      totalCost: 0,
      affordable: false,
    };
  }

  if (mode === 'MAX') {
    const max = calcMaxAffordable(safeBase, growth, currentLevel, safeCash, safeDiscount);
    if (max.count > 0) {
      return { count: max.count, totalCost: max.totalCost, affordable: true };
    }
    const oneCost = calcBulkCost(safeBase, growth, currentLevel, 1, safeDiscount);
    return { count: 1, totalCost: oneCost, affordable: false };
  }

  const count = Math.floor(safeNonNeg(mode));
  if (count === 0) {
    return { count: 0, totalCost: 0, affordable: false };
  }

  const totalCost = calcBulkCost(safeBase, growth, currentLevel, count, safeDiscount);
  return {
    count,
    totalCost,
    affordable: totalCost > 0 && safeCash >= totalCost,
  };
}

/**
 * Returns the number of visible trains assigned to a track for its level.
 * Starts at 1 train, adding visible locomotives at Lv 5, 10, 20, 35, 50, 75, 100...
 * and capping at 25 trains per track.
 */
export function calcTrainsForLevel(level: number): number {
  const safeLevel = Math.floor(safeNonNeg(level));
  if (safeLevel < TRAIN_MILESTONE_LEVELS[1]) return 1;
  if (safeLevel >= TRAIN_MILESTONE_LEVELS[TRAIN_MILESTONE_LEVELS.length - 1]) {
    return ECONOMY_CONSTANTS.MAX_TRAINS_PER_TRACK;
  }

  // O(log 25) <= 5 comparisons, zero allocations.
  let lo = 0;
  let hi = TRAIN_MILESTONE_LEVELS.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (TRAIN_MILESTONE_LEVELS[mid] <= safeLevel) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best + 1;
}

/**
 * Milestone power-spike multiplier at Lv 25, 50, 100, 150, 200+.
 * Gives tycoon upgrades rewarding burst moments without runaway scaling.
 */
export function calcLevelMilestoneMultiplier(level: number): number {
  const safeLevel = Math.floor(safeNonNeg(level));
  if (safeLevel < 25) return 1;
  if (safeLevel < 50) return 1.5;
  if (safeLevel < 100) return 2;
  if (safeLevel < 150) return 3;
  if (safeLevel < 200) return 4;
  return Math.min(20, 4 + Math.floor((safeLevel - 150) / 50));
}

/**
 * Computes multiplicative global prestige bonus from Rail Baron IPO shares.
 * Each share adds +10% (`1 + shares * 0.10`), multiplied by a soft milestone
 * bonus at 10 / 50 / 100 / 500 / 1,000 / 10,000 shares.
 */
export function calcPrestigeMultiplier(shares: number): number {
  const safeShares = Math.floor(safeNonNeg(shares));
  const baseMult = 1 + safeShares * ECONOMY_CONSTANTS.SHARE_BONUS_PCT;

  let milestoneMult = 1;
  for (let i = 0; i < PRESTIGE_MILESTONES.length; i += 1) {
    if (safeShares >= PRESTIGE_MILESTONES[i].shares) {
      milestoneMult = PRESTIGE_MILESTONES[i].mult;
      break;
    }
  }

  return capFinite(baseMult * milestoneMult);
}

/**
 * Computes IPO Rail Baron shares earnable if the player prestiges now.
 *
 * Uses `floor(sqrt(runCash / threshold))` per run because `runCash` resets to 0
 * on IPO prestige: subtracting `currentShares` from a reset counter would create
 * a post-IPO progression wall, whereas `sqrt(runCash / threshold)` naturally
 * self-stabilizes (each run earns sub-linearly more shares relative to existing
 * share count). `currentShares` is sanitized and used to guard against exceeding
 * `Number.MAX_SAFE_INTEGER`.
 */
export function calcPendingIpoShares(
  runCash: number,
  currentShares: number,
  threshold: number = ECONOMY_CONSTANTS.DEFAULT_IPO_THRESHOLD,
): number {
  const safeRunCash = safeNonNeg(runCash);
  const safeCurrentShares = Math.floor(safeNonNeg(currentShares));
  const safeThreshold =
    Number.isFinite(threshold) && threshold > 0
      ? threshold
      : ECONOMY_CONSTANTS.DEFAULT_IPO_THRESHOLD;

  const rawPending = Math.floor(Math.sqrt(safeRunCash / safeThreshold));
  if (!Number.isFinite(rawPending) || rawPending <= 0) return 0;

  const remainingSafeHeadroom = Math.max(0, Number.MAX_SAFE_INTEGER - safeCurrentShares);
  return Math.min(rawPending, remainingSafeHeadroom);
}

/**
 * Inverse helper for IPO progress bars: total `runCash` needed in a single run
 * to earn `targetShares` on prestige.
 */
export function calcCashForIpoShares(
  targetShares: number,
  threshold: number = ECONOMY_CONSTANTS.DEFAULT_IPO_THRESHOLD,
): number {
  const safeShares = Math.ceil(safeNonNeg(targetShares));
  if (safeShares === 0) return 0;
  const safeThreshold =
    Number.isFinite(threshold) && threshold > 0
      ? threshold
      : ECONOMY_CONSTANTS.DEFAULT_IPO_THRESHOLD;
  return capFinite(safeShares * safeShares * safeThreshold);
}

/**
 * Total cash payout for a single completed cycle of a track's active train fleet.
 * Note: `trainCount` is already factored in here; multiply directly by
 * `calcTrackSpeed(...)` (do NOT multiply by `trainCount` a second time).
 */
export function calcTrackIncomePerTrip(
  baseIncome: number,
  level: number,
  trainCount: number,
  regionMult: number,
  factoryBonusPct: number,
  managerValuePct: number,
  prestigeShares: number,
  eventMult: number,
  boostMult: number,
  vipActive: boolean,
): number {
  const safeBase = safeNonNeg(baseIncome);
  const safeLevel = Math.floor(safeNonNeg(level));
  const safeTrains = Math.min(
    ECONOMY_CONSTANTS.MAX_TRAINS_PER_TRACK,
    Math.floor(safeNonNeg(trainCount)),
  );
  if (safeBase === 0 || safeLevel === 0 || safeTrains === 0) return 0;

  const safeRegionMult = safeNonNeg(regionMult);
  const factoryMult = 1 + safeNonNeg(factoryBonusPct);
  const managerMult = 1 + safeNonNeg(managerValuePct);
  const prestigeMult = calcPrestigeMultiplier(prestigeShares);
  const safeEventMult =
    Number.isFinite(eventMult) && eventMult >= 0 ? Math.min(eventMult, 10) : 1;
  const safeBoostMult =
    Number.isFinite(boostMult) && boostMult > 0 ? Math.min(boostMult, 10) : 1;
  const vipMult = vipActive ? ECONOMY_CONSTANTS.VIP_INCOME_MULT : 1;
  const levelFactor = safeLevel * calcLevelMilestoneMultiplier(safeLevel);

  return capFinite(
    safeBase *
      levelFactor *
      safeTrains *
      safeRegionMult *
      factoryMult *
      managerMult *
      prestigeMult *
      safeEventMult *
      safeBoostMult *
      vipMult,
  );
}

/**
 * Effective track speed in normalized track lengths per second.
 * Uses soft logarithmic level scaling + hard visual ceiling so late-game
 * locomotives feel snappy without teleporting across the diorama.
 */
export function calcTrackSpeed(
  baseSpeed: number,
  level: number,
  managerSpeedPct: number,
  overdriveActive: boolean,
): number {
  const safeBase = safeNonNeg(baseSpeed);
  if (safeBase === 0) return 0;

  const safeLevel = Math.max(1, Math.floor(safeNonNeg(level)));
  const levelSpeedMult = 1 + Math.min(1.5, Math.log1p(safeLevel - 1) * 0.18);
  const managerMult = 1 + clamp(managerSpeedPct, 0, ECONOMY_CONSTANTS.MAX_MANAGER_SPEED_PCT);
  const overdriveMult = overdriveActive ? ECONOMY_CONSTANTS.OVERDRIVE_SPEED_MULT : 1;

  return Math.min(
    ECONOMY_CONSTANTS.MAX_TRACK_SPEED,
    capFinite(safeBase * levelSpeedMult * managerMult * overdriveMult),
  );
}

/**
 * Calculates clamped offline earnings using 75% efficiency relative to active play.
 * - Free cap: 8 hours (+ manager bonus hours)
 * - VIP cap: 24 hours (+ manager bonus hours)
 * - Anti-exploit: negative, `NaN`, or `Infinity` elapsed seconds yield `$0`.
 */
export function calcOfflineEarnings(
  cashPerSec: number,
  elapsedSec: number,
  vipActive: boolean,
  extraCapHours: number,
): OfflineEarningsResult {
  const safeCps = safeNonNeg(cashPerSec);
  const safeElapsed = safeNonNeg(elapsedSec);
  const safeExtraHours = clamp(
    extraCapHours,
    0,
    ECONOMY_CONSTANTS.MAX_OFFLINE_EXTRA_CAP_HOURS,
  );
  const baseCapHours = vipActive
    ? ECONOMY_CONSTANTS.VIP_OFFLINE_CAP_HOURS
    : ECONOMY_CONSTANTS.FREE_OFFLINE_CAP_HOURS;
  const maxCapSec = (baseCapHours + safeExtraHours) * 3600;
  const cappedSec = Math.min(safeElapsed, maxCapSec);
  const wasCapped = safeElapsed > maxCapSec;
  const earned = capFinite(safeCps * cappedSec * ECONOMY_CONSTANTS.OFFLINE_EFFICIENCY);

  return { cappedSec, maxCapSec, earned, wasCapped };
}

/** Computes total additive cargo value bonus from all unlocked factories in a region. */
export function calcFactoryBonusPct(
  factories: readonly FactoryDef[],
  state: SaveStateV1,
): number {
  let bonus = 0;
  for (let i = 0; i < factories.length; i += 1) {
    const f = factories[i];
    const fs = state.factories[f.id];
    if (fs && fs.unlocked && fs.level > 0) {
      bonus += safeNonNeg(f.baseBonusPct) * Math.floor(safeNonNeg(fs.level));
    }
  }
  return capFinite(bonus);
}

/** Aggregates all active regional & global manager modifiers for a given region. */
export function calcRegionModifiers(
  region: RegionDef,
  managers: readonly ManagerDef[],
  state: SaveStateV1,
  activeEvent?: ActiveEvent | null,
): RegionEconomyModifiers {
  let managerValuePct = 0;
  let managerSpeedPct = 0;
  let managerDiscountPct = 0;
  let hasAutoDispatch = false;

  for (let i = 0; i < managers.length; i += 1) {
    const m = managers[i];
    if (m.regionId !== region.id && m.regionId !== 'global') continue;
    const rank = Math.floor(safeNonNeg(state.managers[m.id] ?? 0));
    if (rank <= 0) continue;

    const clampedRank = Math.min(rank, Math.max(1, Math.floor(safeNonNeg(m.maxRank))));
    const totalBonus = safeNonNeg(m.bonusPerRank) * clampedRank;

    switch (m.role) {
      case 'auto_dispatch':
        hasAutoDispatch = true;
        break;
      case 'cargo_value':
        managerValuePct += totalBonus;
        break;
      case 'speed_boost':
        managerSpeedPct += totalBonus;
        break;
      case 'upgrade_discount':
        managerDiscountPct += totalBonus;
        break;
      case 'offline_cap':
      case 'surge_chance':
        break;
    }
  }

  const eventDiscount =
    activeEvent && activeEvent.remainingSec > 0 ? safeNonNeg(activeEvent.upgradeDiscount) : 0;

  return {
    factoryBonusPct: calcFactoryBonusPct(region.factories, state),
    managerValuePct: capFinite(managerValuePct),
    managerSpeedPct: clamp(managerSpeedPct, 0, ECONOMY_CONSTANTS.MAX_MANAGER_SPEED_PCT),
    upgradeDiscountPct: clamp(
      managerDiscountPct + eventDiscount,
      0,
      ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT,
    ),
    hasAutoDispatch,
  };
}

/** Computes total extra offline cap hours granted by hired `offline_cap` managers. */
export function calcOfflineExtraCapHours(
  managers: readonly ManagerDef[],
  state: SaveStateV1,
): number {
  let hours = 0;
  for (let i = 0; i < managers.length; i += 1) {
    const m = managers[i];
    if (m.role !== 'offline_cap') continue;
    const rank = Math.floor(safeNonNeg(state.managers[m.id] ?? 0));
    if (rank <= 0) continue;
    const clampedRank = Math.min(rank, Math.max(1, Math.floor(safeNonNeg(m.maxRank))));
    hours += safeNonNeg(m.bonusPerRank) * clampedRank;
  }
  return clamp(hours, 0, ECONOMY_CONSTANTS.MAX_OFFLINE_EXTRA_CAP_HOURS);
}

/** Computes additive surge trigger chance bonus from hired `surge_chance` managers. */
export function calcSurgeChanceBonus(
  managers: readonly ManagerDef[],
  state: SaveStateV1,
): number {
  let bonus = 0;
  for (let i = 0; i < managers.length; i += 1) {
    const m = managers[i];
    if (m.role !== 'surge_chance') continue;
    const rank = Math.floor(safeNonNeg(state.managers[m.id] ?? 0));
    if (rank <= 0) continue;
    const clampedRank = Math.min(rank, Math.max(1, Math.floor(safeNonNeg(m.maxRank))));
    bonus += safeNonNeg(m.bonusPerRank) * clampedRank;
  }
  return clamp(bonus, 0, 0.5);
}

/**
 * Pure helper computing effective empire-wide steady-state `cash / sec`.
 * Safe against missing tracks/regions in older saves.
 */
export function calcTotalCashPerSec(
  state: SaveStateV1,
  regions: readonly RegionDef[],
  managers: readonly ManagerDef[],
  activeEvent?: ActiveEvent | null,
  overdriveActive: boolean = false,
): number {
  const eventMult =
    activeEvent && activeEvent.remainingSec > 0 ? activeEvent.incomeMultiplier : 1;
  const boostMult = state.activeBoostSec > 0 ? 2 : 1;
  let totalCps = 0;

  for (let r = 0; r < regions.length; r += 1) {
    const region = regions[r];
    if (!state.unlockedRegions.includes(region.id)) continue;

    const mods = calcRegionModifiers(region, managers, state, activeEvent);
    for (let t = 0; t < region.tracks.length; t += 1) {
      const trackDef = region.tracks[t];
      const trackState = state.tracks[trackDef.id];
      if (!trackState || !trackState.unlocked || trackState.level <= 0) continue;

      const tripIncome = calcTrackIncomePerTrip(
        trackDef.baseIncomePerTrip,
        trackState.level,
        Math.max(1, trackState.trainCount || calcTrainsForLevel(trackState.level)),
        region.baseIncomeMultiplier,
        mods.factoryBonusPct,
        mods.managerValuePct,
        state.prestigeShares,
        eventMult,
        boostMult,
        state.entitlements.vipActive,
      );
      const speed = calcTrackSpeed(
        trackDef.baseSpeed,
        trackState.level,
        mods.managerSpeedPct,
        overdriveActive,
      );
      totalCps += tripIncome * speed;
    }
  }

  return capFinite(totalCps);
}

/** Helper computing contract reward payout with an early-game minimum floor. */
export function calcContractCashReward(
  cashPerSec: number,
  rewardCashMult: number,
  minFloor: number = ECONOMY_CONSTANTS.DEFAULT_CONTRACT_FLOOR,
): number {
  const scaled = safeNonNeg(cashPerSec) * safeNonNeg(rewardCashMult);
  return capFinite(Math.max(safeNonNeg(minFloor), scaled));
}

/** Returns region-scoped discount fraction given a `RegionId` lookup. */
export function calcEffectiveDiscount(
  regionId: RegionId,
  managers: readonly ManagerDef[],
  state: SaveStateV1,
  activeEvent?: ActiveEvent | null,
): number {
  let discount =
    activeEvent && activeEvent.remainingSec > 0 ? safeNonNeg(activeEvent.upgradeDiscount) : 0;

  for (let i = 0; i < managers.length; i += 1) {
    const m = managers[i];
    if (m.role !== 'upgrade_discount') continue;
    if (m.regionId !== regionId && m.regionId !== 'global') continue;
    const rank = Math.floor(safeNonNeg(state.managers[m.id] ?? 0));
    if (rank <= 0) continue;
    const clampedRank = Math.min(rank, Math.max(1, Math.floor(safeNonNeg(m.maxRank))));
    discount += safeNonNeg(m.bonusPerRank) * clampedRank;
  }

  return clamp(discount, 0, ECONOMY_CONSTANTS.MAX_DISCOUNT_PCT);
}
