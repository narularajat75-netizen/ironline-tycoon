import './ui/styles.css';
import { GameEngine } from './game/GameEngine.ts';
import { BillingService } from './monetization/BillingService.ts';
import { adRevenueManager } from './monetization/AdRevenueManager.ts';
import { installNativeAdMobBridge } from './monetization/nativeAdMobBridge.ts';
import { GameUI } from './ui/GameUI.ts';

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('Missing #app root element');
  }

  await installNativeAdMobBridge();

  const engine = new GameEngine();
  const billing = new BillingService();

  const ui = new GameUI(root, engine, billing, {
    onAdOffered: (placementId) => {
      adRevenueManager.recordOfferShown(placementId);
    },
    onAdTapped: (placementId) => {
      adRevenueManager.recordOfferTapped(placementId);
    },
    onAdCompleted: (placementId, instantClaim) => {
      if (!instantClaim) {
        adRevenueManager.recordAdCompleted(placementId);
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
  });

  engine.start();

  // Expose lightweight debug handle for QA browser profiling
  (window as unknown as Record<string, unknown>).__IRONLINE__ = {
    engine,
    billing,
    adRevenueManager,
    ui,
  };

  window.addEventListener('beforeunload', () => {
    ui.destroy();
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
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
