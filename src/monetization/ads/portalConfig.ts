/**
 * Portal / store identifiers the owner must fill in before submitting.
 * GitHub Pages and local preview stay on the sandbox provider until these are live.
 */

/** Paste the GameDistribution game hash from https://developer.gamedistribution.com/ */
export const GAMEDISTRIBUTION_GAME_ID = 'REPLACE_WITH_YOUR_GAMEDISTRIBUTION_GAME_ID';

/**
 * Google sample / test AdMob IDs. Safe for development.
 * Replace with live units from the AdMob console before store submission.
 * @see https://developers.google.com/admob/android/test-ads
 */
export const ADMOB_TEST_APP_IDS = {
  android: 'ca-app-pub-3940256099942544~3347511713',
  ios: 'ca-app-pub-3940256099942544~1458002511',
} as const;

export const ADMOB_TEST_REWARDED_IDS = {
  android: 'ca-app-pub-3940256099942544/5224354917',
  ios: 'ca-app-pub-3940256099942544/1712485313',
} as const;

export const CRAZYGAMES_SDK_SRC = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
export const GAMEDISTRIBUTION_SDK_SRC = 'https://html5.api.gamedistribution.com/main.min.js';

export function isPlaceholderGameDistributionId(gameId: string): boolean {
  return !gameId || gameId.startsWith('REPLACE_WITH_');
}
