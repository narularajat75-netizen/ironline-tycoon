import './ui/styles.css';
import { GameEngine } from './game/GameEngine.ts';
import { BillingService } from './monetization/BillingService.ts';
import { adRevenueManager } from './monetization/AdRevenueManager.ts';
import { installNativeAdMobBridge } from './monetization/nativeAdMobBridge.ts';
import { GameUI } from './ui/GameUI.ts';
import { AdDirector } from './monetization/ads/AdDirector.ts';
import { CrazyGamesAdProvider } from './monetization/ads/CrazyGamesAdProvider.ts';
import { detectAdPortal, portalAllowsServiceWorker } from './monetization/ads/portalDetect.ts';
import { audioEngine } from './audio/AudioEngine.ts';

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('Missing #app root element');
  }

  await installNativeAdMobBridge();

  const billing = new BillingService();
  const engine = new GameEngine();

  if (billing.adProvider.portal === 'crazygames') {
    billing.adProvider.notifyLoadingStart?.();
  }

  await billing.initialize();

  if (!billing.adProvider.isSandbox) {
    const source =
      billing.adPortal === 'crazygames'
        ? 'crazygames'
        : billing.adPortal === 'gamedistribution'
          ? 'gamedistribution'
          : 'admob';
    adRevenueManager.setLiveAds(source, false);
  }

  if (billing.adProvider instanceof CrazyGamesAdProvider) {
    billing.adProvider.onMuteChange((muted) => audioEngine.setPortalMuted(muted));
  }

  let ui: GameUI | null = null;
  const director = new AdDirector({
    engine,
    provider: billing.adProvider,
    onPauseUi: (paused, reason) => {
      ui?.setPauseOverlay(paused, reason);
    },
  });

  ui = new GameUI(root, engine, billing, {
    portal: billing.adPortal,
    onAdOffered: (placementId) => {
      adRevenueManager.recordOfferShown(placementId);
    },
    onAdTapped: (placementId) => {
      adRevenueManager.recordOfferTapped(placementId);
    },
    onAdCompleted: (placementId, instantClaim) => {
      if (!instantClaim) {
        adRevenueManager.recordAdCompleted(placementId, {
          skipSandboxIlrd: !billing.adProvider.isSandbox,
        });
      }
    },
    onAdCanceled: (placementId) => {
      adRevenueManager.recordAdCanceled(placementId);
    },
    getAdRevenueSummary: () => {
      const snap = adRevenueManager.getSnapshot();
      return {
        impressions: snap.todayUtc.impressionsCompleted,
        estRevenueUsd: snap.todayUtc.estimatedRevenueUsd,
        arpdauUsd: snap.todayUtc.estimatedArpdauUsd,
      };
    },
    requestMidgame: () => director.runMidgameBreak(),
    onPortalPlay: async () => {
      await director.runPrerollIfRequired();
      engine.start();
      director.gameplayStart();
    },
    onGameplayBreak: () => {
      director.acknowledgeResumeGate();
    },
  });

  director.loadingStop();

  if (billing.adPortal !== 'gamedistribution') {
    engine.start();
    director.gameplayStart();
  }

  (window as unknown as Record<string, unknown>).__IRONLINE__ = {
    engine,
    billing,
    adRevenueManager,
    ui,
    director,
  };

  window.addEventListener('beforeunload', () => {
    ui?.destroy();
    engine.destroy();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void boot();
  }, { once: true });
} else {
  void boot();
}

if (
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
) {
  window.addEventListener('load', () => {
    if (!portalAllowsServiceWorker(detectAdPortal())) return;
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
