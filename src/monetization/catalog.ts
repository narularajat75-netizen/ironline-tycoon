/**
 * Ironline Tycoon: Rail Empire — Monetization Product Catalog & Rewarded Ad Placements
 *
 * Design Philosophy (Ethical, Player-Friendly Tycoon Monetization):
 * - Zero pay-to-win walls: 100% of regions, locomotives, factories, managers, and IPO prestige
 *   are completable for free with fair pacing.
 * - Zero forced interstitials in core play: Rewarded ads are strictly opt-in with transparent
 *   value upfront, and No-Ads Rail Pass lets players claim eligible ad perks friction-free.
 * - Clear, honest disclosures: Exact contents, durations, caps, and auto-renewal terms are
 *   explicitly declared here so UI cards and StoreKit/Play Billing sheets stay 100% aligned.
 */

export const BUNDLE_ID = 'com.ironlinestudio.railempire' as const;

export const FREE_OFFLINE_CAP_HOURS = 8;
export const VIP_OFFLINE_CAP_HOURS = 24;
export const VIP_PERMANENT_REVENUE_MULT = 2;
export const VIP_DAILY_GEMS = 40;

export type ProductId =
  | 'starter_express'
  | 'no_ads_pass'
  | 'vip_rail_baron_monthly'
  | 'gems_small'
  | 'gems_medium'
  | 'gems_mega';

export type ProductType = 'non_consumable' | 'consumable' | 'auto_renewable_subscription';

export type StorePlatform = 'ios' | 'android' | 'sandbox';

export interface ProductGrant {
  /** Instant gems granted on purchase (or initial cycle grant for subscriptions). */
  gems?: number;
  /** Daily gems claimable while subscription is active. */
  dailyGems?: number;
  /** Temporary 2x boost duration in seconds granted immediately. */
  boostSeconds?: number;
  /** Permanent revenue multiplier applied while entitlement is active. */
  permanentRevenueMult?: number;
  /** Offline earnings cap override in hours (free baseline is 8h). */
  offlineCapHours?: number;
  /** Removes any forced/interstitial ads and grants instant-claim ad passes. */
  noAds?: boolean;
  /** Unlocks VIP Rail Baron status & cosmetics. */
  vipActive?: boolean;
  /** Marks Starter Express one-time bundle owned. */
  starterPackOwned?: boolean;
  /** Cosmetic livery or badge unlocked with this product. */
  cosmeticId?: string;
}

export interface ProductDef {
  id: ProductId;
  /** Store-specific SKU IDs registered in App Store Connect and Google Play Console. */
  storeIds: {
    ios: string;
    android: string;
  };
  /** Optional Google Play Billing v7 base plan ID (required for subscriptions). */
  androidBasePlanId?: string;
  type: ProductType;
  displayName: string;
  shortTitle: string;
  tagline: string;
  description: string;
  /** Reference USD price used for sandbox display & analytics fallback (always prefer live localized store price). */
  referencePriceUsd: number;
  /** Human-readable fallback price string shown only in browser sandbox. */
  fallbackFormattedPrice: string;
  /** Optional badge label — factual only, never fake urgency or fabricated anchor prices. */
  badge?: string;
  /** Honest bullet list rendered directly on storefront cards. */
  valueBullets: readonly string[];
  /** Explicit entitlement & currency rewards granted upon verified receipt. */
  grant: ProductGrant;
  /** Billing period in ISO 8601 duration format for subscriptions. */
  subscriptionPeriod?: 'P1M';
  /** App Store subscription group ID (Apple Guideline 3.1.2). */
  iosSubscriptionGroupId?: string;
  /** Plain-language disclosure text shown alongside subscription CTA. */
  disclosureText?: string;
  /** Whether this SKU can only be purchased once per player account. */
  oneTimeOnly: boolean;
  /** Sort order in the Shop tab. */
  sortOrder: number;
}

export const PRODUCT_CATALOG: readonly ProductDef[] = [
  {
    id: 'starter_express',
    storeIds: {
      ios: `${BUNDLE_ID}.starter_express`,
      android: 'starter_express',
    },
    type: 'non_consumable',
    displayName: 'Starter Express Bundle',
    shortTitle: 'Starter Express',
    tagline: 'One-time welcome boost for new stationmasters',
    description:
      'Jumpstart your Oakridge Valley line with a permanent brass locomotive livery, 300 Gems, and 24 hours of 2× revenue boost. Optional shortcut — everything remains earnable in-game.',
    referencePriceUsd: 2.99,
    fallbackFormattedPrice: '$2.99',
    badge: 'ONE-TIME OFFER',
    valueBullets: [
      '300 Gems immediately',
      '24h of 2× Revenue Boost (stacked onto active timer)',
      'Brass Heritage Steam Livery (cosmetic)',
      'One-time purchase — never expires or auto-renews',
    ],
    grant: {
      gems: 300,
      boostSeconds: 24 * 60 * 60,
      starterPackOwned: true,
      cosmeticId: 'livery_brass_heritage',
    },
    oneTimeOnly: true,
    sortOrder: 1,
  },
  {
    id: 'no_ads_pass',
    storeIds: {
      ios: `${BUNDLE_ID}.no_ads_pass`,
      android: 'no_ads_pass',
    },
    type: 'non_consumable',
    displayName: 'No-Ads Rail Pass',
    shortTitle: 'No-Ads Pass',
    tagline: 'Skip waiting, keep every optional bonus',
    description:
      'Permanently eliminates all forced or interstitial ads and converts eligible Rewarded Ad boosts into instant 1-tap claims, plus 150 bonus Gems.',
    referencePriceUsd: 6.99,
    fallbackFormattedPrice: '$6.99',
    badge: 'LIFETIME',
    valueBullets: [
      'Permanently zero ad interruptions',
      'Instant 1-tap claims for 2× Boost & Double Offline rewards',
      '150 Bonus Gems included',
      'Restorable on any device via Apple / Google account',
    ],
    grant: {
      gems: 150,
      noAds: true,
    },
    oneTimeOnly: true,
    sortOrder: 2,
  },
  {
    id: 'vip_rail_baron_monthly',
    storeIds: {
      ios: `${BUNDLE_ID}.vip_rail_baron_monthly`,
      android: 'vip_rail_baron_monthly',
    },
    androidBasePlanId: 'monthly-auto',
    type: 'auto_renewable_subscription',
    displayName: 'VIP Rail Baron Monthly',
    shortTitle: 'VIP Rail Baron',
    tagline: '24h offline cap, permanent 2× revenue & daily gems',
    description:
      'Built for players who want relaxed, once-a-day check-ins. Unlocks a 24-hour offline earnings cap (vs 8h free), permanent 2× revenue multiplier, and 40 Gems every day while active.',
    referencePriceUsd: 4.99,
    fallbackFormattedPrice: '$4.99 / mo',
    badge: 'MONTHLY VIP',
    valueBullets: [
      '24-hour offline earnings cap (up from 8h free)',
      'Permanent 2× revenue multiplier while subscribed',
      '40 Gems claimable daily (up to 1,200 Gems / 30 days)',
      'Cancel anytime in App Store or Google Play settings',
    ],
    grant: {
      vipActive: true,
      offlineCapHours: VIP_OFFLINE_CAP_HOURS,
      permanentRevenueMult: VIP_PERMANENT_REVENUE_MULT,
      dailyGems: VIP_DAILY_GEMS,
      gems: 100, // Welcome bonus on initial subscription activation
    },
    subscriptionPeriod: 'P1M',
    iosSubscriptionGroupId: 'ironline_vip_club',
    disclosureText:
      'Auto-renewable monthly subscription ($4.99/month or local equivalent). Payment is charged to your Apple ID or Google Play account at confirmation of purchase. Renews automatically unless canceled at least 24 hours before the end of the current period. Manage or cancel anytime in your device Subscription Settings. VIP extends offline cap from 8h (free) to 24h while active.',
    oneTimeOnly: false,
    sortOrder: 3,
  },
  {
    id: 'gems_small',
    storeIds: {
      ios: `${BUNDLE_ID}.gems_small`,
      android: 'gems_small',
    },
    type: 'consumable',
    displayName: 'Satchel of Gems',
    shortTitle: '200 Gems',
    tagline: 'Quick top-up for manager crates or boosts',
    description: 'Adds 200 Gems to your Ironline balance. Gems never expire.',
    referencePriceUsd: 1.99,
    fallbackFormattedPrice: '$1.99',
    valueBullets: ['200 Gems added immediately', 'No ads required', 'Never expires'],
    grant: {
      gems: 200,
    },
    oneTimeOnly: false,
    sortOrder: 4,
  },
  {
    id: 'gems_medium',
    storeIds: {
      ios: `${BUNDLE_ID}.gems_medium`,
      android: 'gems_medium',
    },
    type: 'consumable',
    displayName: 'Briefcase of Gems',
    shortTitle: '1,100 Gems',
    tagline: '10% extra gems per dollar vs Satchel',
    description: 'Adds 1,100 Gems (1,000 base + 100 bonus) to your balance. Gems never expire.',
    referencePriceUsd: 9.99,
    fallbackFormattedPrice: '$9.99',
    badge: '+10% BONUS',
    valueBullets: ['1,000 Gems + 100 Bonus Gems', 'Best for event surges & crew upgrades', 'Never expires'],
    grant: {
      gems: 1100,
    },
    oneTimeOnly: false,
    sortOrder: 5,
  },
  {
    id: 'gems_mega',
    storeIds: {
      ios: `${BUNDLE_ID}.gems_mega`,
      android: 'gems_mega',
    },
    type: 'consumable',
    displayName: 'Baron Vault of Gems',
    shortTitle: '6,500 Gems',
    tagline: '30% extra gems per dollar vs Satchel',
    description: 'Adds 6,500 Gems (5,000 base + 1,500 bonus) to your balance. Gems never expire.',
    referencePriceUsd: 49.99,
    fallbackFormattedPrice: '$49.99',
    badge: '+30% BONUS',
    valueBullets: ['5,000 Gems + 1,500 Bonus Gems', 'Lowest cost per Gem in the catalog', 'Never expires'],
    grant: {
      gems: 6500,
    },
    oneTimeOnly: false,
    sortOrder: 6,
  },
] as const;

export const PRODUCT_MAP: Readonly<Record<ProductId, ProductDef>> = PRODUCT_CATALOG.reduce(
  (acc, product) => {
    acc[product.id] = product;
    return acc;
  },
  {} as Record<ProductId, ProductDef>,
);

/** Reverse lookup map from platform-specific store SKU ID to canonical ProductId. */
export const STORE_SKU_TO_PRODUCT_ID: Readonly<Record<string, ProductId>> = PRODUCT_CATALOG.reduce(
  (acc, product) => {
    acc[product.storeIds.ios] = product.id;
    acc[product.storeIds.android] = product.id;
    acc[product.id] = product.id;
    return acc;
  },
  {} as Record<string, ProductId>,
);

// ---------------------------------------------------------------------------
// Rewarded Ad Placements (100% Opt-In, Transparent Caps & Cooldowns)
// ---------------------------------------------------------------------------

export type RewardedAdPlacementId =
  | 'boost_2x_4h'
  | 'double_offline'
  | 'instant_surge'
  | 'free_gems_ad';

export interface RewardedAdReward {
  boostSeconds?: number;
  offlineMultiplier?: number;
  triggerSurgeSeconds?: number;
  surgeIncomeMultiplier?: number;
  gems?: number;
}

export interface RewardedAdPlacementDef {
  id: RewardedAdPlacementId;
  /** Platform ad unit ID placeholders (overridden at native build time via env/remote config). */
  adUnitIds: {
    ios: string;
    android: string;
  };
  title: string;
  ctaLabel: string;
  description: string;
  /** Honest cooldown between views in seconds (0 = event-gated, e.g., per offline return). */
  cooldownSec: number;
  /** Soft daily view cap to prevent ad fatigue (null = uncapped / gated by game loop). */
  dailyCap: number | null;
  /** Maximum stackable timer cap in seconds (for boost_2x_4h). */
  maxStackSec?: number;
  /** Whether No-Ads Rail Pass holders can claim this placement instantly without watching a video. */
  instantWithNoAds: boolean;
  reward: RewardedAdReward;
}

export const REWARDED_AD_PLACEMENTS: readonly RewardedAdPlacementDef[] = [
  {
    id: 'boost_2x_4h',
    adUnitIds: {
      ios: 'ca-app-pub-3940256099942544/1712485313',
      android: 'ca-app-pub-REPLACE_ME/android-boost-2x-4h',
    },
    title: '2× Revenue Boost (4h)',
    ctaLabel: 'Watch for +4h 2×',
    description: 'Doubles all track deliveries for 4 hours. Stacks up to 24 hours total.',
    cooldownSec: 15,
    dailyCap: 6,
    maxStackSec: 24 * 60 * 60,
    instantWithNoAds: true,
    reward: {
      boostSeconds: 4 * 60 * 60,
    },
  },
  {
    id: 'double_offline',
    adUnitIds: {
      ios: 'ca-app-pub-3940256099942544/1712485313',
      android: 'ca-app-pub-REPLACE_ME/android-double-offline',
    },
    title: 'Double Offline Earnings',
    ctaLabel: 'Claim 2× Offline',
    description: 'Doubles your welcome-back offline depot payout. Free players earn up to 8h away (24h with VIP).',
    cooldownSec: 0,
    dailyCap: null,
    instantWithNoAds: true,
    reward: {
      offlineMultiplier: 2,
    },
  },
  {
    id: 'instant_surge',
    adUnitIds: {
      ios: 'ca-app-pub-3940256099942544/1712485313',
      android: 'ca-app-pub-REPLACE_ME/android-instant-surge',
    },
    title: 'Instant Cargo Surge',
    ctaLabel: 'Start 3× Surge (3m)',
    description: 'Dispatches an express rush across all active lines: 3× cargo value for 3 minutes.',
    cooldownSec: 300, // 5-minute cooldown between manual surges
    dailyCap: 8,
    instantWithNoAds: true,
    reward: {
      triggerSurgeSeconds: 180,
      surgeIncomeMultiplier: 3,
    },
  },
  {
    id: 'free_gems_ad',
    adUnitIds: {
      ios: 'ca-app-pub-3940256099942544/1712485313',
      android: 'ca-app-pub-REPLACE_ME/android-free-gems',
    },
    title: 'Free Gems Dispatch',
    ctaLabel: 'Watch for +15 Gems',
    description: 'Earn 15 free Gems by watching a short sponsor dispatch (up to 5 times daily).',
    cooldownSec: 120,
    dailyCap: 5,
    instantWithNoAds: false, // Prevents infinite instant gem faucet abuse; still gives 15 free gems/ad
    reward: {
      gems: 15,
    },
  },
] as const;

export const REWARDED_AD_MAP: Readonly<Record<RewardedAdPlacementId, RewardedAdPlacementDef>> =
  REWARDED_AD_PLACEMENTS.reduce(
    (acc, placement) => {
      acc[placement.id] = placement;
      return acc;
    },
    {} as Record<RewardedAdPlacementId, RewardedAdPlacementDef>,
  );

// ---------------------------------------------------------------------------
// Catalog Helper Functions
// ---------------------------------------------------------------------------

export function getProduct(id: ProductId): ProductDef {
  return PRODUCT_MAP[id];
}

export function resolveProductIdFromStoreSku(storeSku: string): ProductId | undefined {
  return STORE_SKU_TO_PRODUCT_ID[storeSku];
}

export function getStoreSku(id: ProductId, platform: StorePlatform): string {
  const product = PRODUCT_MAP[id];
  if (platform === 'ios') return product.storeIds.ios;
  if (platform === 'android') return product.storeIds.android;
  return product.id;
}

export function getProductsByType(type: ProductType): ProductDef[] {
  return PRODUCT_CATALOG.filter((p) => p.type === type).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getRewardedAdPlacement(id: RewardedAdPlacementId): RewardedAdPlacementDef {
  return REWARDED_AD_MAP[id];
}

export function getOfflineCapHours(vipActive: boolean): number {
  return vipActive ? VIP_OFFLINE_CAP_HOURS : FREE_OFFLINE_CAP_HOURS;
}

export function getOfflineCapSeconds(vipActive: boolean): number {
  return getOfflineCapHours(vipActive) * 60 * 60;
}

/** Fair player-friendly summary of the monetization contract for UI/Settings "Fair Play" modal. */
export const FAIR_PLAY_COMMITMENTS = [
  '100% of regions, trains, factories, and IPO milestones are reachable without spending.',
  'Zero forced interstitial ads during gameplay — all video ads are strictly opt-in.',
  'Clear pricing and odds with zero fake countdown timers or artificial energy gates.',
  'Free players bank up to 8 hours of offline earnings; VIP extends the cap to 24 hours.',
  'All purchases are verified server-side and restorable across devices via your app store account.',
] as const;
