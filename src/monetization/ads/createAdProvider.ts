import { AdMobAdProvider } from './AdMobAdProvider.ts';
import { CrazyGamesAdProvider } from './CrazyGamesAdProvider.ts';
import { GameDistributionAdProvider } from './GameDistributionAdProvider.ts';
import { detectAdPortal, readBrowserPortalInput } from './portalDetect.ts';
import { SandboxAdProvider, type SandboxAdOptions } from './SandboxAdProvider.ts';
import type { AdPortalId, AdProvider } from './types.ts';

export interface CreateAdProviderOptions {
  sandboxOptions?: SandboxAdOptions;
  portal?: AdPortalId;
}

export function createAdProvider(options: CreateAdProviderOptions = {}): AdProvider {
  const portal = options.portal ?? detectAdPortal(readBrowserPortalInput());
  if (portal === 'crazygames') return new CrazyGamesAdProvider();
  if (portal === 'gamedistribution') return new GameDistributionAdProvider();
  if (portal === 'admob') {
    const plat = readBrowserPortalInput().capacitorPlatform;
    return new AdMobAdProvider(plat === 'ios' ? 'ios' : 'android');
  }
  return new SandboxAdProvider(options.sandboxOptions);
}
