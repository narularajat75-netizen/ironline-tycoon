import type { AdPortalId, PortalDetectInput } from './types.ts';

function haystack(input: PortalDetectInput): string {
  const ancestors = (input.ancestorOrigins ?? []).join(' ');
  return [
    input.hostname ?? '',
    input.search ?? '',
    input.referrer ?? '',
    ancestors,
  ]
    .join(' ')
    .toLowerCase();
}

function queryPortal(search: string | undefined): AdPortalId | null {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = (params.get('portal') ?? '').toLowerCase();
  if (raw === 'crazygames' || raw === 'gamedistribution' || raw === 'sandbox' || raw === 'admob') {
    return raw;
  }
  if (params.get('useLocalSdk') === 'true') return 'crazygames';
  return null;
}

/**
 * Detects which storefront / portal the web build is running on.
 * Native Capacitor iOS/Android always maps to AdMob.
 */
export function detectAdPortal(input: PortalDetectInput = readBrowserPortalInput()): AdPortalId {
  if (input.capacitorPlatform === 'ios' || input.capacitorPlatform === 'android') {
    return 'admob';
  }

  const forced = queryPortal(input.search);
  if (forced) return forced;

  const text = haystack(input);
  if (input.hasCrazyGamesSdk || text.includes('crazygames')) return 'crazygames';
  if (
    input.hasGameDistributionSdk ||
    text.includes('gamedistribution') ||
    text.includes('gd.games')
  ) {
    return 'gamedistribution';
  }
  return 'sandbox';
}

export function readBrowserPortalInput(): PortalDetectInput {
  if (typeof window === 'undefined') {
    return {};
  }

  const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  const plat = cap?.getPlatform?.();
  const capacitorPlatform =
    plat === 'ios' || plat === 'android' || plat === 'web' ? plat : null;

  let ancestorOrigins: string[] = [];
  try {
    const origins = window.location.ancestorOrigins;
    if (origins && origins.length > 0) {
      ancestorOrigins = Array.from(origins);
    }
  } catch {
    ancestorOrigins = [];
  }

  return {
    hostname: window.location.hostname,
    search: window.location.search,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    ancestorOrigins,
    capacitorPlatform,
    hasCrazyGamesSdk: Boolean((window as unknown as { CrazyGames?: unknown }).CrazyGames),
    hasGameDistributionSdk: Boolean((window as unknown as { gdsdk?: unknown }).gdsdk),
  };
}

export function portalRequiresBreakAds(portal: AdPortalId): boolean {
  return portal === 'gamedistribution';
}

export function portalHidesIap(portal: AdPortalId): boolean {
  return portal === 'crazygames' || portal === 'gamedistribution';
}

export function portalAllowsServiceWorker(portal: AdPortalId): boolean {
  return portal === 'sandbox';
}
