import { REWARDED_AD_MAP, type RewardedAdPlacementId } from '../catalog.ts';
import { ADMOB_TEST_REWARDED_IDS } from './portalConfig.ts';
import type { AdProvider, RewardedShowResult } from './types.ts';

interface AdMobRewardedBridge {
  initialize(options: { requestConsent: boolean }): Promise<{ initialized: boolean; canRequestAds: boolean }>;
  isRewardedReady(options: { adUnitId: string }): Promise<{ ready: boolean }>;
  preloadRewarded(options: { adUnitId: string }): Promise<{ loaded: boolean }>;
  showRewarded(options: {
    adUnitId: string;
    placementId: RewardedAdPlacementId;
    serverSideVerificationUserId?: string;
    serverSideVerificationCustomData?: string;
  }): Promise<{
    status: 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';
    ssvVerificationId?: string;
    errorMessage?: string;
  }>;
}

interface CommunityAdMobPlugin {
  initialize(options?: { initializeForTesting?: boolean }): Promise<void>;
  prepareRewardVideoAd(options: { adId: string; isTesting?: boolean }): Promise<unknown>;
  showRewardVideoAd(): Promise<{ type?: string } | void>;
}

interface CapacitorLike {
  getPlatform?: () => 'ios' | 'android' | 'web';
  Plugins?: {
    AdMobRewarded?: AdMobRewardedBridge;
    AdMob?: CommunityAdMobPlugin;
  };
}

function getCap(): CapacitorLike | undefined {
  return (globalThis as { Capacitor?: CapacitorLike }).Capacitor;
}

export class AdMobAdProvider implements AdProvider {
  readonly portal = 'admob' as const;
  readonly isSandbox = false;
  private readonly platform: 'ios' | 'android';
  private initialized = false;

  constructor(platform: 'ios' | 'android') {
    this.platform = platform;
  }

  async initialize(): Promise<void> {
    const cap = getCap();
    if (cap?.Plugins?.AdMobRewarded) {
      await cap.Plugins.AdMobRewarded.initialize({ requestConsent: true });
      this.initialized = true;
      return;
    }
    if (cap?.Plugins?.AdMob) {
      await cap.Plugins.AdMob.initialize({ initializeForTesting: true });
      this.initialized = true;
    }
  }

  async isReady(placementId: RewardedAdPlacementId): Promise<boolean> {
    const cap = getCap();
    const adUnitId = this.adUnitId(placementId);
    if (cap?.Plugins?.AdMobRewarded) {
      const { ready } = await cap.Plugins.AdMobRewarded.isRewardedReady({ adUnitId });
      return ready;
    }
    return this.initialized;
  }

  async showRewarded(
    placementId: RewardedAdPlacementId,
    playerId: string,
  ): Promise<RewardedShowResult> {
    const cap = getCap();
    const adUnitId = this.adUnitId(placementId);

    if (cap?.Plugins?.AdMobRewarded) {
      const res = await cap.Plugins.AdMobRewarded.showRewarded({
        adUnitId,
        placementId,
        serverSideVerificationUserId: playerId,
        serverSideVerificationCustomData: JSON.stringify({ placementId, ts: Date.now() }),
      });
      cap.Plugins.AdMobRewarded.preloadRewarded({ adUnitId }).catch(() => {});
      return {
        status: res.status,
        ssvVerificationId: res.ssvVerificationId,
        message:
          res.status === 'rewarded'
            ? 'Reward earned!'
            : res.errorMessage ?? 'Video ended before reward was earned.',
      };
    }

    if (cap?.Plugins?.AdMob) {
      try {
        await cap.Plugins.AdMob.prepareRewardVideoAd({ adId: adUnitId, isTesting: true });
        await cap.Plugins.AdMob.showRewardVideoAd();
        return { status: 'rewarded', message: 'Reward earned!' };
      } catch {
        return { status: 'failed', message: 'AdMob could not show a video right now.' };
      }
    }

    return {
      status: 'failed',
      message: 'AdMob plugin is not installed in this native build yet.',
    };
  }

  private adUnitId(placementId: RewardedAdPlacementId): string {
    const live = REWARDED_AD_MAP[placementId].adUnitIds[this.platform];
    if (live.includes('3940256099942544') || live.includes('REPLACE_ME')) {
      return ADMOB_TEST_REWARDED_IDS[this.platform];
    }
    return live;
  }
}
