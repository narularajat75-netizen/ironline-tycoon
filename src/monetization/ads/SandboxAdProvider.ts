import type { RewardedAdPlacementId } from '../catalog.ts';
import type { AdProvider, RewardedShowResult } from './types.ts';

export interface SandboxAdOptions {
  adDurationMs?: number;
  simulateAdOutcome?: 'rewarded' | 'dismissed_early' | 'no_fill';
}

export class SandboxAdProvider implements AdProvider {
  readonly portal = 'sandbox' as const;
  readonly isSandbox = true;
  private readonly options: SandboxAdOptions;

  constructor(options: SandboxAdOptions = {}) {
    this.options = options;
  }

  async initialize(): Promise<void> {
    // Local GitHub Pages / preview: no third-party SDK.
  }

  async isReady(_placementId: RewardedAdPlacementId): Promise<boolean> {
    return this.options.simulateAdOutcome !== 'no_fill';
  }

  async showRewarded(
    placementId: RewardedAdPlacementId,
    playerId: string,
    onProgress?: (pct: number) => void,
  ): Promise<RewardedShowResult> {
    if (this.options.simulateAdOutcome === 'no_fill') {
      return {
        status: 'no_fill',
        message: '[SANDBOX] Simulated ad no-fill. Please try again shortly.',
      };
    }

    const durationMs = this.options.adDurationMs ?? 1200;
    const steps = 4;
    for (let i = 1; i <= steps; i++) {
      await new Promise((r) => setTimeout(r, Math.max(0, durationMs / steps)));
      onProgress?.(Math.round((i / steps) * 100));
    }

    if (this.options.simulateAdOutcome === 'dismissed_early') {
      return {
        status: 'dismissed_early',
        message: '[SANDBOX] Simulated early ad close — reward not granted.',
      };
    }

    return {
      status: 'rewarded',
      ssvVerificationId: `sbx_ssv_${placementId}_${Date.now()}_${playerId.slice(0, 8)}`,
      message: `[SANDBOX] Simulated rewarded video completed for ${placementId}.`,
    };
  }
}
