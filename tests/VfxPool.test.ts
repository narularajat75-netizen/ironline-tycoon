import { describe, expect, it, vi } from 'vitest';
import {
  COIN_CAPACITY,
  PARTICLE_CAPACITY,
  TEXT_CAPACITY,
  VfxPool,
  evalSquashStretch,
} from '../src/render/VfxPool';

function createMockCtx(): CanvasRenderingContext2D {
  const noop = () => {};
  return {
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    strokeText: noop,
  } as unknown as CanvasRenderingContext2D;
}

describe('VfxPool', () => {
  it('enforces exact pool capacities and tracks drops on overflow', () => {
    const pool = new VfxPool({ reducedMotion: false });
    expect(pool.particleCapacity).toBe(420);
    expect(pool.coinCapacity).toBe(96);
    expect(pool.textCapacity).toBe(64);

    // Fill particle pool past capacity
    for (let i = 0; i < PARTICLE_CAPACITY + 25; i++) {
      pool.spawnSteam(10, 20);
    }
    const countsAfterParticles = pool.getCounts();
    expect(countsAfterParticles.particles).toBe(PARTICLE_CAPACITY);
    expect(countsAfterParticles.drops).toBe(25);

    // Fill coin pool past capacity (max 24 per call)
    for (let i = 0; i < 5; i++) {
      pool.spawnCoins(100, 300, 80, 30, 24, 10);
    }
    const countsAfterCoins = pool.getCounts();
    expect(countsAfterCoins.coins).toBe(COIN_CAPACITY);
    expect(countsAfterCoins.drops).toBe(25 + (120 - COIN_CAPACITY));

    // Fill text pool past capacity (recycles oldest, keeps count at 64)
    for (let i = 0; i < TEXT_CAPACITY + 5; i++) {
      pool.spawnText(100, 200, `+$${i}`);
    }
    const countsAfterText = pool.getCounts();
    expect(countsAfterText.texts).toBe(TEXT_CAPACITY);
    expect(countsAfterText.drops).toBe(25 + (120 - COIN_CAPACITY) + 5);
  });

  it('returns reusable objects from getCounts() and getShakeOffset() (zero allocation)', () => {
    const pool = new VfxPool({ reducedMotion: false });
    const c1 = pool.getCounts();
    pool.spawnSpark(50, 50, 8);
    const c2 = pool.getCounts();
    expect(c2).toBe(c1);
    expect(c2.particles).toBe(8);

    pool.triggerShake(4, 0.25);
    pool.update(0.016, false);
    const s1 = pool.getShakeOffset();
    pool.update(0.016, false);
    const s2 = pool.getShakeOffset();
    expect(s2).toBe(s1);
    expect(Math.hypot(s2.x, s2.y)).toBeGreaterThan(0);
    expect(Math.hypot(s2.x, s2.y)).toBeLessThanOrEqual(8.1);
  });

  it('fires onCoinArrive callback when bezier coins reach the HUD target', () => {
    const onCoinArrive = vi.fn();
    const pool = new VfxPool({ onCoinArrive, reducedMotion: false });
    pool.spawnCoins(180, 320, 60, 28, 6, 25);
    expect(pool.getCounts().coins).toBe(6);

    for (let i = 0; i < 80; i++) {
      pool.update(0.016, false);
    }

    expect(pool.getCounts().coins).toBe(0);
    expect(onCoinArrive).toHaveBeenCalledTimes(6);
    expect(onCoinArrive).toHaveBeenCalledWith(25, 60, 28);
  });

  it('respects prefers-reduced-motion cleanly', () => {
    const pool = new VfxPool({ reducedMotion: true });
    pool.triggerShake(6, 0.4);
    pool.update(0.016, false);
    expect(pool.getShakeOffset()).toEqual({ x: 0, y: 0 });

    const confettiSpawned = pool.spawnConfetti(100, 100, 48);
    expect(confettiSpawned).toBeLessThanOrEqual(8);

    const coinsSpawned = pool.spawnCoins(100, 300, 60, 20, 10, 5);
    expect(coinsSpawned).toBe(3);
  });

  it('adapts qualityScale smoothly on frame spikes and lowPowerMode', () => {
    const pool = new VfxPool({ reducedMotion: false });
    expect(pool.getQualityScale()).toBe(1.0);

    // Simulate frame spike (>22.5ms)
    for (let i = 0; i < 40; i++) {
      pool.update(0.032, false);
    }
    expect(pool.getQualityScale()).toBeLessThan(0.6);

    // Explicit low power mode drops to 0.35
    for (let i = 0; i < 20; i++) {
      pool.update(0.016, true);
    }
    expect(pool.getQualityScale()).toBeCloseTo(0.35, 2);

    // Smooth recovery at 60 FPS
    for (let i = 0; i < 60; i++) {
      pool.update(0.016, false);
    }
    expect(pool.getQualityScale()).toBeGreaterThan(0.8);
  });

  it('evaluates volume-preserving squash-and-stretch curve', () => {
    const out = { scaleX: 1, scaleY: 1 };
    evalSquashStretch(0, 0.2, out);
    expect(out.scaleX).toBe(1);
    expect(out.scaleY).toBe(1);

    evalSquashStretch(0.14, 0.2, out);
    expect(out.scaleX).toBeGreaterThan(1.05);
    expect(out.scaleX * out.scaleY).toBeCloseTo(1, 5);

    evalSquashStretch(1, 0.2, out);
    expect(out.scaleX).toBe(1);
    expect(out.scaleY).toBe(1);
  });

  it('renders all active layers without leaking Canvas2D state', () => {
    const pool = new VfxPool({ reducedMotion: false });
    const ctx = createMockCtx();

    pool.spawnSteam(40, 80, 5, -20);
    pool.spawnSteam(60, 80, 0, -15, '#64748b', 6, 'smoke');
    pool.spawnSteam(80, 80, 0, -10, '#d6b89c', 5, 'dust');
    pool.spawnSpark(100, 100, 6);
    pool.spawnPlasma(120, 120, 4);
    pool.spawnBurst(140, 140, { kind: 'spark', count: 8, includeRing: true });
    pool.spawnConfetti(160, 160, 12);
    pool.spawnCoins(160, 260, 80, 30, 4, 10);
    pool.spawnText(160, 200, 'OVERDRIVE!', '#38bdf8', 1.25);

    // Advance past coin stagger delay
    pool.update(0.12, false);
    pool.render(ctx);

    expect(ctx.globalAlpha).toBe(1);
    expect(ctx.lineWidth).toBe(1);
    expect(ctx.lineCap).toBe('butt');
    expect(ctx.lineJoin).toBe('miter');
    expect(ctx.textAlign).toBe('start');
    expect(ctx.textBaseline).toBe('alphabetic');
    expect(ctx.font).toBe('10px sans-serif');
  });

  it('expires all pools cleanly and handles spawnCoins(0) and clear()', () => {
    const pool = new VfxPool({ reducedMotion: false });
    expect(pool.spawnCoins(0, 0, 50, 50, 0)).toBe(0);
    pool.spawnSpark(10, 10, 5);
    pool.spawnText(10, 10, '+$10');
    pool.clear();
    expect(pool.getCounts()).toEqual({ particles: 0, coins: 0, texts: 0, drops: 0 });
  });
});
