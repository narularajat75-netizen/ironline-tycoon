/**
 * Registers the existing AdMobRewarded Capacitor bridge using the community
 * AdMob plugin. Native iOS/Android only; the browser keeps the sandbox adapter.
 */

import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  AdmobConsentStatus,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import type { AdMobRewardedBridgeContract } from './BillingService.ts';
import type { RewardedAdPlacementId } from './catalog.ts';

const GOOGLE_TEST_PUBLISHER_PREFIX = 'ca-app-pub-3940256099942544';

interface CapacitorPluginHost {
  Plugins?: Record<string, unknown>;
}

function isGoogleTestAdUnit(adUnitId: string): boolean {
  return adUnitId.startsWith(GOOGLE_TEST_PUBLISHER_PREFIX);
}

function createAdMobRewardedBridge(): AdMobRewardedBridgeContract {
  const readyUnits = new Set<string>();

  return {
    async initialize(options: { requestConsent: boolean }): Promise<{
      initialized: boolean;
      canRequestAds: boolean;
    }> {
      let canRequestAds = true;

      if (options.requestConsent) {
        try {
          const tracking = await AdMob.trackingAuthorizationStatus();
          if (tracking.status === 'notDetermined') {
            await AdMob.requestTrackingAuthorization();
          }
        } catch {
          // ATT is iOS-only; continue with contextual ads if the prompt fails.
        }

        try {
          let consent = await AdMob.requestConsentInfo();
          if (consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED) {
            consent = await AdMob.showConsentForm();
          }
          canRequestAds = consent.canRequestAds !== false;
        } catch {
          canRequestAds = true;
        }
      }

      await AdMob.initialize({
        initializeForTesting: true,
      });

      return { initialized: true, canRequestAds };
    },

    async isRewardedReady(options: { adUnitId: string }): Promise<{ ready: boolean }> {
      return { ready: readyUnits.has(options.adUnitId) };
    },

    async preloadRewarded(options: { adUnitId: string }): Promise<{ loaded: boolean }> {
      try {
        await AdMob.prepareRewardVideoAd({
          adId: options.adUnitId,
          isTesting: isGoogleTestAdUnit(options.adUnitId),
        });
        readyUnits.add(options.adUnitId);
        return { loaded: true };
      } catch {
        readyUnits.delete(options.adUnitId);
        return { loaded: false };
      }
    },

    async showRewarded(options: {
      adUnitId: string;
      placementId: RewardedAdPlacementId;
      serverSideVerificationUserId?: string;
      serverSideVerificationCustomData?: string;
    }): Promise<{
      status: 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';
      ssvVerificationId?: string;
      errorMessage?: string;
    }> {
      if (!readyUnits.has(options.adUnitId)) {
        const loaded = await this.preloadRewarded({ adUnitId: options.adUnitId });
        if (!loaded.loaded) {
          return { status: 'no_fill', errorMessage: 'Rewarded ad is not ready yet.' };
        }
      }

      let earned = false;
      const handles = await Promise.all([
        AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
          earned = true;
        }),
        AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
          readyUnits.delete(options.adUnitId);
        }),
      ]);

      try {
        const ssv = options.serverSideVerificationUserId
          ? {
              userId: options.serverSideVerificationUserId,
              ...(options.serverSideVerificationCustomData
                ? { customData: options.serverSideVerificationCustomData }
                : {}),
            }
          : {
              customData: options.serverSideVerificationCustomData ?? options.placementId,
            };

        await AdMob.prepareRewardVideoAd({
          adId: options.adUnitId,
          isTesting: isGoogleTestAdUnit(options.adUnitId),
          ssv,
        });

        await AdMob.showRewardVideoAd({ adId: options.adUnitId });
        readyUnits.delete(options.adUnitId);
        return earned
          ? { status: 'rewarded' }
          : { status: 'dismissed_early', errorMessage: 'Video ended before reward was earned.' };
      } catch (error) {
        readyUnits.delete(options.adUnitId);
        const message = error instanceof Error ? error.message : 'Rewarded ad failed to show.';
        return { status: 'failed', errorMessage: message };
      } finally {
        await Promise.all(handles.map((handle) => handle.remove()));
      }
    },
  };
}

/** Attach AdMobRewarded on native platforms so BillingService can use real rewarded ads. */
export async function installNativeAdMobBridge(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  const host = (globalThis as { Capacitor?: CapacitorPluginHost }).Capacitor;
  if (!host) return;
  host.Plugins = host.Plugins ?? {};
  if (!host.Plugins.AdMobRewarded) {
    host.Plugins.AdMobRewarded = createAdMobRewardedBridge();
  }
}
