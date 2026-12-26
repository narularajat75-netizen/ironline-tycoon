/**
 * First-10-minutes tutorial driven by src/data/tutorial.json.
 * Skippable at every step. The optional x2 boost never blocks progress.
 */
import tutorial from '../data/tutorial.json';
import type { GameEngine } from '../game/GameEngine.ts';

const KEY = 'ironline_tutorial_v2';

export interface TutorialLine {
  speaker: string;
  text: string;
}

export interface TutorialView {
  active: boolean;
  speaker: string;
  text: string;
  highlight: string | null;
  optionalBoost: boolean;
  showNext: boolean;
}

interface Step {
  id: string;
  step: number;
  trigger: { type: string; step?: string; steps?: string[]; count?: number; amount?: number; contract?: string; and?: string; min_elapsed_seconds?: number };
  highlight: { type: string; target: string | null };
  dialogue: TutorialLine[];
  reward: { type: string; amount?: number };
  auto_advance_seconds?: number;
  on_complete_dialogue?: TutorialLine[];
  optional?: boolean;
}

interface Saved {
  step: number;
  done: boolean;
  railTaps: number;
  oakLevel: number;
  panned: boolean;
  zoomed: boolean;
  bulkUsed: boolean;
  upgradedAfterBulk: boolean;
  rewarded: string[];
  startedAt: number;
}

const STEPS = tutorial.steps as Step[];

export class TutorialDirector {
  private readonly engine: GameEngine;
  private saved: Saved;
  private bubble = 0;
  private stepStartedAt = 0;
  private followStartedAt = 0;
  private showingCompleteLine = false;

  constructor(engine: GameEngine) {
    this.engine = engine;
    this.saved = this.load();
    this.stepStartedAt = Date.now();
  }

  get active(): boolean {
    return !this.saved.done;
  }

  skip(): void {
    this.saved.done = true;
    this.persist();
  }

  note(event: string): void {
    if (this.saved.done) return;
    if (event === 'rail_tap') this.saved.railTaps += 1;
    if (event === 'pan') this.saved.panned = true;
    if (event === 'zoom') this.saved.zoomed = true;
    if (event === 'bulk') this.saved.bulkUsed = true;
    if (event === 'upgrade' && this.saved.bulkUsed) this.saved.upgradedAfterBulk = true;
    if (event === 'follow') this.followStartedAt = Date.now();
    if (event === 'dismiss_boost' || event === 'took_boost') this.advanceIf('tut_18_optional_boost');
    if (event === 'dismiss_bubble') this.advanceBubbleOrStep();
    this.persist();
    this.evaluate();
  }

  tick(): void {
    if (this.saved.done) return;
    const step = this.current();
    if (!step) return;
    if (step.auto_advance_seconds && Date.now() - this.stepStartedAt >= step.auto_advance_seconds * 1000) {
      this.completeCurrent();
      return;
    }
    this.evaluate();
  }

  view(): TutorialView {
    if (this.saved.done) {
      return { active: false, speaker: 'clara', text: '', highlight: null, optionalBoost: false, showNext: false };
    }
    const step = this.current();
    if (!step) {
      return { active: false, speaker: 'clara', text: '', highlight: null, optionalBoost: false, showNext: false };
    }
    const lines = this.showingCompleteLine && step.on_complete_dialogue ? step.on_complete_dialogue : step.dialogue;
    const line = lines[Math.min(this.bubble, lines.length - 1)] ?? step.dialogue[0];
    return {
      active: true,
      speaker: line.speaker,
      text: line.text,
      highlight: step.highlight.target,
      optionalBoost: step.id === 'tut_18_optional_boost',
      showNext: Boolean(step.auto_advance_seconds) || step.dialogue.length > 1 || step.id === 'tut_19_tease_redrock' || step.id === 'tut_20_free_play',
    };
  }

  private current(): Step | null {
    return STEPS[this.saved.step] ?? null;
  }

  private evaluate(): void {
    const step = this.current();
    if (!step || this.showingCompleteLine) return;
    const state = this.engine.getState();
    const oak = state.tracks.oak_t0;
    switch (step.id) {
      case 'tut_02_first_delivery':
        if (state.stats.totalDeliveries >= 1) this.completeCurrent();
        break;
      case 'tut_03_tap_boost':
        if (this.saved.railTaps >= 3) this.completeCurrent();
        break;
      case 'tut_04_first_upgrade':
        if ((oak?.level ?? 1) >= 2) this.completeCurrent();
        break;
      case 'tut_05_upgrade_again':
        if ((oak?.level ?? 1) >= this.saved.oakLevel + 2) this.completeCurrent();
        break;
      case 'tut_06_pan_zoom':
        if (this.saved.panned && this.saved.zoomed) this.completeCurrent();
        break;
      case 'tut_08_follow_train':
        if (this.followStartedAt && Date.now() - this.followStartedAt >= 3000 && this.engine.getFollowedTrainIndex() !== null) {
          this.completeCurrent();
        }
        break;
      case 'tut_09_unlock_line':
        if (state.tracks.oak_t1?.unlocked) this.completeCurrent();
        break;
      case 'tut_10_hire_clara':
        if ((state.managers.mgr_clara ?? 0) >= 1) this.completeCurrent();
        break;
      case 'tut_11_open_sawmill':
        if (state.factories.oak_sawmill?.unlocked) this.completeCurrent();
        break;
      case 'tut_12_bulk_buy':
        if (this.saved.bulkUsed && this.saved.upgradedAfterBulk) this.completeCurrent();
        break;
      case 'tut_14_claim_contract':
        if (state.contracts.find((c) => c.id === 'ctr_first_haul')?.claimed) this.completeCurrent();
        break;
      case 'tut_16_third_line':
        if (state.tracks.oak_t2?.unlocked) this.completeCurrent();
        break;
      case 'tut_17_daily_reward':
        if (state.dailyStreak.lastClaimDate) this.completeCurrent();
        break;
      default:
        break;
    }
  }

  noteStationOpened(): void {
    this.advanceIf('tut_07_tap_station');
  }

  noteGoalsOpened(): void {
    this.advanceIf('tut_13_first_contract');
  }

  noteMapOpened(): void {
    this.advanceIf('tut_19_tease_redrock');
  }

  private advanceIf(id: string): void {
    if (this.current()?.id === id) this.completeCurrent();
  }

  private advanceBubbleOrStep(): void {
    const step = this.current();
    if (!step) return;
    const lines = this.showingCompleteLine && step.on_complete_dialogue ? step.on_complete_dialogue : step.dialogue;
    if (this.bubble < lines.length - 1) {
      this.bubble += 1;
      return;
    }
    if (this.showingCompleteLine) {
      this.showingCompleteLine = false;
      this.bubble = 0;
      this.saved.step += 1;
      this.stepStartedAt = Date.now();
      if (this.saved.step >= STEPS.length) this.saved.done = true;
      this.persist();
      return;
    }
    if (step.auto_advance_seconds || step.id === 'tut_19_tease_redrock' || step.id === 'tut_20_free_play' || step.optional) {
      this.completeCurrent();
    }
  }

  private completeCurrent(): void {
    const step = this.current();
    if (!step) return;
    if (!this.saved.rewarded.includes(step.id)) {
      if (step.reward.type === 'cash' && step.reward.amount) this.engine.grantTutorialReward(step.reward.amount, 0);
      if (step.reward.type === 'gems' && step.reward.amount) this.engine.grantTutorialReward(0, step.reward.amount);
      this.saved.rewarded.push(step.id);
    }
    if (step.id === 'tut_04_first_upgrade') {
      this.saved.oakLevel = this.engine.getState().tracks.oak_t0?.level ?? 2;
    }
    if (step.on_complete_dialogue?.length) {
      this.showingCompleteLine = true;
      this.bubble = 0;
      this.persist();
      return;
    }
    this.bubble = 0;
    this.saved.step += 1;
    this.stepStartedAt = Date.now();
    if (this.saved.step >= STEPS.length) this.saved.done = true;
    this.persist();
  }

  private load(): Saved {
    const fresh: Saved = {
      step: 0,
      done: false,
      railTaps: 0,
      oakLevel: 1,
      panned: false,
      zoomed: false,
      bulkUsed: false,
      upgradedAfterBulk: false,
      rewarded: [],
      startedAt: Date.now(),
    };
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return fresh;
      const parsed = JSON.parse(raw) as Saved;
      if (parsed.done) return { ...fresh, done: true };
      return { ...fresh, ...parsed };
    } catch {
      return fresh;
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.saved));
    } catch {
      /* private mode */
    }
  }
}
