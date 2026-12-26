/**
 * Procedural Web Audio API Sound Engine for Ironline Tycoon: Rail Empire
 * Zero external audio downloads — instant cold start, unlocked safely on first user gesture.
 * Master bus passes through a dynamics compressor + strict cooldown throttling + voice cap
 * so 100+ active trains, coin cascades, whistles, and fanfares NEVER clip mobile speakers.
 */

import type { LocoClass } from '../core/types.ts';

export interface AudioSettings {
  sfxEnabled: boolean;
  musicEnabled: boolean;
}

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

// D major pentatonic palette — harmonizes coin chimes, steam whistles, fanfares, and music bed.
const COIN_SCALE_HZ = [
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
  987.77, // B5
  1174.66, // D6
  1318.51, // E6
  1479.98, // F#6
  1760.0,  // A6
] as const;

// 4-bar cozy tycoon progression in D major: Dmaj7 -> Bm7 -> Gmaj7 -> A6
const MUSIC_BARS: ReadonlyArray<{
  bassHz: number;
  bassAltHz: number;
  marimbaHz: readonly number[];
}> = [
  { bassHz: 146.83, bassAltHz: 220.0, marimbaHz: [293.66, 369.99, 440.0, 554.37, 440.0, 369.99, 587.33, 440.0] },
  { bassHz: 123.47, bassAltHz: 185.0, marimbaHz: [246.94, 293.66, 369.99, 440.0, 369.99, 293.66, 493.88, 369.99] },
  { bassHz: 98.0,   bassAltHz: 146.83, marimbaHz: [196.0,  293.66, 369.99, 493.88, 369.99, 293.66, 440.0, 369.99] },
  { bassHz: 110.0,  bassAltHz: 164.81, marimbaHz: [220.0,  329.63, 369.99, 440.0, 329.63, 369.99, 554.37, 440.0] },
];

const MASTER_LEVEL = 0.9;
const SFX_LEVEL = 0.85;
const MUSIC_LEVEL = 0.28;
const MAX_ACTIVE_VOICES = 20;

const SCHEDULER_INTERVAL_MS = 120;
const SCHEDULER_LOOKAHEAD_SEC = 0.25;
const MUSIC_BPM = 104;
const EIGHTH_SEC = 60 / MUSIC_BPM / 2;

const COOLDOWN_MS = {
  whistleGlobal: 160,
  whistleClass: 220,
  coin: 55,
  upgrade: 45,
  boostTap: 55,
  fanfare: 350,
  eventAlert: 250,
  chug: 120,
} as const;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function resolveAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as WebkitWindow).webkitAudioContext ?? null;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Shared precomputed buffers (allocated once on unlock -> zero GC churn per sound)
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private silentUnlockBuffer: AudioBuffer | null = null;

  private sfxEnabled = true;
  private musicEnabled = false;
  private unlocked = false;
  private pageHidden = false;
  private disposed = false;
  private portalMuted = false;
  private adMuted = false;

  private activeVoices = 0;
  private chugPhase = 0;
  private musicEnergy = 0.45; // 0..1 adaptive layer density

  // Cooldown timestamps (ms)
  private lastWhistleGlobalMs = -Infinity;
  private lastWhistleClassMs: Record<LocoClass, number> = {
    steam: -Infinity,
    diesel: -Infinity,
    electric: -Infinity,
    maglev: -Infinity,
  };
  private lastCoinMs = -Infinity;
  private lastUpgradeMs = -Infinity;
  private lastBoostMs = -Infinity;
  private lastFanfareMs = -Infinity;
  private lastEventMs = -Infinity;
  private lastChugMs = -Infinity;

  // Adaptive marimba scheduler state
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private nextNoteTime = 0;
  private musicStep = 0; // 0..31 (4 bars x 8 eighth notes)

  private readonly onVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.pageHidden = document.hidden;

    if (this.pageHidden) {
      this.stopMusicLoop();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      }
      return;
    }

    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterTarget(), this.ctx.currentTime, 0.04);
      if (this.unlocked && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (this.musicEnabled && this.unlocked) {
        this.startMusicLoop();
      }
    }
  };

  constructor() {
    if (typeof document !== 'undefined') {
      this.pageHidden = document.hidden;
    }
  }

  /**
   * Lazily initializes and unlocks the Web Audio context on the first user gesture.
   * Safe and idempotent to call on every pointerdown / touchstart / click.
   */
  unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      if (!this.initGraph()) return;
    }

    const ctx = this.ctx;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    // Play a 1-sample silent buffer once to guarantee hardware unlock on iOS Safari / WKWebView.
    if (!this.unlocked && this.silentUnlockBuffer) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = this.silentUnlockBuffer;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore if platform defers playback until resume resolves.
      }
    }

    this.unlocked = true;

    if (this.musicEnabled && !this.pageHidden) {
      this.startMusicLoop();
    }
  }

  setSettings(sfxEnabled: boolean, musicEnabled: boolean): void {
    this.sfxEnabled = Boolean(sfxEnabled);
    this.musicEnabled = Boolean(musicEnabled);

    if (this.ctx && this.sfxGain) {
      const targetSfx = this.sfxEnabled ? SFX_LEVEL : 0;
      this.sfxGain.gain.setTargetAtTime(targetSfx, this.ctx.currentTime, 0.02);
    }

    if (this.ctx && this.musicGain) {
      const targetMusic = this.musicEnabled ? MUSIC_LEVEL : 0;
      this.musicGain.gain.setTargetAtTime(targetMusic, this.ctx.currentTime, 0.05);
    }

    if (this.musicEnabled && this.unlocked && !this.pageHidden && !this.disposed && !this.portalMuted && !this.adMuted) {
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  getSettings(): AudioSettings {
    return {
      sfxEnabled: this.sfxEnabled,
      musicEnabled: this.musicEnabled,
    };
  }

  /** CrazyGames `muteAudio` setting — overrides in-game toggles. */
  setPortalMuted(muted: boolean): void {
    this.portalMuted = Boolean(muted);
    this.applyMasterGain();
  }

  /** Mute only while a portal video ad is actually playing. */
  setAdMuted(muted: boolean): void {
    this.adMuted = Boolean(muted);
    this.applyMasterGain();
  }

  private masterTarget(): number {
    if (this.pageHidden || this.portalMuted || this.adMuted) return 0.0001;
    return MASTER_LEVEL;
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.masterTarget(), this.ctx.currentTime, 0.03);
    if (this.portalMuted || this.adMuted) {
      this.stopMusicLoop();
    } else if (this.musicEnabled && this.unlocked && !this.pageHidden && !this.disposed) {
      this.startMusicLoop();
    }
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  /**
   * Optional adaptive intensity hook (0 = calm, 1 = booming rush hour / overdrive).
   * Subtly opens the marimba/shaker pulse layers without raising loudness uncomfortably.
   */
  setMusicEnergy(energy: number): void {
    this.musicEnergy = clamp(energy, 0, 1);
  }

  /**
   * Signature locomotive whistles & departure chimes per era.
   */
  playWhistle(locoClass: LocoClass): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = nowMs();
    if (
      now - this.lastWhistleGlobalMs < COOLDOWN_MS.whistleGlobal ||
      now - this.lastWhistleClassMs[locoClass] < COOLDOWN_MS.whistleClass
    ) {
      return;
    }
    this.lastWhistleGlobalMs = now;
    this.lastWhistleClassMs[locoClass] = now;

    if (!this.canAllocateVoice(2)) return;

    switch (locoClass) {
      case 'steam':
        this.synthSteamWhistle(ctx, this.sfxGain);
        break;
      case 'diesel':
        this.synthDieselHorn(ctx, this.sfxGain);
        break;
      case 'electric':
        this.synthElectricChime(ctx, this.sfxGain);
        break;
      case 'maglev':
        this.synthMaglevSweep(ctx, this.sfxGain);
        break;
    }
  }

  /**
   * Harmonic ascending cash chime with strict cooldown throttling so 100+ trains NEVER clip.
   */
  playCoin(combo = 0): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = nowMs();
    if (now - this.lastCoinMs < COOLDOWN_MS.coin) return;
    this.lastCoinMs = now;

    if (!this.canAllocateVoice(1)) return;

    const t = ctx.currentTime;
    const step = clamp(Math.floor(combo), 0, COIN_SCALE_HZ.length - 1);
    const freq = COIN_SCALE_HZ[step];

    // Primary pure coin bell
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(freq, t);

    // Metallic overtone shimmer (decays rapidly so rapid combos stay airy)
    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(freq * 2.004, t);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.linearRampToValueAtTime(0.22, t + 0.006);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.0001, t);
    shimmerGain.gain.linearRampToValueAtTime(0.075, t + 0.004);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

    body.connect(bodyGain);
    bodyGain.connect(this.sfxGain);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(this.sfxGain);

    this.trackVoice(body, t, t + 0.26);
    this.trackVoice(shimmer, t, t + 0.11);

    // Subtle sparkle echo fifth on active combos
    if (combo >= 2 && this.canAllocateVoice(1)) {
      const spark = ctx.createOscillator();
      spark.type = 'sine';
      spark.frequency.setValueAtTime(Math.min(freq * 1.498, 2637), t + 0.048);

      const sparkGain = ctx.createGain();
      sparkGain.gain.setValueAtTime(0.0001, t + 0.048);
      sparkGain.gain.linearRampToValueAtTime(0.09, t + 0.056);
      sparkGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);

      spark.connect(sparkGain);
      sparkGain.connect(this.sfxGain);
      this.trackVoice(spark, t + 0.048, t + 0.23);
    }
  }

  /**
   * Crisp wooden/brass mechanical click + rising pitch pop for upgrades.
   */
  playUpgrade(level = 1): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = nowMs();
    if (now - this.lastUpgradeMs < COOLDOWN_MS.upgrade) return;
    this.lastUpgradeMs = now;

    if (!this.canAllocateVoice(2)) return;

    const t = ctx.currentTime;
    // Clamp harmonic climb gracefully so high levels stay pleasant on phone speakers.
    const semitoneOffset = clamp(level % 16, 0, 15);
    const pitchMult = Math.pow(2, semitoneOffset / 24); // gentle half-semitone staircase

    // Wooden/brass tactile transient click
    if (this.whiteNoiseBuffer) {
      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = this.whiteNoiseBuffer;

      const clickFilter = ctx.createBiquadFilter();
      clickFilter.type = 'bandpass';
      clickFilter.frequency.setValueAtTime(2100 * (0.95 + 0.03 * semitoneOffset), t);
      clickFilter.Q.setValueAtTime(2.6, t);

      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(0.0001, t);
      clickGain.gain.linearRampToValueAtTime(0.24, t + 0.002);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.024);

      clickSrc.connect(clickFilter);
      clickFilter.connect(clickGain);
      clickGain.connect(this.sfxGain);
      this.trackVoice(clickSrc, t, t + 0.03, Math.random() * 0.5);
    }

    // Crisp hollow wood-block pop
    const pop = ctx.createOscillator();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(260 * pitchMult, t);
    pop.frequency.exponentialRampToValueAtTime(520 * pitchMult, t + 0.055);

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, t);
    popGain.gain.linearRampToValueAtTime(0.26, t + 0.005);
    popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

    pop.connect(popGain);
    popGain.connect(this.sfxGain);
    this.trackVoice(pop, t, t + 0.11);

    // Bright brass confirmation ping right after click
    const ping = ctx.createOscillator();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(587.33 * pitchMult, t + 0.032);
    ping.frequency.exponentialRampToValueAtTime(880.0 * pitchMult, t + 0.14);

    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(0.0001, t + 0.032);
    pingGain.gain.linearRampToValueAtTime(0.14, t + 0.042);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

    ping.connect(pingGain);
    pingGain.connect(this.sfxGain);
    this.trackVoice(ping, t + 0.032, t + 0.21);
  }

  /**
   * Punchy overdrive turbo-whoosh + crisp double rail clack for tap boosts.
   */
  playBoostTap(): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = nowMs();
    if (now - this.lastBoostMs < COOLDOWN_MS.boostTap) return;
    this.lastBoostMs = now;

    if (!this.canAllocateVoice(2)) return;

    const t = ctx.currentTime;

    // Double rail clack ("ka-clack")
    if (this.whiteNoiseBuffer) {
      this.playClackBurst(ctx, this.sfxGain, t, 1280, 0.18, 0.02);
      this.playClackBurst(ctx, this.sfxGain, t + 0.026, 2050, 0.13, 0.018);
    }

    // Pressurized steam/turbo whoosh sweep
    if (this.pinkNoiseBuffer) {
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.5, t);
      filter.frequency.setValueAtTime(340, t);
      filter.frequency.exponentialRampToValueAtTime(2600, t + 0.16);
      filter.frequency.exponentialRampToValueAtTime(900, t + 0.24);

      const whooshGain = ctx.createGain();
      whooshGain.gain.setValueAtTime(0.0001, t);
      whooshGain.gain.linearRampToValueAtTime(0.32, t + 0.025);
      whooshGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);

      whoosh.connect(filter);
      filter.connect(whooshGain);
      whooshGain.connect(this.sfxGain);
      this.trackVoice(whoosh, t, t + 0.27, Math.random() * 0.4);
    }

    // Upward kinetic zip
    const zip = ctx.createOscillator();
    zip.type = 'triangle';
    zip.frequency.setValueAtTime(155, t);
    zip.frequency.exponentialRampToValueAtTime(510, t + 0.13);

    const zipGain = ctx.createGain();
    zipGain.gain.setValueAtTime(0.0001, t);
    zipGain.gain.linearRampToValueAtTime(0.16, t + 0.012);
    zipGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

    zip.connect(zipGain);
    zipGain.connect(this.sfxGain);
    this.trackVoice(zip, t, t + 0.18);
  }

  /**
   * Celebratory brass/chime arpeggio for region unlocks, IPO prestige, contracts, and daily rewards.
   */
  playFanfare(): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = nowMs();
    if (now - this.lastFanfareMs < COOLDOWN_MS.fanfare) return;
    this.lastFanfareMs = now;

    if (!this.canAllocateVoice(3)) return;

    const t = ctx.currentTime;
    // D major triumphant arpeggio (D5 -> F#5 -> A5 -> D6)
    const notes = [587.33, 739.99, 880.0, 1174.66];
    const spacing = 0.075;

    for (let i = 0; i < notes.length; i++) {
      const start = t + i * spacing;
      const isFinal = i === notes.length - 1;
      const duration = isFinal ? 0.68 : 0.34;
      const freq = notes[i];

      const brass = ctx.createOscillator();
      brass.type = 'triangle';
      brass.frequency.setValueAtTime(freq, start);

      const bell = ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, start);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, start);
      filter.frequency.exponentialRampToValueAtTime(1400, start + duration);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(isFinal ? 0.24 : 0.18, start + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      const bellEnv = ctx.createGain();
      bellEnv.gain.setValueAtTime(0.0001, start);
      bellEnv.gain.linearRampToValueAtTime(isFinal ? 0.09 : 0.06, start + 0.01);
      bellEnv.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.72);

      brass.connect(filter);
      filter.connect(env);
      env.connect(this.sfxGain);

      bell.connect(bellEnv);
      bellEnv.connect(this.sfxGain);

      this.trackVoice(brass, start, start + duration + 0.02);
      this.trackVoice(bell, start, start + duration * 0.75 + 0.02);
    }

    // Warm sustaining base chord underneath (D4 + A4)
    const padNotes = [293.66, 440.0];
    const padStart = t + 0.22;
    for (let i = 0; i < padNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(padNotes[i], padStart);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, padStart);
      gain.gain.linearRampToValueAtTime(0.11, padStart + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, padStart + 0.85);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      this.trackVoice(osc, padStart, padStart + 0.88);
    }
  }

  /**
   * Cheerful station bell for Surge / Golden Express, subtle muted brass for Market Dip.
   */
  playEventAlert(positive: boolean): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain) return;

    const now = nowMs();
    if (now - this.lastEventMs < COOLDOWN_MS.eventAlert) return;
    this.lastEventMs = now;

    if (!this.canAllocateVoice(2)) return;

    const t = ctx.currentTime;

    if (positive) {
      // Bright double station chime: A5 -> D6
      const freqs = [880.0, 1174.66];
      for (let i = 0; i < freqs.length; i++) {
        const start = t + i * 0.105;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freqs[i], start);

        const over = ctx.createOscillator();
        over.type = 'triangle';
        over.frequency.setValueAtTime(freqs[i] * 2.002, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.2, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);

        const overGain = ctx.createGain();
        overGain.gain.setValueAtTime(0.0001, start);
        overGain.gain.linearRampToValueAtTime(0.055, start + 0.006);
        overGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        over.connect(overGain);
        overGain.connect(this.sfxGain);

        this.trackVoice(osc, start, start + 0.4);
        this.trackVoice(over, start, start + 0.18);
      }
      return;
    }

    // Subtle muted brass descending interval: F4 -> D4
    const notes = [349.23, 293.66];
    for (let i = 0; i < notes.length; i++) {
      const start = t + i * 0.145;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], start);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(640, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      this.trackVoice(osc, start, start + 0.3);
    }
  }

  /**
   * Gentle throttled chug / rail-clack ambience tick for moving trains.
   */
  playChugTick(intensity = 0.5): void {
    const ctx = this.readySfxContext();
    if (!ctx || !this.sfxGain || !this.pinkNoiseBuffer) return;

    const now = nowMs();
    if (now - this.lastChugMs < COOLDOWN_MS.chug) return;
    this.lastChugMs = now;

    if (!this.canAllocateVoice(1)) return;

    const t = ctx.currentTime;
    const clamped = clamp(intensity, 0.1, 1.0);
    const accent = this.chugPhase === 0 ? 1.0 : 0.68;
    this.chugPhase ^= 1;

    // Soft filtered steam puff
    const puff = ctx.createBufferSource();
    puff.buffer = this.pinkNoiseBuffer;

    const puffFilter = ctx.createBiquadFilter();
    puffFilter.type = 'bandpass';
    puffFilter.frequency.setValueAtTime(accent > 0.8 ? 440 : 620, t);
    puffFilter.Q.setValueAtTime(1.1, t);

    const puffGain = ctx.createGain();
    const vol = 0.055 * clamped * accent;
    puffGain.gain.setValueAtTime(0.0001, t);
    puffGain.gain.linearRampToValueAtTime(vol, t + 0.008);
    puffGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.058);

    puff.connect(puffFilter);
    puffFilter.connect(puffGain);
    puffGain.connect(this.sfxGain);
    this.trackVoice(puff, t, t + 0.065, Math.random() * 0.6);

    // Subtle track-tie click on accented beat
    if (accent > 0.8 && this.whiteNoiseBuffer && this.activeVoices < MAX_ACTIVE_VOICES - 4) {
      this.playClackBurst(ctx, this.sfxGain, t, 1550, 0.028 * clamped, 0.014);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopMusicLoop();

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }

    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.silentUnlockBuffer = null;
    this.unlocked = false;
    this.activeVoices = 0;
  }

  // ---- Graph Initialization & Buffers ----

  private initGraph(): boolean {
    const AudioCtx = resolveAudioContextCtor();
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = this.sfxEnabled ? SFX_LEVEL : 0;

      const musicGain = ctx.createGain();
      musicGain.gain.value = this.musicEnabled ? MUSIC_LEVEL : 0;

      const masterFilter = ctx.createBiquadFilter();
      masterFilter.type = 'lowpass';
      masterFilter.frequency.value = 14000;
      masterFilter.Q.value = 0.7;

      // Soft brickwall limiter so dense train cascades never distort.
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 10;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.masterTarget();

      sfxGain.connect(masterFilter);
      musicGain.connect(masterFilter);
      masterFilter.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.sfxGain = sfxGain;
      this.musicGain = musicGain;
      this.masterGain = masterGain;

      this.createSharedBuffers(ctx);

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.onVisibilityChange);
      }

      return true;
    } catch {
      return false;
    }
  }

  private createSharedBuffers(ctx: AudioContext): void {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate; // 1 second reused across all noise bursts

    // White noise
    const white = ctx.createBuffer(1, length, sampleRate);
    const whiteData = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }

    // Warm pink noise (Paul Kellet's economical 3-pole approximation)
    const pink = ctx.createBuffer(1, length, sampleRate);
    const pinkData = pink.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const w = whiteData[i];
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      pinkData[i] = (b0 + b1 + b2 + w * 0.1848) * 0.24;
    }

    const silent = ctx.createBuffer(1, 1, sampleRate);

    this.whiteNoiseBuffer = white;
    this.pinkNoiseBuffer = pink;
    this.silentUnlockBuffer = silent;
  }

  private readySfxContext(): AudioContext | null {
    if (!this.sfxEnabled || this.disposed || this.pageHidden || !this.ctx || !this.sfxGain) {
      return null;
    }
    if (this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  private canAllocateVoice(needed: number): boolean {
    return this.activeVoices + needed <= MAX_ACTIVE_VOICES;
  }

  private trackVoice(
    node: AudioScheduledSourceNode,
    startTime: number,
    stopTime: number,
    bufferOffset?: number,
  ): void {
    this.activeVoices++;
    node.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };

    if (bufferOffset !== undefined && 'buffer' in node) {
      (node as AudioBufferSourceNode).start(startTime, bufferOffset);
    } else {
      node.start(startTime);
    }
    node.stop(stopTime);
  }

  private playClackBurst(
    ctx: AudioContext,
    dest: AudioNode,
    start: number,
    centerHz: number,
    volume: number,
    duration: number,
  ): void {
    if (!this.whiteNoiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerHz, start);
    filter.Q.setValueAtTime(2.8, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.trackVoice(src, start, start + duration + 0.006, Math.random() * 0.5);
  }

  // ---- Locomotive Whistles & Horns ----

  private synthSteamWhistle(ctx: AudioContext, dest: AudioNode): void {
    const t = ctx.currentTime;
    const duration = 0.5;
    // Warm classic 3-chime steam chord: D4 + F#4 + A4
    const chord = [293.66, 369.99, 440.0];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.1, t);
    filter.frequency.setValueAtTime(1350, t);
    filter.frequency.linearRampToValueAtTime(2200, t + 0.1);
    filter.frequency.exponentialRampToValueAtTime(1100, t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.24, t + 0.05);
    env.gain.setValueAtTime(0.21, t + 0.28);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    filter.connect(env);
    env.connect(dest);

    for (let i = 0; i < chord.length; i++) {
      const base = chord[i];
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      // Authentic steam-pressure scoop on attack & soft droop on release
      osc.frequency.setValueAtTime(base * 0.965, t);
      osc.frequency.exponentialRampToValueAtTime(base, t + 0.075);
      osc.frequency.setValueAtTime(base, t + 0.34);
      osc.frequency.exponentialRampToValueAtTime(base * 0.985, t + duration);

      const mix = ctx.createGain();
      mix.gain.value = i === 0 ? 0.5 : i === 1 ? 0.36 : 0.28;
      osc.connect(mix);
      mix.connect(filter);
      this.trackVoice(osc, t, t + duration + 0.02);
    }

    // Breathy steam hiss layer
    if (this.pinkNoiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.pinkNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, t);
      bp.Q.setValueAtTime(1.6, t);

      const hissGain = ctx.createGain();
      hissGain.gain.setValueAtTime(0.0001, t);
      hissGain.gain.linearRampToValueAtTime(0.09, t + 0.04);
      hissGain.gain.exponentialRampToValueAtTime(0.0001, t + duration * 0.95);

      hiss.connect(bp);
      bp.connect(hissGain);
      hissGain.connect(dest);
      this.trackVoice(hiss, t, t + duration + 0.02, Math.random() * 0.4);
    }
  }

  private synthDieselHorn(ctx: AudioContext, dest: AudioNode): void {
    const t = ctx.currentTime;
    const duration = 0.54;
    // Deep freight Nathan-inspired chord: D#3 + F#3 + B3
    const tones = [155.56, 185.0, 246.94];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, t);
    filter.Q.setValueAtTime(1.8, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.28, t + 0.022);
    env.gain.setValueAtTime(0.24, t + 0.36);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    filter.connect(env);
    env.connect(dest);

    for (let i = 0; i < tones.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(tones[i] * 0.992, t);
      osc.frequency.linearRampToValueAtTime(tones[i], t + 0.04);

      const mix = ctx.createGain();
      mix.gain.value = i === 0 ? 0.42 : 0.3;
      osc.connect(mix);
      mix.connect(filter);
      this.trackVoice(osc, t, t + duration + 0.02);
    }
  }

  private synthElectricChime(ctx: AudioContext, dest: AudioNode): void {
    const t = ctx.currentTime;
    // Crisp high-speed rail departure chime: F#5 -> C#6
    const notes = [739.99, 1108.73];
    for (let i = 0; i < notes.length; i++) {
      const start = t + i * 0.1;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], start);

      const harmonic = ctx.createOscillator();
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(notes[i] * 2.0, start);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, start);
      g1.gain.linearRampToValueAtTime(0.2, start + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, start);
      g2.gain.linearRampToValueAtTime(0.055, start + 0.005);
      g2.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);

      osc.connect(g1);
      g1.connect(dest);
      harmonic.connect(g2);
      g2.connect(dest);

      this.trackVoice(osc, start, start + 0.38);
      this.trackVoice(harmonic, start, start + 0.16);
    }
  }

  private synthMaglevSweep(ctx: AudioContext, dest: AudioNode): void {
    const t = ctx.currentTime;
    const duration = 0.52;

    // Futuristic electromagnetic Doppler hum
    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(196.0, t);
    carrier.frequency.exponentialRampToValueAtTime(587.33, t + 0.2);
    carrier.frequency.exponentialRampToValueAtTime(293.66, t + duration);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(98.0, t);
    sub.frequency.exponentialRampToValueAtTime(293.66, t + 0.2);
    sub.frequency.exponentialRampToValueAtTime(146.83, t + duration);

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.0001, t);
    humGain.gain.linearRampToValueAtTime(0.19, t + 0.14);
    humGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    carrier.connect(humGain);
    sub.connect(humGain);
    humGain.connect(dest);
    this.trackVoice(carrier, t, t + duration + 0.02);
    this.trackVoice(sub, t, t + duration + 0.02);

    // Air-cushion pass-by whoosh
    if (this.pinkNoiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.pinkNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(2.0, t);
      bp.frequency.setValueAtTime(260, t);
      bp.frequency.exponentialRampToValueAtTime(2200, t + 0.21);
      bp.frequency.exponentialRampToValueAtTime(480, t + duration);

      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.0001, t);
      airGain.gain.linearRampToValueAtTime(0.24, t + 0.17);
      airGain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      air.connect(bp);
      bp.connect(airGain);
      airGain.connect(dest);
      this.trackVoice(air, t, t + duration + 0.02, Math.random() * 0.4);
    }
  }

  // ---- Adaptive Marimba / Acoustic Background Pulse ----

  private startMusicLoop(): void {
    if (this.musicTimer !== null || !this.ctx || !this.musicGain || !this.musicEnabled || this.pageHidden) {
      return;
    }

    this.nextNoteTime = this.ctx.currentTime + 0.06;
    this.musicTimer = setInterval(() => {
      this.pumpMusicScheduler();
    }, SCHEDULER_INTERVAL_MS);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private pumpMusicScheduler(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.musicEnabled || this.pageHidden || ctx.state !== 'running') {
      return;
    }

    const horizon = ctx.currentTime + SCHEDULER_LOOKAHEAD_SEC;
    // Recover cleanly if tab resumed after a long delay.
    if (this.nextNoteTime < ctx.currentTime - 0.1) {
      this.nextNoteTime = ctx.currentTime + 0.04;
    }

    while (this.nextNoteTime < horizon) {
      this.scheduleMusicStep(ctx, this.musicGain, this.musicStep, this.nextNoteTime);
      this.nextNoteTime += EIGHTH_SEC;
      this.musicStep = (this.musicStep + 1) & 31;
    }
  }

  private scheduleMusicStep(
    ctx: AudioContext,
    dest: AudioNode,
    step: number,
    time: number,
  ): void {
    const barIndex = step >> 3;
    const eighth = step & 7;
    const bar = MUSIC_BARS[barIndex];

    // Warm acoustic upright-bass pulse on beats 1 and 3
    if (eighth === 0 || eighth === 4) {
      const bassHz = eighth === 0 ? bar.bassHz : bar.bassAltHz;
      this.playBassPluck(ctx, dest, bassHz, time);
    }

    // Marimba arpeggio — calmer on low energy, fuller sparkle on high energy
    const playMarimba =
      eighth === 0 ||
      eighth === 2 ||
      eighth === 4 ||
      eighth === 6 ||
      (this.musicEnergy > 0.35 && eighth === 3) ||
      (this.musicEnergy > 0.65 && (eighth === 5 || eighth === 7));

    if (playMarimba) {
      const vel = eighth % 2 === 0 ? 0.16 : 0.1;
      this.playMarimbaNote(ctx, dest, bar.marimbaHz[eighth], time, vel);
    }

    // Feather-light brush rail texture on off-beats when network is bustling
    if (this.musicEnergy > 0.25 && this.pinkNoiseBuffer && (eighth === 2 || eighth === 6)) {
      const brush = ctx.createBufferSource();
      brush.buffer = this.pinkNoiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3400, time);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.032 * (0.6 + this.musicEnergy * 0.4), time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

      brush.connect(hp);
      hp.connect(g);
      g.connect(dest);
      brush.start(time, Math.random() * 0.5);
      brush.stop(time + 0.06);
    }
  }

  private playMarimbaNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    velocity: number,
  ): void {
    // Wooden marimba fundamental
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(freq, time);

    // Classic rosewood bar 4x overtone knock
    const mallet = ctx.createOscillator();
    mallet.type = 'sine';
    mallet.frequency.setValueAtTime(freq * 4, time);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, time);
    bodyGain.gain.linearRampToValueAtTime(velocity, time + 0.005);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);

    const malletGain = ctx.createGain();
    malletGain.gain.setValueAtTime(0.0001, time);
    malletGain.gain.linearRampToValueAtTime(velocity * 0.22, time + 0.003);
    malletGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.042);

    body.connect(bodyGain);
    bodyGain.connect(dest);
    mallet.connect(malletGain);
    malletGain.connect(dest);

    body.start(time);
    body.stop(time + 0.34);
    mallet.start(time);
    mallet.stop(time + 0.048);
  }

  private playBassPluck(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, time);
    lp.frequency.exponentialRampToValueAtTime(160, time + 0.42);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.24, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.48);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + 0.5);
  }
}

export const audioEngine = new AudioEngine();
export default audioEngine;
