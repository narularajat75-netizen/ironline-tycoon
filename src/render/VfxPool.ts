/**
 * Zero-Allocation VFX & Tactile Animation Pool Manager
 * Ironline Tycoon: Rail Empire — 60–120 FPS Mobile Engine
 *
 * Strictly zero heap allocations inside update() and render():
 * - Pre-allocated Struct-of-Arrays (SoA) typed arrays for particles, coins, and floating text
 * - Pre-computed font lookup table (no template strings in render loop)
 * - Reusable output tuples for getShakeOffset(), getCounts(), and evalSquashStretch()
 * - Adaptive frame-time quality governor + lowPowerMode + prefers-reduced-motion support
 */

export type ParticleKind =
  | 'steam'
  | 'smoke'
  | 'spark'
  | 'plasma'
  | 'confetti'
  | 'dust'
  | 'ring';

export const PARTICLE_CAPACITY = 420;
export const COIN_CAPACITY = 96;
export const TEXT_CAPACITY = 64;

const KIND_STEAM = 0;
const KIND_SMOKE = 1;
const KIND_SPARK = 2;
const KIND_PLASMA = 3;
const KIND_CONFETTI = 4;
const KIND_DUST = 5;
const KIND_RING = 6;

const KIND_NAME_TO_ID: Readonly<Record<ParticleKind, number>> = {
  steam: KIND_STEAM,
  smoke: KIND_SMOKE,
  spark: KIND_SPARK,
  plasma: KIND_PLASMA,
  confetti: KIND_CONFETTI,
  dust: KIND_DUST,
  ring: KIND_RING,
};

// Brand colors anchored in docs/VISUAL_STYLE_GUIDE.md
const COLOR_DARK_NAVY = '#0b1826';
const COLOR_STEAM = '#f1f5f9';
const COLOR_SMOKE = '#64748b';
const COLOR_DUST = '#d6b89c';
const COLOR_GOLD = '#f5b83d';
const COLOR_GOLD_HIGHLIGHT = '#ffe08a';
const COLOR_GOLD_RIM = '#b45309';
const COLOR_CYAN = '#38bdf8';
const COLOR_MAGENTA = '#e879f9';

const CONFETTI_PALETTE: readonly string[] = [
  '#f5b83d',
  '#22c55e',
  '#38bdf8',
  '#f43f5e',
  '#a855f7',
  '#ffe08a',
];

// Quantized font strings pre-allocated once at module init (zero string churn in render())
const FONT_MIN_PX = 10;
const FONT_MAX_PX = 32;
const FONT_LUT: string[] = [];
for (let px = FONT_MIN_PX; px <= FONT_MAX_PX; px++) {
  FONT_LUT.push(
    `800 ${px}px ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
  );
}

const MAX_DT = 0.05;
const MAX_SHAKE_INTENSITY = 8.0;
const TWO_PI = Math.PI * 2;
const GRAVITY_SPARK = 340;
const GRAVITY_CONFETTI = 270;
const GRAVITY_DUST = -18;
const GRAVITY_STEAM = -42;

export interface VfxCounts {
  particles: number;
  coins: number;
  texts: number;
  drops: number;
}

export interface ShakeOffset {
  x: number;
  y: number;
}

export interface SquashStretch {
  scaleX: number;
  scaleY: number;
}

export type CoinArriveCallback = (value: number, x: number, y: number) => void;

export interface VfxPoolOptions {
  onCoinArrive?: CoinArriveCallback;
  reducedMotion?: boolean;
}

export interface BurstOptions {
  kind?: ParticleKind;
  count?: number;
  color?: string;
  secondaryColor?: string;
  speedMin?: number;
  speedMax?: number;
  size?: number;
  endSize?: number;
  lifeMin?: number;
  lifeMax?: number;
  angleCenter?: number;
  angleSpread?: number;
  includeRing?: boolean;
  ringColor?: string;
}

/**
 * Pure zero-allocation squash-and-stretch curve evaluator.
 * - Station loading bounce: progress 0..1, intensity ~0.18 (0.26 Golden Express)
 * - Tap-to-boost locomotive squash: progress 0..1, intensity ~0.14
 */
export function evalSquashStretch(
  progress: number,
  intensity: number,
  out: SquashStretch,
): SquashStretch {
  if (progress <= 0 || progress >= 1 || intensity <= 0) {
    out.scaleX = 1;
    out.scaleY = 1;
    return out;
  }
  const inv = 1 - progress;
  const osc = Math.sin(progress * TWO_PI * 1.75) * inv * inv * intensity;
  const sx = 1 + osc;
  out.scaleX = sx > 0.5 ? sx : 0.5;
  out.scaleY = 1 / out.scaleX;
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/**
 * Lightweight deterministic PRNG (xorshift32) for zero-overhead particle variation.
 */
class FastRng {
  private state: number;

  constructor(seed = 0x9e3779b9) {
    this.state = seed >>> 0 || 1;
  }

  next(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state * 2.3283064365386963e-10;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}

export class VfxPool {
  readonly particleCapacity = PARTICLE_CAPACITY;
  readonly coinCapacity = COIN_CAPACITY;
  readonly textCapacity = TEXT_CAPACITY;

  private readonly rng = new FastRng(0x51a7c2d3);
  private onCoinArrive: CoinArriveCallback | null;
  private reducedMotion = false;
  private qualityScale = 1.0;
  private avgFrameMs = 16.67;
  private lowPowerActive = false;

  // Counters & reusable return objects (strictly zero allocation)
  private activeParticles = 0;
  private activeCoins = 0;
  private activeTexts = 0;
  private drops = 0;
  private pCursor = 0;
  private cCursor = 0;
  private tCursor = 0;

  private readonly countsOut: VfxCounts = {
    particles: 0,
    coins: 0,
    texts: 0,
    drops: 0,
  };
  private readonly shakeOut: ShakeOffset = { x: 0, y: 0 };
  private readonly squashOut: SquashStretch = { scaleX: 1, scaleY: 1 };

  // Micro camera shake state
  private shakeIntensity = 0;
  private shakeDuration = 0;
  private shakeRemaining = 0;
  private shakeClock = 0;

  // ---- Particles SoA Pool (420) ----
  private readonly pActive = new Uint8Array(PARTICLE_CAPACITY);
  private readonly pKind = new Uint8Array(PARTICLE_CAPACITY);
  private readonly pX = new Float32Array(PARTICLE_CAPACITY);
  private readonly pY = new Float32Array(PARTICLE_CAPACITY);
  private readonly pVx = new Float32Array(PARTICLE_CAPACITY);
  private readonly pVy = new Float32Array(PARTICLE_CAPACITY);
  private readonly pAx = new Float32Array(PARTICLE_CAPACITY);
  private readonly pAy = new Float32Array(PARTICLE_CAPACITY);
  private readonly pAge = new Float32Array(PARTICLE_CAPACITY);
  private readonly pLife = new Float32Array(PARTICLE_CAPACITY);
  private readonly pSize = new Float32Array(PARTICLE_CAPACITY);
  private readonly pEndSize = new Float32Array(PARTICLE_CAPACITY);
  private readonly pAlpha = new Float32Array(PARTICLE_CAPACITY);
  private readonly pRot = new Float32Array(PARTICLE_CAPACITY);
  private readonly pRotSpeed = new Float32Array(PARTICLE_CAPACITY);
  private readonly pDrag = new Float32Array(PARTICLE_CAPACITY);
  private readonly pPhase = new Float32Array(PARTICLE_CAPACITY);
  private readonly pColor: string[];

  // ---- Flying Coins SoA Pool (96) ----
  private readonly cActive = new Uint8Array(COIN_CAPACITY);
  private readonly cStartX = new Float32Array(COIN_CAPACITY);
  private readonly cStartY = new Float32Array(COIN_CAPACITY);
  private readonly cCtrlX = new Float32Array(COIN_CAPACITY);
  private readonly cCtrlY = new Float32Array(COIN_CAPACITY);
  private readonly cTargetX = new Float32Array(COIN_CAPACITY);
  private readonly cTargetY = new Float32Array(COIN_CAPACITY);
  private readonly cX = new Float32Array(COIN_CAPACITY);
  private readonly cY = new Float32Array(COIN_CAPACITY);
  private readonly cAge = new Float32Array(COIN_CAPACITY);
  private readonly cLife = new Float32Array(COIN_CAPACITY);
  private readonly cDelay = new Float32Array(COIN_CAPACITY);
  private readonly cValue = new Float32Array(COIN_CAPACITY);
  private readonly cRadius = new Float32Array(COIN_CAPACITY);
  private readonly cSpinPhase = new Float32Array(COIN_CAPACITY);
  private readonly cSpinSpeed = new Float32Array(COIN_CAPACITY);

  // ---- Floating Cash Text SoA Pool (64) ----
  private readonly tActive = new Uint8Array(TEXT_CAPACITY);
  private readonly tX = new Float32Array(TEXT_CAPACITY);
  private readonly tY = new Float32Array(TEXT_CAPACITY);
  private readonly tVx = new Float32Array(TEXT_CAPACITY);
  private readonly tVy = new Float32Array(TEXT_CAPACITY);
  private readonly tAge = new Float32Array(TEXT_CAPACITY);
  private readonly tLife = new Float32Array(TEXT_CAPACITY);
  private readonly tScale = new Float32Array(TEXT_CAPACITY);
  private readonly tAlpha = new Float32Array(TEXT_CAPACITY);
  private readonly tText: string[];
  private readonly tColor: string[];
  private readonly tStroke: string[];

  // Fractional ambient accumulator for smooth reduced/low-power throttling
  private ambientSkipAcc = 0;

  constructor(options?: VfxPoolOptions) {
    this.onCoinArrive = options?.onCoinArrive ?? null;

    this.pColor = new Array<string>(PARTICLE_CAPACITY);
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      this.pColor[i] = COLOR_STEAM;
    }

    this.tText = new Array<string>(TEXT_CAPACITY);
    this.tColor = new Array<string>(TEXT_CAPACITY);
    this.tStroke = new Array<string>(TEXT_CAPACITY);
    for (let i = 0; i < TEXT_CAPACITY; i++) {
      this.tText[i] = '';
      this.tColor[i] = COLOR_GOLD_HIGHLIGHT;
      this.tStroke[i] = COLOR_DARK_NAVY;
    }

    if (typeof options?.reducedMotion === 'boolean') {
      this.reducedMotion = options.reducedMotion;
    } else if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        this.reducedMotion = false;
      }
    }
  }

  setOnCoinArrive(cb: CoinArriveCallback | null): void {
    this.onCoinArrive = cb;
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) {
      this.shakeIntensity = 0;
      this.shakeRemaining = 0;
      this.shakeDuration = 0;
      this.shakeOut.x = 0;
      this.shakeOut.y = 0;
    }
  }

  isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  getQualityScale(): number {
    return this.qualityScale;
  }

  /**
   * Reusable squash-and-stretch evaluation matching docs/STYLE_MOTION_VFX.md.
   */
  getSquashStretch(progress: number, intensity = 0.18): SquashStretch {
    const scaled = this.reducedMotion ? intensity * 0.25 : intensity;
    return evalSquashStretch(progress, scaled, this.squashOut);
  }

  /**
   * Clears all active entities in place with zero allocation.
   */
  clear(): void {
    this.pActive.fill(0);
    this.cActive.fill(0);
    this.tActive.fill(0);
    this.activeParticles = 0;
    this.activeCoins = 0;
    this.activeTexts = 0;
    this.pCursor = 0;
    this.cCursor = 0;
    this.tCursor = 0;
    this.shakeIntensity = 0;
    this.shakeRemaining = 0;
    this.shakeDuration = 0;
    this.shakeOut.x = 0;
    this.shakeOut.y = 0;
  }

  private acquireParticleSlot(): number {
    if (this.activeParticles >= PARTICLE_CAPACITY) {
      this.drops++;
      return -1;
    }
    let idx = this.pCursor;
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      if (this.pActive[idx] === 0) {
        this.pActive[idx] = 1;
        this.activeParticles++;
        this.pCursor = idx + 1 >= PARTICLE_CAPACITY ? 0 : idx + 1;
        return idx;
      }
      idx++;
      if (idx >= PARTICLE_CAPACITY) idx = 0;
    }
    this.drops++;
    return -1;
  }

  private acquireCoinSlot(): number {
    if (this.activeCoins >= COIN_CAPACITY) {
      this.drops++;
      return -1;
    }
    let idx = this.cCursor;
    for (let i = 0; i < COIN_CAPACITY; i++) {
      if (this.cActive[idx] === 0) {
        this.cActive[idx] = 1;
        this.activeCoins++;
        this.cCursor = idx + 1 >= COIN_CAPACITY ? 0 : idx + 1;
        return idx;
      }
      idx++;
      if (idx >= COIN_CAPACITY) idx = 0;
    }
    this.drops++;
    return -1;
  }

  private acquireTextSlot(): number {
    if (this.activeTexts < TEXT_CAPACITY) {
      let idx = this.tCursor;
      for (let i = 0; i < TEXT_CAPACITY; i++) {
        if (this.tActive[idx] === 0) {
          this.tActive[idx] = 1;
          this.activeTexts++;
          this.tCursor = idx + 1 >= TEXT_CAPACITY ? 0 : idx + 1;
          return idx;
        }
        idx++;
        if (idx >= TEXT_CAPACITY) idx = 0;
      }
    }
    // Text pool is full: recycle oldest text so milestones / OVERDRIVE! are never lost.
    this.drops++;
    let oldestIdx = 0;
    let oldestNorm = -1;
    for (let i = 0; i < TEXT_CAPACITY; i++) {
      const life = this.tLife[i] > 0.001 ? this.tLife[i] : 1;
      const norm = this.tAge[i] / life;
      if (norm > oldestNorm) {
        oldestNorm = norm;
        oldestIdx = i;
      }
    }
    return oldestIdx;
  }

  private shouldEmitAmbient(): boolean {
    const threshold = this.reducedMotion ? 0.3 : this.qualityScale;
    if (threshold >= 0.99) return true;
    this.ambientSkipAcc += threshold;
    if (this.ambientSkipAcc >= 1) {
      this.ambientSkipAcc -= 1;
      return true;
    }
    return false;
  }

  private scaleCount(requested: number, minWhenActive = 1): number {
    let q = this.qualityScale;
    if (this.reducedMotion && q > 0.3) q = 0.3;
    const scaled = Math.round(requested * q);
    return scaled < minWhenActive ? minWhenActive : scaled;
  }

  /**
   * Spawns a locomotive steam puff, diesel smoke cloud, or canyon dust plume.
   */
  spawnSteam(
    x: number,
    y: number,
    vx = 0,
    vy = -26,
    color = COLOR_STEAM,
    size = 5,
    kind: 'steam' | 'smoke' | 'dust' = 'steam',
  ): boolean {
    if (!this.shouldEmitAmbient()) return false;
    const idx = this.acquireParticleSlot();
    if (idx < 0) return false;

    const kindId =
      kind === 'smoke' ? KIND_SMOKE : kind === 'dust' ? KIND_DUST : KIND_STEAM;
    const resolvedColor =
      color === COLOR_STEAM && kindId === KIND_SMOKE
        ? COLOR_SMOKE
        : color === COLOR_STEAM && kindId === KIND_DUST
          ? COLOR_DUST
          : color;

    this.pKind[idx] = kindId;
    this.pX[idx] = x + this.rng.range(-2.5, 2.5);
    this.pY[idx] = y + this.rng.range(-1.5, 1.5);
    this.pVx[idx] = vx + this.rng.range(-9, 9);
    this.pVy[idx] = vy + this.rng.range(-10, 4);
    this.pAx[idx] = this.rng.range(4, 14); // gentle breeze
    this.pAy[idx] = kindId === KIND_DUST ? GRAVITY_DUST : GRAVITY_STEAM;
    this.pAge[idx] = 0;
    this.pLife[idx] =
      kindId === KIND_DUST
        ? this.rng.range(0.4, 0.72)
        : kindId === KIND_SMOKE
          ? this.rng.range(0.75, 1.25)
          : this.rng.range(0.65, 1.1);
    this.pSize[idx] = size * this.rng.range(0.85, 1.18);
    this.pEndSize[idx] = size * (kindId === KIND_DUST ? 2.1 : 2.9);
    this.pAlpha[idx] = kindId === KIND_DUST ? 0.58 : kindId === KIND_SMOKE ? 0.65 : 0.78;
    this.pRot[idx] = 0;
    this.pRotSpeed[idx] = 0;
    this.pDrag[idx] = 0.96;
    this.pPhase[idx] = this.rng.range(0, TWO_PI);
    this.pColor[idx] = resolvedColor;
    return true;
  }

  /**
   * Spawns wheel sparks during Tap-to-Boost Overdrive or heavy braking.
   */
  spawnSpark(
    x: number,
    y: number,
    count = 6,
    dirAngle = -Math.PI * 0.5,
    spread = Math.PI * 0.85,
    color = COLOR_GOLD_HIGHLIGHT,
  ): number {
    const targetCount = this.reducedMotion
      ? Math.min(count, 3)
      : this.scaleCount(count, 1);
    let spawned = 0;
    for (let i = 0; i < targetCount; i++) {
      const idx = this.acquireParticleSlot();
      if (idx < 0) {
        this.drops += targetCount - i - 1;
        break;
      }
      const angle = dirAngle + this.rng.range(-spread * 0.5, spread * 0.5);
      const speed = this.rng.range(95, 225);

      this.pKind[idx] = KIND_SPARK;
      this.pX[idx] = x + this.rng.range(-3, 3);
      this.pY[idx] = y + this.rng.range(-2, 2);
      this.pVx[idx] = Math.cos(angle) * speed;
      this.pVy[idx] = Math.sin(angle) * speed;
      this.pAx[idx] = 0;
      this.pAy[idx] = GRAVITY_SPARK;
      this.pAge[idx] = 0;
      this.pLife[idx] = this.rng.range(0.18, 0.36);
      this.pSize[idx] = this.rng.range(1.6, 2.7);
      this.pEndSize[idx] = 0.4;
      this.pAlpha[idx] = 1.0;
      this.pRot[idx] = angle;
      this.pRotSpeed[idx] = 0;
      this.pDrag[idx] = 0.94;
      this.pPhase[idx] = 0;
      this.pColor[idx] = i % 3 === 0 ? COLOR_GOLD : color;
      spawned++;
    }
    return spawned;
  }

  /**
   * Spawns electric pantograph arcs (Alpine Express) or maglev plasma trails (Neo-Tokyo).
   */
  spawnPlasma(
    x: number,
    y: number,
    count = 3,
    vx = -40,
    vy = 0,
    color = COLOR_CYAN,
    secondaryColor = COLOR_MAGENTA,
  ): number {
    if (this.lowPowerActive && !this.shouldEmitAmbient()) return 0;
    const targetCount = this.reducedMotion
      ? Math.min(count, 2)
      : this.scaleCount(count, 1);
    let spawned = 0;
    for (let i = 0; i < targetCount; i++) {
      const idx = this.acquireParticleSlot();
      if (idx < 0) {
        this.drops += targetCount - i - 1;
        break;
      }

      this.pKind[idx] = KIND_PLASMA;
      this.pX[idx] = x + this.rng.range(-4, 4);
      this.pY[idx] = y + this.rng.range(-4, 4);
      this.pVx[idx] = vx + this.rng.range(-45, 45);
      this.pVy[idx] = vy + this.rng.range(-38, 38);
      this.pAx[idx] = 0;
      this.pAy[idx] = 0;
      this.pAge[idx] = 0;
      this.pLife[idx] = this.rng.range(0.2, 0.42);
      this.pSize[idx] = this.rng.range(2.2, 3.8);
      this.pEndSize[idx] = 0.5;
      this.pAlpha[idx] = 0.95;
      this.pRot[idx] = 0;
      this.pRotSpeed[idx] = 0;
      this.pDrag[idx] = 0.92;
      this.pPhase[idx] = this.rng.range(0, TWO_PI);
      this.pColor[idx] = i % 2 === 1 ? secondaryColor : color;
      spawned++;
    }
    return spawned;
  }

  /**
   * Radial burst for taps, upgrades, station dispatches, or overdrive kicks.
   * Optionally includes an expanding shock ring.
   */
  spawnBurst(x: number, y: number, options?: BurstOptions): number {
    const kind = options?.kind ?? 'spark';
    const kindId = KIND_NAME_TO_ID[kind];
    const requestedCount = options?.count ?? 12;
    const targetCount = this.reducedMotion
      ? Math.min(requestedCount, 4)
      : this.scaleCount(requestedCount, 2);

    const color = options?.color ?? COLOR_GOLD_HIGHLIGHT;
    const secondaryColor = options?.secondaryColor ?? COLOR_GOLD;
    const speedMin = options?.speedMin ?? 70;
    const speedMax = options?.speedMax ?? 190;
    const size = options?.size ?? (kindId === KIND_STEAM || kindId === KIND_DUST ? 5 : 2.6);
    const endSize = options?.endSize ?? (kindId === KIND_STEAM || kindId === KIND_DUST ? 14 : 0.4);
    const lifeMin = options?.lifeMin ?? 0.24;
    const lifeMax = options?.lifeMax ?? 0.48;
    const angleCenter = options?.angleCenter ?? 0;
    const angleSpread = options?.angleSpread ?? TWO_PI;

    let spawned = 0;

    if (options?.includeRing !== false) {
      const rIdx = this.acquireParticleSlot();
      if (rIdx >= 0) {
        this.pKind[rIdx] = KIND_RING;
        this.pX[rIdx] = x;
        this.pY[rIdx] = y;
        this.pVx[rIdx] = 0;
        this.pVy[rIdx] = 0;
        this.pAx[rIdx] = 0;
        this.pAy[rIdx] = 0;
        this.pAge[rIdx] = 0;
        this.pLife[rIdx] = this.reducedMotion ? 0.24 : 0.34;
        this.pSize[rIdx] = 6;
        this.pEndSize[rIdx] = this.reducedMotion ? 22 : 34;
        this.pAlpha[rIdx] = 0.85;
        this.pRot[rIdx] = 0;
        this.pRotSpeed[rIdx] = 0;
        this.pDrag[rIdx] = 1;
        this.pPhase[rIdx] = 0;
        this.pColor[rIdx] = options?.ringColor ?? color;
        spawned++;
      }
    }

    for (let i = 0; i < targetCount; i++) {
      const idx = this.acquireParticleSlot();
      if (idx < 0) {
        this.drops += targetCount - i - 1;
        break;
      }
      const angle = angleCenter + this.rng.range(-angleSpread * 0.5, angleSpread * 0.5);
      const speed = this.rng.range(speedMin, speedMax);

      this.pKind[idx] = kindId;
      this.pX[idx] = x;
      this.pY[idx] = y;
      this.pVx[idx] = Math.cos(angle) * speed;
      this.pVy[idx] = Math.sin(angle) * speed;
      this.pAx[idx] = 0;
      this.pAy[idx] =
        kindId === KIND_SPARK
          ? GRAVITY_SPARK * 0.65
          : kindId === KIND_CONFETTI
            ? GRAVITY_CONFETTI
            : kindId === KIND_STEAM
              ? GRAVITY_STEAM
              : 0;
      this.pAge[idx] = 0;
      this.pLife[idx] = this.rng.range(lifeMin, lifeMax);
      this.pSize[idx] = size * this.rng.range(0.8, 1.25);
      this.pEndSize[idx] = endSize;
      this.pAlpha[idx] = 1.0;
      this.pRot[idx] = angle;
      this.pRotSpeed[idx] = kindId === KIND_CONFETTI ? this.rng.range(-9, 9) : 0;
      this.pDrag[idx] = kindId === KIND_CONFETTI ? 0.955 : 0.93;
      this.pPhase[idx] = this.rng.range(0, TWO_PI);
      this.pColor[idx] = i % 2 === 1 ? secondaryColor : color;
      spawned++;
    }

    return spawned;
  }

  /**
   * Celebratory confetti fountain for unlocks, contracts, daily claims, and IPO mergers.
   */
  spawnConfetti(x: number, y: number, count = 28, spread = Math.PI * 0.72): number {
    const targetCount = this.reducedMotion
      ? Math.min(count, 8)
      : this.scaleCount(count, 6);
    const paletteLen = CONFETTI_PALETTE.length;
    let spawned = 0;

    for (let i = 0; i < targetCount; i++) {
      const idx = this.acquireParticleSlot();
      if (idx < 0) {
        this.drops += targetCount - i - 1;
        break;
      }

      const angle = -Math.PI * 0.5 + this.rng.range(-spread * 0.5, spread * 0.5);
      const speed = this.reducedMotion
        ? this.rng.range(85, 165)
        : this.rng.range(160, 320);

      this.pKind[idx] = KIND_CONFETTI;
      this.pX[idx] = x + this.rng.range(-10, 10);
      this.pY[idx] = y + this.rng.range(-6, 6);
      this.pVx[idx] = Math.cos(angle) * speed;
      this.pVy[idx] = Math.sin(angle) * speed;
      this.pAx[idx] = 0;
      this.pAy[idx] = this.reducedMotion ? GRAVITY_CONFETTI * 0.55 : GRAVITY_CONFETTI;
      this.pAge[idx] = 0;
      this.pLife[idx] = this.reducedMotion
        ? this.rng.range(0.9, 1.35)
        : this.rng.range(1.2, 2.05);
      this.pSize[idx] = this.rng.range(4.2, 6.8); // width
      this.pEndSize[idx] = this.rng.range(2.6, 4.4); // height
      this.pAlpha[idx] = 1.0;
      this.pRot[idx] = this.rng.range(0, TWO_PI);
      this.pRotSpeed[idx] = this.reducedMotion
        ? this.rng.range(-2.5, 2.5)
        : this.rng.range(-11, 11);
      this.pDrag[idx] = 0.962;
      this.pPhase[idx] = this.rng.range(0, TWO_PI);
      this.pColor[idx] = CONFETTI_PALETTE[i % paletteLen];
      spawned++;
    }
    return spawned;
  }

  /**
   * Launches flying brass coins along quadratic bezier arcs to the Top HUD Cash target.
   * Fires `onCoinArrive(valuePerCoin, targetX, targetY)` as each coin lands.
   */
  spawnCoins(
    x: number,
    y: number,
    targetX: number,
    targetY: number,
    count = 5,
    valuePerCoin = 0,
  ): number {
    if (count <= 0) return 0;
    const targetCount = this.reducedMotion
      ? Math.min(count, 3)
      : clamp(count, 1, 24);
    const valueScale = targetCount > 0 && count > targetCount ? count / targetCount : 1;
    const resolvedValue = valuePerCoin * valueScale;

    const dx = targetX - x;
    const dy = targetY - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const baseLift = clamp(dist * 0.24, 48, 128);
    const midX = (x + targetX) * 0.5;
    const minY = y < targetY ? y : targetY;

    let spawned = 0;
    for (let i = 0; i < targetCount; i++) {
      const idx = this.acquireCoinSlot();
      if (idx < 0) {
        this.drops += targetCount - i - 1;
        break;
      }

      const side = i % 2 === 0 ? -1 : 1;
      const fanX = side * this.rng.range(24, 88);
      const liftY = this.reducedMotion ? baseLift * 0.4 : baseLift * this.rng.range(0.82, 1.2);
      const stagger = i * 0.035;

      this.cStartX[idx] = x + this.rng.range(-8, 8);
      this.cStartY[idx] = y + this.rng.range(-6, 6);
      this.cCtrlX[idx] = midX + fanX;
      this.cCtrlY[idx] = minY - liftY;
      this.cTargetX[idx] = targetX;
      this.cTargetY[idx] = targetY;
      this.cX[idx] = this.cStartX[idx];
      this.cY[idx] = this.cStartY[idx];
      this.cAge[idx] = 0;
      this.cLife[idx] = this.reducedMotion
        ? 0.38
        : this.rng.range(0.55, 0.8);
      this.cDelay[idx] = stagger > 0.28 ? 0.28 : stagger;
      this.cValue[idx] = resolvedValue;
      this.cRadius[idx] = this.rng.range(5.6, 7.0);
      this.cSpinPhase[idx] = this.rng.range(0, TWO_PI);
      this.cSpinSpeed[idx] = this.reducedMotion ? 2.5 : this.rng.range(11, 17);
      spawned++;
    }
    return spawned;
  }

  /**
   * Spawns floating popup text (`+$1.2K`, `SURGE x3!`, `OVERDRIVE!`).
   * Automatically recycles the oldest slot if all 64 slots are busy.
   */
  spawnText(
    x: number,
    y: number,
    text: string,
    color = COLOR_GOLD_HIGHLIGHT,
    scale = 1.0,
    life = 0.9,
    strokeColor = COLOR_DARK_NAVY,
  ): boolean {
    const idx = this.acquireTextSlot();
    this.tX[idx] = x + this.rng.range(-6, 6);
    this.tY[idx] = y;
    this.tVx[idx] = this.rng.range(-6, 6);
    this.tVy[idx] = this.reducedMotion ? -26 : -52;
    this.tAge[idx] = 0;
    this.tLife[idx] = life > 0.2 ? life : 0.9;
    this.tScale[idx] = scale > 0.4 ? scale : 1.0;
    this.tAlpha[idx] = 1.0;
    this.tText[idx] = text;
    this.tColor[idx] = color;
    this.tStroke[idx] = strokeColor;
    return true;
  }

  /**
   * Triggers a micro camera shake envelope. Suppressed when `prefers-reduced-motion` is on.
   * Does not overwrite a stronger active shake.
   */
  triggerShake(intensity: number, duration: number): void {
    if (this.reducedMotion || intensity <= 0 || duration <= 0) return;
    const clampedIntensity =
      intensity > MAX_SHAKE_INTENSITY ? MAX_SHAKE_INTENSITY : intensity;
    const currentAmp =
      this.shakeDuration > 0 && this.shakeRemaining > 0
        ? this.shakeIntensity * (this.shakeRemaining / this.shakeDuration)
        : 0;

    if (clampedIntensity >= currentAmp) {
      this.shakeIntensity = clampedIntensity;
      this.shakeDuration = duration;
      this.shakeRemaining = duration;
    }
  }

  /**
   * Returns a reusable `{ x, y }` shake offset object (zero allocation).
   */
  getShakeOffset(): ShakeOffset {
    if (this.reducedMotion || this.shakeRemaining <= 0 || this.shakeDuration <= 0) {
      this.shakeOut.x = 0;
      this.shakeOut.y = 0;
      return this.shakeOut;
    }
    const ratio = this.shakeRemaining / this.shakeDuration;
    const amp = this.shakeIntensity * ratio * ratio;
    this.shakeOut.x = Math.sin(this.shakeClock * 71.3) * amp;
    this.shakeOut.y = Math.cos(this.shakeClock * 89.7) * amp;
    return this.shakeOut;
  }

  /**
   * Returns a reusable `{ particles, coins, texts, drops }` telemetry object (zero allocation).
   */
  getCounts(): VfxCounts {
    this.countsOut.particles = this.activeParticles;
    this.countsOut.coins = this.activeCoins;
    this.countsOut.texts = this.activeTexts;
    this.countsOut.drops = this.drops;
    return this.countsOut;
  }

  /**
   * Advances all pools, camera shake, and adaptive frame-time quality governor.
   * Guaranteed zero heap allocations.
   */
  update(dt: number, lowPowerMode = false): void {
    this.lowPowerActive = lowPowerMode;
    const safeDt = dt <= 0 ? 0 : dt > MAX_DT ? MAX_DT : dt;

    // Adaptive quality EMA (ignores dt=0)
    if (dt > 0) {
      const frameMs = dt * 1000;
      const clampedMs = frameMs > 100 ? 100 : frameMs;
      this.avgFrameMs = this.avgFrameMs * 0.92 + clampedMs * 0.08;
    }

    let targetQuality = 1.0;
    if (lowPowerMode) {
      targetQuality = 0.35;
    } else if (this.avgFrameMs > 22.5) {
      targetQuality = 0.45;
    } else if (this.avgFrameMs > 18.0) {
      targetQuality = 0.72;
    }

    if (targetQuality < this.qualityScale) {
      const next = this.qualityScale - 0.08;
      this.qualityScale = next < targetQuality ? targetQuality : next;
    } else if (targetQuality > this.qualityScale) {
      const next = this.qualityScale + 0.025;
      this.qualityScale = next > targetQuality ? targetQuality : next;
    }

    if (safeDt === 0) return;

    // Camera shake envelope
    if (this.shakeRemaining > 0) {
      this.shakeClock += safeDt;
      this.shakeRemaining -= safeDt;
      if (this.shakeRemaining <= 0) {
        this.shakeRemaining = 0;
        this.shakeIntensity = 0;
        this.shakeOut.x = 0;
        this.shakeOut.y = 0;
      }
    }

    const dragScale = safeDt * 60;

    // ---- Update Particles ----
    if (this.activeParticles > 0) {
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (this.pActive[i] === 0) continue;

        const age = this.pAge[i] + safeDt;
        const life = this.pLife[i];
        if (age >= life) {
          this.pActive[i] = 0;
          this.activeParticles--;
          continue;
        }
        this.pAge[i] = age;

        const kind = this.pKind[i];
        if (kind === KIND_RING) continue;

        const drag = Math.pow(this.pDrag[i], dragScale);
        let vx = (this.pVx[i] + this.pAx[i] * safeDt) * drag;
        let vy = (this.pVy[i] + this.pAy[i] * safeDt) * drag;

        if (kind === KIND_CONFETTI) {
          vx += Math.sin(age * 7.5 + this.pPhase[i]) * 26 * safeDt;
          this.pRot[i] += this.pRotSpeed[i] * safeDt;
          this.pPhase[i] += safeDt * 9.5;
        } else if (kind === KIND_SPARK) {
          this.pRot[i] = Math.atan2(vy, vx);
        }

        this.pVx[i] = vx;
        this.pVy[i] = vy;
        this.pX[i] += vx * safeDt;
        this.pY[i] += vy * safeDt;
      }
    }

    // ---- Update Flying Coins (Quadratic Bezier) ----
    if (this.activeCoins > 0) {
      for (let i = 0; i < COIN_CAPACITY; i++) {
        if (this.cActive[i] === 0) continue;

        if (this.cDelay[i] > 0) {
          this.cDelay[i] -= safeDt;
          continue;
        }

        const age = this.cAge[i] + safeDt;
        const life = this.cLife[i];
        if (age >= life) {
          const val = this.cValue[i];
          const tx = this.cTargetX[i];
          const ty = this.cTargetY[i];
          this.cActive[i] = 0;
          this.activeCoins--;
          if (this.onCoinArrive !== null) {
            this.onCoinArrive(val, tx, ty);
          }
          continue;
        }

        this.cAge[i] = age;
        const t = age / life;
        // Blend linear + cubic ease-in for magnetic snap into Top HUD Cash Pill
        const u = 0.25 * t + 0.75 * t * t * t;
        const inv = 1 - u;

        this.cX[i] =
          inv * inv * this.cStartX[i] +
          2 * inv * u * this.cCtrlX[i] +
          u * u * this.cTargetX[i];
        this.cY[i] =
          inv * inv * this.cStartY[i] +
          2 * inv * u * this.cCtrlY[i] +
          u * u * this.cTargetY[i];
        this.cSpinPhase[i] += this.cSpinSpeed[i] * safeDt;
      }
    }

    // ---- Update Floating Cash Text ----
    if (this.activeTexts > 0) {
      for (let i = 0; i < TEXT_CAPACITY; i++) {
        if (this.tActive[i] === 0) continue;

        const age = this.tAge[i] + safeDt;
        const life = this.tLife[i];
        if (age >= life) {
          this.tActive[i] = 0;
          this.activeTexts--;
          continue;
        }

        this.tAge[i] = age;
        this.tX[i] += this.tVx[i] * safeDt;
        this.tY[i] += this.tVy[i] * safeDt;
        this.tVy[i] *= Math.pow(0.96, dragScale);

        const p = age / life;
        if (p > 0.68) {
          const fade = (p - 0.68) / 0.32;
          this.tAlpha[i] = 1 - fade * fade;
        } else {
          this.tAlpha[i] = 1;
        }
      }
    }
  }

  /**
   * Renders particles, flying coins, and floating cash text in layered z-order.
   * Zero allocations, zero ctx.save()/restore(), zero shadowBlur.
   */
  render(ctx: CanvasRenderingContext2D): void {
    const hasParticles = this.activeParticles > 0;
    const hasCoins = this.activeCoins > 0;
    const hasTexts = this.activeTexts > 0;
    if (!hasParticles && !hasCoins && !hasTexts) return;

    const prevAlpha = ctx.globalAlpha;
    const prevLineWidth = ctx.lineWidth;
    const prevLineCap = ctx.lineCap;
    const prevLineJoin = ctx.lineJoin;
    const prevTextAlign = ctx.textAlign;
    const prevTextBaseline = ctx.textBaseline;
    const prevFill = ctx.fillStyle;
    const prevStroke = ctx.strokeStyle;
    const prevFont = ctx.font;

    const allowHalo = !this.lowPowerActive && this.qualityScale > 0.5 && !this.reducedMotion;

    // 1. Soft atmospheric particles (steam, smoke, dust)
    if (hasParticles) {
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (this.pActive[i] === 0) continue;
        const kind = this.pKind[i];
        if (kind !== KIND_STEAM && kind !== KIND_SMOKE && kind !== KIND_DUST) continue;

        const p = this.pAge[i] / this.pLife[i];
        const inv = 1 - p;
        const size = this.pSize[i] + (this.pEndSize[i] - this.pSize[i]) * (1 - inv * inv);
        const alpha =
          this.pAlpha[i] * (p < 0.2 ? p * 5 : inv / 0.8);
        if (alpha <= 0.01) continue;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.pColor[i];
        ctx.beginPath();
        ctx.arc(this.pX[i], this.pY[i], size, 0, TWO_PI);
        ctx.fill();
      }

      // 2. Crisp rings
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (this.pActive[i] === 0 || this.pKind[i] !== KIND_RING) continue;

        const p = this.pAge[i] / this.pLife[i];
        const ease = 1 - (1 - p) * (1 - p);
        const radius = this.pSize[i] + (this.pEndSize[i] - this.pSize[i]) * ease;
        const alpha = this.pAlpha[i] * (1 - p);
        if (alpha <= 0.01) continue;

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = this.pColor[i];
        ctx.lineWidth = 3 * (1 - p) + 0.8;
        ctx.beginPath();
        ctx.arc(this.pX[i], this.pY[i], radius, 0, TWO_PI);
        ctx.stroke();
      }

      // 3. Plasma arcs / maglev glow orbs (dual-pass simulated glow, no shadowBlur)
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (this.pActive[i] === 0 || this.pKind[i] !== KIND_PLASMA) continue;

        const p = this.pAge[i] / this.pLife[i];
        const inv = 1 - p;
        const r = this.pSize[i] + (this.pEndSize[i] - this.pSize[i]) * p;
        const x = this.pX[i];
        const y = this.pY[i];
        const baseAlpha = this.pAlpha[i] * inv;
        if (baseAlpha <= 0.01) continue;

        ctx.fillStyle = this.pColor[i];
        if (allowHalo) {
          ctx.globalAlpha = baseAlpha * 0.28;
          ctx.beginPath();
          ctx.arc(x, y, r * 2.5, 0, TWO_PI);
          ctx.fill();
        }
        ctx.globalAlpha = baseAlpha;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TWO_PI);
        ctx.fill();
        ctx.globalAlpha = baseAlpha * 0.9;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(x, y, r * 0.48, 0, TWO_PI);
        ctx.fill();
      }

      // 4. Velocity-aligned wheel sparks
      ctx.lineCap = 'round';
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (this.pActive[i] === 0 || this.pKind[i] !== KIND_SPARK) continue;

        const p = this.pAge[i] / this.pLife[i];
        const inv = 1 - p;
        const alpha = this.pAlpha[i] * inv;
        if (alpha <= 0.01) continue;

        const x = this.pX[i];
        const y = this.pY[i];
        const tailLen = 5 + Math.sqrt(this.pVx[i] * this.pVx[i] + this.pVy[i] * this.pVy[i]) * 0.032;
        const cos = Math.cos(this.pRot[i]);
        const sin = Math.sin(this.pRot[i]);

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = this.pColor[i];
        ctx.lineWidth = this.pSize[i] * inv + 0.6;
        ctx.beginPath();
        ctx.moveTo(x - cos * tailLen, y - sin * tailLen);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      // 5. Tumbling confetti quads (inline rotated corners, zero save/restore)
      for (let i = 0; i < PARTICLE_CAPACITY; i++) {
        if (this.pActive[i] === 0 || this.pKind[i] !== KIND_CONFETTI) continue;

        const p = this.pAge[i] / this.pLife[i];
        const alpha = p > 0.72 ? (1 - p) / 0.28 : 1;
        if (alpha <= 0.01) continue;

        const x = this.pX[i];
        const y = this.pY[i];
        const hw = this.pSize[i] * 0.5;
        const hh = this.pEndSize[i] * 0.5 * Math.cos(this.pPhase[i]);
        const cos = Math.cos(this.pRot[i]);
        const sin = Math.sin(this.pRot[i]);

        const ax = hw * cos;
        const ay = hw * sin;
        const bx = -hh * sin;
        const by = hh * cos;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.pColor[i];
        ctx.beginPath();
        ctx.moveTo(x - ax - bx, y - ay - by);
        ctx.lineTo(x + ax - bx, y + ay - by);
        ctx.lineTo(x + ax + bx, y + ay + by);
        ctx.lineTo(x - ax + bx, y - ay + by);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 6. Flying Brass Coins (quadratic bezier arc + spin-scale shimmer)
    if (hasCoins) {
      for (let i = 0; i < COIN_CAPACITY; i++) {
        if (this.cActive[i] === 0 || this.cDelay[i] > 0) continue;

        const p = this.cAge[i] / this.cLife[i];
        let scale = 1;
        if (p < 0.18) {
          scale = 0.65 + (p / 0.18) * 0.5;
        } else if (p < 0.4) {
          scale = 1.15 - ((p - 0.18) / 0.22) * 0.15;
        } else {
          scale = 1 - ((p - 0.4) / 0.6) * 0.22;
        }

        const r = this.cRadius[i] * scale;
        const spin = Math.abs(Math.cos(this.cSpinPhase[i]));
        const rx = r * (spin < 0.2 ? 0.2 : spin);
        const x = this.cX[i];
        const y = this.cY[i];

        ctx.globalAlpha = 1;
        // Dark brass rim for tactile silhouette contrast
        ctx.fillStyle = COLOR_GOLD_RIM;
        ctx.beginPath();
        ctx.ellipse(x + 0.6, y + 0.9, rx, r, 0, 0, TWO_PI);
        ctx.fill();

        // Warm brass face
        ctx.fillStyle = COLOR_GOLD;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, r, 0, 0, TWO_PI);
        ctx.fill();

        // Specular shimmer glint
        if (spin > 0.35) {
          ctx.fillStyle = COLOR_GOLD_HIGHLIGHT;
          ctx.beginPath();
          ctx.ellipse(x - rx * 0.18, y - r * 0.2, rx * 0.45, r * 0.36, 0, 0, TWO_PI);
          ctx.fill();
        }
      }
    }

    // 7. Floating Cash Text Popups (quantized FONT_LUT, zero string allocation)
    if (hasTexts) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      for (let i = 0; i < TEXT_CAPACITY; i++) {
        if (this.tActive[i] === 0) continue;

        const p = this.tAge[i] / this.tLife[i];
        let pop = 1;
        if (!this.reducedMotion) {
          if (p < 0.16) {
            pop = 0.55 + 0.69 * easeOutBack(p / 0.16);
          } else if (p < 0.34) {
            pop = 1.24 - 0.24 * ((p - 0.16) / 0.18);
          }
        }

        const rawFontPx = Math.round(15 * this.tScale[i] * pop);
        const fontIdx =
          rawFontPx < FONT_MIN_PX
            ? 0
            : rawFontPx > FONT_MAX_PX
              ? FONT_MAX_PX - FONT_MIN_PX
              : rawFontPx - FONT_MIN_PX;

        const x = this.tX[i];
        const y = this.tY[i];
        const txt = this.tText[i];

        ctx.globalAlpha = this.tAlpha[i];
        ctx.font = FONT_LUT[fontIdx];
        ctx.strokeStyle = this.tStroke[i];
        ctx.lineWidth = rawFontPx > 20 ? 4.5 : 3.5;
        ctx.strokeText(txt, x, y);
        ctx.fillStyle = this.tColor[i];
        ctx.fillText(txt, x, y);
      }
    }

    // Restore caller context state cleanly without save()/restore()
    ctx.globalAlpha = prevAlpha;
    ctx.lineWidth = prevLineWidth;
    ctx.lineCap = prevLineCap;
    ctx.lineJoin = prevLineJoin;
    ctx.textAlign = prevTextAlign;
    ctx.textBaseline = prevTextBaseline;
    ctx.fillStyle = prevFill;
    ctx.strokeStyle = prevStroke;
    ctx.font = prevFont;
  }
}
