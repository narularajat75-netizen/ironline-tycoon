import type { RewardedAdPlacementId } from '../catalog.ts';
import { CRAZYGAMES_SDK_SRC } from './portalConfig.ts';
import { loadExternalScript, withTimeout } from './scriptLoader.ts';
import type { AdBreakHooks, AdProvider, RewardedShowResult } from './types.ts';

interface CrazyAdError {
  code?: string;
  message?: string;
}

interface CrazyGamesSdk {
  init(): Promise<void>;
  environment: string;
  ad: {
    requestAd(
      adType: 'midgame' | 'rewarded',
      callbacks: {
        adStarted: () => void;
        adError: (error: CrazyAdError) => void;
        adFinished: () => void;
      },
    ): void;
  };
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    settings: { muteAudio: boolean; disableChat: boolean };
    addSettingsChangeListener(listener: (settings: { muteAudio: boolean }) => void): void;
  };
}

function getSdk(): CrazyGamesSdk | null {
  if (typeof window === 'undefined') return null;
  const sdk = (window as unknown as { CrazyGames?: { SDK?: CrazyGamesSdk } }).CrazyGames?.SDK;
  return sdk ?? null;
}

export class CrazyGamesAdProvider implements AdProvider {
  readonly portal = 'crazygames' as const;
  readonly isSandbox = false;
  private hooks: AdBreakHooks | null = null;
  private muteListener: ((muted: boolean) => void) | null = null;
  private ready = false;

  setBreakHooks(hooks: AdBreakHooks): void {
    this.hooks = hooks;
  }

  onMuteChange(listener: (muted: boolean) => void): void {
    this.muteListener = listener;
  }

  async initialize(): Promise<void> {
    try {
      await withTimeout(loadExternalScript(CRAZYGAMES_SDK_SRC, 'crazygames-sdk-v3'), 8000, 'CrazyGames SDK');
      const sdk = getSdk();
      if (!sdk) throw new Error('CrazyGames SDK missing after load');
      await withTimeout(sdk.init(), 8000, 'CrazyGames SDK init');
      if (sdk.environment === 'disabled') {
        throw new Error('CrazyGames SDK disabled on this domain');
      }
      this.ready = true;
      this.applyMute(sdk.game.settings.muteAudio);
      sdk.game.addSettingsChangeListener((settings) => {
        this.applyMute(Boolean(settings.muteAudio));
      });
    } catch {
      this.ready = false;
    }
  }

  notifyLoadingStart(): void {
    try {
      getSdk()?.game.loadingStart();
    } catch {
      /* SDK optional during Basic Launch */
    }
  }

  notifyLoadingStop(): void {
    try {
      getSdk()?.game.loadingStop();
    } catch {
      /* ignore */
    }
  }

  notifyGameplayStart(): void {
    try {
      getSdk()?.game.gameplayStart();
    } catch {
      /* ignore */
    }
  }

  notifyGameplayStop(): void {
    try {
      getSdk()?.game.gameplayStop();
    } catch {
      /* ignore */
    }
  }

  async isReady(_placementId: RewardedAdPlacementId): Promise<boolean> {
    return this.ready;
  }

  async showRewarded(
    _placementId: RewardedAdPlacementId,
    _playerId: string,
  ): Promise<RewardedShowResult> {
    return this.request('rewarded');
  }

  async showBreakAd(kind: 'preroll' | 'midgame'): Promise<'shown' | 'skipped' | 'failed'> {
    // CrazyGames does not require a preroll. Midgame only at natural breaks (IPO).
    if (kind === 'preroll') return 'skipped';
    const res = await this.request('midgame');
    if (res.status === 'rewarded') return 'shown';
    if (res.status === 'no_fill') return 'skipped';
    return 'failed';
  }

  private applyMute(muted: boolean): void {
    this.muteListener?.(muted);
  }

  private request(adType: 'midgame' | 'rewarded'): Promise<RewardedShowResult> {
    const sdk = getSdk();
    if (!this.ready || !sdk) {
      return Promise.resolve({
        status: 'failed',
        message: 'CrazyGames ads are unavailable right now.',
      });
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: RewardedShowResult) => {
        if (settled) return;
        settled = true;
        this.hooks?.onAdFinished();
        resolve(result);
      };

      try {
        sdk.ad.requestAd(adType, {
          adStarted: () => {
            this.hooks?.onAdStarted();
          },
          adError: (error) => {
            const code = error?.code ?? 'other';
            finish({
              status: code === 'unfilled' || code === 'adCooldown' || code === 'adsDisabled' ? 'no_fill' : 'failed',
              message:
                code === 'adblock'
                  ? 'Ads are blocked in this browser. You can keep playing.'
                  : 'No video available right now. Try again later.',
            });
          },
          adFinished: () => {
            finish({
              status: 'rewarded',
              message: adType === 'rewarded' ? 'Reward earned!' : 'Break complete.',
            });
          },
        });
      } catch {
        finish({
          status: 'failed',
          message: 'CrazyGames ads failed to start.',
        });
      }
    });
  }
}
