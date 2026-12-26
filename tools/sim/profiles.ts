export type ProfileId = 'active' | 'casual' | 'adwatcher';

export interface PlayerProfile {
  id: ProfileId;
  label: string;
  summary: string;
  /** Continuous first sitting from launch. */
  firstSessionSec: number;
  /** Length of each later check-in. */
  laterSessionSec: number;
  /** Hours between later check-ins, measured from launch. */
  checkInEveryHours: number;
  buyDelaySec: number;
  tapsPerSec: number;
  dispatchAttend: number;
  watchAds: boolean;
  claimDaily: boolean;
  claimContracts: boolean;
  prestige: boolean;
  horizonSec: number;
}

const MIN = 60;
const HOUR = 3600;

export const PROFILES: Record<ProfileId, PlayerProfile> = {
  active: {
    id: 'active',
    label: 'Active',
    summary:
      'First sitting of 90 minutes, then four 20-minute sessions a day. Taps often, claims contracts and dailies, never watches ads.',
    firstSessionSec: 90 * MIN,
    laterSessionSec: 20 * MIN,
    checkInEveryHours: 6,
    buyDelaySec: 1.2,
    tapsPerSec: 0.7,
    dispatchAttend: 0.88,
    watchAds: false,
    claimDaily: true,
    claimContracts: true,
    prestige: true,
    horizonSec: 10 * 24 * HOUR,
  },
  casual: {
    id: 'casual',
    label: 'Casual',
    summary:
      'Checks in 3 times a day for about 10 minutes. Collects offline earnings, claims dailies, rarely taps, never watches ads.',
    firstSessionSec: 12 * MIN,
    laterSessionSec: 10 * MIN,
    checkInEveryHours: 8,
    buyDelaySec: 3.5,
    tapsPerSec: 0.15,
    dispatchAttend: 0.7,
    watchAds: false,
    claimDaily: true,
    claimContracts: true,
    prestige: true,
    horizonSec: 14 * 24 * HOUR,
  },
  adwatcher: {
    id: 'adwatcher',
    label: 'Ad-watcher',
    summary:
      'Same 3 daily check-ins as Casual, plus every rewarded placement: 2× boost, double offline, and instant surge.',
    firstSessionSec: 12 * MIN,
    laterSessionSec: 10 * MIN,
    checkInEveryHours: 8,
    buyDelaySec: 3.2,
    tapsPerSec: 0.2,
    dispatchAttend: 0.75,
    watchAds: true,
    claimDaily: true,
    claimContracts: true,
    prestige: true,
    horizonSec: 14 * 24 * HOUR,
  },
};

export function isInSession(profile: PlayerProfile, wallSec: number): boolean {
  if (wallSec < profile.firstSessionSec) return true;
  const period = profile.checkInEveryHours * 3600;
  if (wallSec < period) return false;
  return wallSec % period < profile.laterSessionSec;
}

export function secondsUntilSessionChange(profile: PlayerProfile, wallSec: number): number {
  if (wallSec < profile.firstSessionSec) {
    return Math.max(0.25, profile.firstSessionSec - wallSec);
  }
  const period = profile.checkInEveryHours * 3600;
  if (isInSession(profile, wallSec)) {
    return Math.max(0.25, profile.laterSessionSec - (wallSec % period));
  }
  if (wallSec < period) {
    return Math.max(0.25, period - wallSec);
  }
  const into = wallSec % period;
  return Math.max(0.25, period - into);
}
