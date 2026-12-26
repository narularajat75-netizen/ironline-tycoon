import { audioEngine } from '../../audio/AudioEngine.ts';
import type { GameEngine } from '../../game/GameEngine.ts';
import type { AdProvider } from './types.ts';
import { portalRequiresBreakAds } from './portalDetect.ts';

export interface AdDirectorOptions {
  engine: GameEngine;
  provider: AdProvider;
  onPauseUi?: (paused: boolean, reason: 'ad' | 'resume_gate') => void;
}

/**
 * Pauses simulation + mutes audio for portal ads, and fires CrazyGames gameplay events.
 */
export class AdDirector {
  private readonly engine: GameEngine;
  private readonly provider: AdProvider;
  private readonly onPauseUi?: (paused: boolean, reason: 'ad' | 'resume_gate') => void;
  private gameplayActive = false;
  private resumeGate = false;

  constructor(options: AdDirectorOptions) {
    this.engine = options.engine;
    this.provider = options.provider;
    this.onPauseUi = options.onPauseUi;
    this.provider.setBreakHooks?.({
      onAdStarted: () => this.pauseForAd(),
      onAdFinished: () => this.resumeAfterAd(),
    });
  }

  loadingStart(): void {
    this.provider.notifyLoadingStart?.();
  }

  loadingStop(): void {
    this.provider.notifyLoadingStop?.();
  }

  gameplayStart(): void {
    this.gameplayActive = true;
    this.provider.notifyGameplayStart?.();
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this.provider.notifyGameplayStop?.();
  }

  async runPrerollIfRequired(): Promise<void> {
    if (!portalRequiresBreakAds(this.provider.portal) || !this.provider.showBreakAd) return;
    await this.provider.showBreakAd('preroll');
  }

  async runMidgameBreak(): Promise<void> {
    if (!this.provider.showBreakAd) return;
    if (this.provider.portal !== 'gamedistribution' && this.provider.portal !== 'crazygames') return;
    await this.provider.showBreakAd('midgame');
  }

  acknowledgeResumeGate(): void {
    if (!this.resumeGate) return;
    this.resumeGate = false;
    this.onPauseUi?.(false, 'resume_gate');
    this.engine.setAdPaused(false);
    audioEngine.setAdMuted(false);
    this.gameplayStart();
  }

  private pauseForAd(): void {
    this.gameplayStop();
    this.engine.setAdPaused(true);
    audioEngine.setAdMuted(true);
    this.onPauseUi?.(true, 'ad');
  }

  private resumeAfterAd(): void {
    audioEngine.setAdMuted(false);
    if (this.provider.portal === 'gamedistribution') {
      // GD asks for a tap-to-continue pause screen after midrolls.
      this.resumeGate = true;
      this.onPauseUi?.(true, 'resume_gate');
      return;
    }
    this.engine.setAdPaused(false);
    this.onPauseUi?.(false, 'ad');
    this.gameplayStart();
  }
}
