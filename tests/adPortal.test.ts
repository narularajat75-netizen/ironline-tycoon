import { describe, expect, it } from 'vitest';
import { detectAdPortal, portalHidesIap, portalRequiresBreakAds } from '../src/monetization/ads/portalDetect.ts';
import { SandboxAdProvider } from '../src/monetization/ads/SandboxAdProvider.ts';
import { isPlaceholderGameDistributionId } from '../src/monetization/ads/portalConfig.ts';
import { createAdProvider } from '../src/monetization/ads/createAdProvider.ts';

describe('Ad portal detection', () => {
  it('falls back to sandbox on GitHub Pages and localhost', () => {
    expect(detectAdPortal({ hostname: 'narularajat75-netizen.github.io', search: '' })).toBe('sandbox');
    expect(detectAdPortal({ hostname: 'localhost', search: '' })).toBe('sandbox');
  });

  it('detects CrazyGames from host, referrer, ancestor, or query', () => {
    expect(detectAdPortal({ hostname: 'games.crazygames.com' })).toBe('crazygames');
    expect(detectAdPortal({ hostname: 'cdn.example', referrer: 'https://www.crazygames.com/game/ironline' })).toBe(
      'crazygames',
    );
    expect(detectAdPortal({ hostname: 'localhost', search: '?portal=crazygames' })).toBe('crazygames');
    expect(detectAdPortal({ hostname: 'preview.local', search: '?useLocalSdk=true' })).toBe('crazygames');
  });

  it('detects GameDistribution from host or query', () => {
    expect(detectAdPortal({ hostname: 'html5.gamedistribution.com' })).toBe('gamedistribution');
    expect(detectAdPortal({ hostname: 'localhost', search: '?portal=gamedistribution' })).toBe('gamedistribution');
  });

  it('maps native Capacitor platforms to AdMob', () => {
    expect(detectAdPortal({ capacitorPlatform: 'android', hostname: 'localhost' })).toBe('admob');
    expect(detectAdPortal({ capacitorPlatform: 'ios', hostname: 'localhost' })).toBe('admob');
  });

  it('requires GameDistribution break ads and hides portal IAP', () => {
    expect(portalRequiresBreakAds('gamedistribution')).toBe(true);
    expect(portalRequiresBreakAds('sandbox')).toBe(false);
    expect(portalHidesIap('crazygames')).toBe(true);
    expect(portalHidesIap('sandbox')).toBe(false);
  });

  it('keeps the GameDistribution id as an owner-filled placeholder', () => {
    expect(isPlaceholderGameDistributionId('REPLACE_WITH_YOUR_GAMEDISTRIBUTION_GAME_ID')).toBe(true);
  });

  it('sandbox rewarded provider grants only after the simulated view', async () => {
    const ads = new SandboxAdProvider({ adDurationMs: 20 });
    const res = await ads.showRewarded('boost_2x_4h', 'player-1');
    expect(res.status).toBe('rewarded');
    const skipped = new SandboxAdProvider({ adDurationMs: 10, simulateAdOutcome: 'dismissed_early' });
    expect((await skipped.showRewarded('free_gems_ad', 'player-1')).status).toBe('dismissed_early');
  });

  it('createAdProvider defaults to sandbox in node tests', () => {
    expect(createAdProvider().portal).toBe('sandbox');
  });
});
