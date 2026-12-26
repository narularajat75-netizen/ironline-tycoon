import type { RewardedAdPlacementId } from '../catalog.ts';

export type AdPortalId = 'sandbox' | 'crazygames' | 'gamedistribution' | 'admob';

export type RewardedShowStatus = 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';

export interface RewardedShowResult {
  status: RewardedShowStatus;
  ssvVerificationId?: string;
  message: string;
}

export interface AdBreakHooks {
  onAdStarted: () => void;
  onAdFinished: () => void;
}

export interface AdProvider {
  readonly portal: AdPortalId;
  readonly isSandbox: boolean;
  initialize(): Promise<void>;
  isReady(placementId: RewardedAdPlacementId): Promise<boolean>;
  showRewarded(
    placementId: RewardedAdPlacementId,
    playerId: string,
    onProgress?: (pct: number) => void,
  ): Promise<RewardedShowResult>;
  /** Portal-required preroll / midgame. No-op on sandbox and AdMob. */
  showBreakAd?(kind: 'preroll' | 'midgame'): Promise<'shown' | 'skipped' | 'failed'>;
  notifyLoadingStart?(): void;
  notifyLoadingStop?(): void;
  notifyGameplayStart?(): void;
  notifyGameplayStop?(): void;
  setBreakHooks?(hooks: AdBreakHooks): void;
}

export interface PortalDetectInput {
  hostname?: string;
  search?: string;
  referrer?: string;
  ancestorOrigins?: readonly string[];
  capacitorPlatform?: 'ios' | 'android' | 'web' | null;
  hasCrazyGamesSdk?: boolean;
  hasGameDistributionSdk?: boolean;
}
