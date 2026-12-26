import type { RewardedAdPlacementId } from '../catalog.ts';
import {
  GAMEDISTRIBUTION_GAME_ID,
  GAMEDISTRIBUTION_SDK_SRC,
  isPlaceholderGameDistributionId,
} from './portalConfig.ts';
import { loadExternalScript, withTimeout } from './scriptLoader.ts';
import type { AdBreakHooks, AdProvider, RewardedShowResult } from './types.ts';

interface GdEvent {
  name: string;
}

interface GdSdk {
  showAd: (type?: string) => Promise<unknown> | void;
  show_rewarded_ad?: () => Promise<unknown> | void;
}

interface GdWindow {
  GD_OPTIONS?: {
    gameId: string;
    onEvent: (event: GdEvent) => void;
  };
  gdsdk?: GdSdk;
  __IRONLINE_GD_EVENT__?: (event: GdEvent) => void;
}

function gdWindow(): GdWindow {
  return window as unknown as GdWindow;
}

export class GameDistributionAdProvider implements AdProvider {
  readonly portal = 'gamedistribution' as const;
  readonly isSandbox = false;
  private hooks: AdBreakHooks | null = null;
  private ready = false;
  private pendingReward: ((ok: boolean) => void) | null = null;
  private rewardedCompleted = false;
  private sdkReadyWaiters: Array<() => void> = [];

  setBreakHooks(hooks: AdBreakHooks): void {
    this.hooks = hooks;
  }

  async initialize(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (isPlaceholderGameDistributionId(GAMEDISTRIBUTION_GAME_ID)) {
      this.ready = false;
      return;
    }

    const w = gdWindow();
    w.GD_OPTIONS = {
      gameId: GAMEDISTRIBUTION_GAME_ID,
      onEvent: (event) => this.handleEvent(event),
    };

    try {
      await withTimeout(
        loadExternalScript(GAMEDISTRIBUTION_SDK_SRC, 'gamedistribution-jssdk'),
        10000,
        'GameDistribution SDK',
      );
      await withTimeout(this.waitUntilReady(), 10000, 'GameDistribution SDK_READY');
      this.ready = Boolean(w.gdsdk && typeof w.gdsdk.showAd === 'function');
    } catch {
      this.ready = false;
    }
  }

  async isReady(_placementId: RewardedAdPlacementId): Promise<boolean> {
    return this.ready;
  }

  async showRewarded(
    _placementId: RewardedAdPlacementId,
    _playerId: string,
  ): Promise<RewardedShowResult> {
    const sdk = gdWindow().gdsdk;
    if (!this.ready || !sdk) {
      return { status: 'failed', message: 'GameDistribution ads are unavailable right now.' };
    }

    this.rewardedCompleted = false;
    const finished = new Promise<boolean>((resolve) => {
      this.pendingReward = resolve;
    });

    try {
      if (typeof sdk.show_rewarded_ad === 'function') {
        await Promise.resolve(sdk.show_rewarded_ad());
      } else {
        await Promise.resolve(sdk.showAd('rewarded'));
      }
    } catch {
      this.pendingReward?.(false);
    }

    const timeout = new Promise<boolean>((resolve) => {
      window.setTimeout(() => resolve(this.rewardedCompleted), 120000);
    });
    const ok = await Promise.race([finished, timeout]);
    this.pendingReward = null;
    this.hooks?.onAdFinished();

    if (ok || this.rewardedCompleted) {
      return { status: 'rewarded', message: 'Reward earned!' };
    }
    return { status: 'dismissed_early', message: 'Watch the full video to earn the reward.' };
  }

  async showBreakAd(_kind: 'preroll' | 'midgame'): Promise<'shown' | 'skipped' | 'failed'> {
    const sdk = gdWindow().gdsdk;
    if (!this.ready || !sdk || typeof sdk.showAd !== 'function') return 'skipped';

    try {
      await Promise.resolve(sdk.showAd());
      return 'shown';
    } catch {
      this.hooks?.onAdFinished();
      return 'failed';
    }
  }

  private waitUntilReady(): Promise<void> {
    if (this.ready || gdWindow().gdsdk) {
      this.ready = Boolean(gdWindow().gdsdk);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.sdkReadyWaiters.push(resolve);
    });
  }

  private handleEvent(event: GdEvent): void {
    switch (event.name) {
      case 'SDK_READY':
        this.ready = true;
        this.sdkReadyWaiters.splice(0).forEach((fn) => fn());
        break;
      case 'SDK_GAME_PAUSE':
        this.hooks?.onAdStarted();
        break;
      case 'SDK_GAME_START':
        this.hooks?.onAdFinished();
        if (this.pendingReward) {
          this.pendingReward(this.rewardedCompleted);
        }
        break;
      case 'SDK_REWARDED_WATCH_COMPLETE':
        this.rewardedCompleted = true;
        this.pendingReward?.(true);
        break;
      case 'SDK_ERROR':
        this.hooks?.onAdFinished();
        this.pendingReward?.(false);
        break;
      default:
        break;
    }
  }
}
