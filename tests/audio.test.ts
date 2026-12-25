import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/audio/AudioEngine.ts';
import { HapticsController } from '../src/audio/Haptics.ts';

function createMockAudioContext() {
  const createdOscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }> = [];
  const createdBufferSources: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }> = [];

  const makeParam = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  });

  const makeNode = () => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
  });

  class MockAudioContext {
    state: AudioContextState = 'running';
    currentTime = 0;
    sampleRate = 44100;
    destination = makeNode();
    resume = vi.fn().mockResolvedValue(undefined);
    close = vi.fn().mockResolvedValue(undefined);

    createGain() {
      return { ...makeNode(), gain: makeParam() };
    }

    createBiquadFilter() {
      return {
        ...makeNode(),
        type: 'lowpass',
        frequency: makeParam(),
        Q: makeParam(),
      };
    }

    createDynamicsCompressor() {
      return {
        ...makeNode(),
        threshold: makeParam(),
        knee: makeParam(),
        ratio: makeParam(),
        attack: makeParam(),
        release: makeParam(),
      };
    }

    createBuffer(_channels: number, length: number, _sampleRate: number) {
      const data = new Float32Array(length);
      return {
        length,
        getChannelData: () => data,
      };
    }

    createOscillator() {
      const osc = {
        ...makeNode(),
        type: 'sine',
        frequency: makeParam(),
        onended: null as (() => void) | null,
        start: vi.fn(),
        stop: vi.fn(),
      };
      createdOscillators.push(osc);
      return osc;
    }

    createBufferSource() {
      const src = {
        ...makeNode(),
        buffer: null,
        onended: null as (() => void) | null,
        start: vi.fn(),
        stop: vi.fn(),
      };
      createdBufferSources.push(src);
      return src;
    }
  }

  return { MockAudioContext, createdOscillators, createdBufferSources };
}

describe('HapticsController', () => {
  const originalNavigator = globalThis.navigator;
  const originalCapacitor = (globalThis as { Capacitor?: unknown }).Capacitor;

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
    (globalThis as { Capacitor?: unknown }).Capacitor = originalCapacitor;
    vi.restoreAllMocks();
  });

  it('falls back to navigator.vibrate and respects hapticsEnabled', () => {
    const vibrate = vi.fn().mockReturnValue(true);
    Object.defineProperty(globalThis, 'navigator', {
      value: { vibrate },
      configurable: true,
    });
    (globalThis as { Capacitor?: unknown }).Capacitor = undefined;

    const h = new HapticsController();
    h.light();
    h.medium();
    h.heavy();
    h.success();
    h.coin();

    expect(vibrate).toHaveBeenCalledTimes(5);
    expect(vibrate).toHaveBeenNthCalledWith(4, [14, 42, 24]);

    vibrate.mockClear();
    h.setEnabled(false);
    h.heavy();
    h.success();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('uses Capacitor native plugin when available and throttles rapid coin buzzes', () => {
    const impact = vi.fn().mockResolvedValue(undefined);
    const notification = vi.fn().mockResolvedValue(undefined);
    (globalThis as { Capacitor?: unknown }).Capacitor = {
      isNativePlatform: () => true,
      isPluginAvailable: () => true,
      Plugins: { Haptics: { impact, notification } },
    };

    const h = new HapticsController();
    for (let i = 0; i < 100; i++) {
      h.coin();
    }
    expect(impact).toHaveBeenCalledTimes(1);
    expect(impact).toHaveBeenCalledWith({ style: 'LIGHT' });

    h.success();
    expect(notification).toHaveBeenCalledWith({ type: 'SUCCESS' });
  });
});

describe('AudioEngine', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    vi.restoreAllMocks();
  });

  it('safely no-ops when AudioContext is unavailable or locked', () => {
    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
    const engine = new AudioEngine();

    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.playWhistle('steam')).not.toThrow();
    expect(() => engine.playCoin(3)).not.toThrow();
    expect(() => engine.playUpgrade(5)).not.toThrow();
    expect(() => engine.playBoostTap()).not.toThrow();
    expect(() => engine.playFanfare()).not.toThrow();
    expect(() => engine.playEventAlert(true)).not.toThrow();
    expect(() => engine.playEventAlert(false)).not.toThrow();
    expect(() => engine.playChugTick(0.7)).not.toThrow();
    expect(engine.isUnlocked()).toBe(false);
  });

  it('unlocks once, synthesizes all SFX, and throttles 100+ simultaneous coin deliveries', () => {
    const { MockAudioContext, createdOscillators, createdBufferSources } = createMockAudioContext();
    Object.defineProperty(globalThis, 'window', {
      value: { AudioContext: MockAudioContext },
      configurable: true,
    });

    const engine = new AudioEngine();
    engine.unlock();
    expect(engine.isUnlocked()).toBe(true);

    // 1-sample iOS silent unlock buffer played once
    expect(createdBufferSources).toHaveLength(1);

    // 100 simultaneous deliveries -> strictly throttled to 1 coin chime burst
    for (let i = 0; i < 100; i++) {
      engine.playCoin(i);
    }
    const coinOscCount = createdOscillators.length;
    expect(coinOscCount).toBe(2); // body + shimmer only (combo=0)

    // Advance past cooldown and play high-combo coin + complete SFX suite
    vi.advanceTimersByTime(100);
    // Simulate ended callbacks so voice budget frees naturally
    createdOscillators.forEach((o) => o.onended?.());
    createdBufferSources.forEach((s) => s.onended?.());

    engine.playCoin(4);
    expect(createdOscillators.length).toBeGreaterThan(coinOscCount);

    vi.advanceTimersByTime(300);
    createdOscillators.forEach((o) => o.onended?.());
    createdBufferSources.forEach((s) => s.onended?.());

    engine.playWhistle('steam');
    vi.advanceTimersByTime(300);
    createdOscillators.forEach((o) => o.onended?.());
    createdBufferSources.forEach((s) => s.onended?.());
    engine.playWhistle('diesel');
    vi.advanceTimersByTime(300);
    createdOscillators.forEach((o) => o.onended?.());
    engine.playWhistle('electric');
    vi.advanceTimersByTime(300);
    createdOscillators.forEach((o) => o.onended?.());
    engine.playWhistle('maglev');
    vi.advanceTimersByTime(300);
    createdOscillators.forEach((o) => o.onended?.());
    createdBufferSources.forEach((s) => s.onended?.());

    engine.playUpgrade(4);
    engine.playBoostTap();
    engine.playFanfare();
    engine.playEventAlert(true);
    vi.advanceTimersByTime(300);
    engine.playEventAlert(false);
    engine.playChugTick(0.6);

    // Chug burst throttled cleanly
    const bufBefore = createdBufferSources.length;
    for (let i = 0; i < 50; i++) {
      engine.playChugTick(1);
    }
    expect(createdBufferSources.length).toBe(bufBefore);

    engine.dispose();
  });

  it('starts and stops adaptive music scheduler independently of SFX', () => {
    const { MockAudioContext, createdOscillators } = createMockAudioContext();
    Object.defineProperty(globalThis, 'window', {
      value: { AudioContext: MockAudioContext },
      configurable: true,
    });

    const engine = new AudioEngine();
    engine.unlock();
    engine.setSettings(false, true);

    expect(engine.getSettings()).toEqual({ sfxEnabled: false, musicEnabled: true });

    // SFX muted -> produces zero oscillators
    engine.playUpgrade(2);
    expect(createdOscillators).toHaveLength(0);

    // Music scheduler runs and schedules marimba/bass notes
    vi.advanceTimersByTime(240);
    expect(createdOscillators.length).toBeGreaterThan(0);

    // Muting music stops scheduling completely
    engine.setSettings(false, false);
    const countAfterStop = createdOscillators.length;
    vi.advanceTimersByTime(600);
    expect(createdOscillators.length).toBe(countAfterStop);

    engine.dispose();
  });
});
