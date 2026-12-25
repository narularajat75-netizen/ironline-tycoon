/**
 * Ironline Tycoon: Rail Empire — Zero-Allocation Offscreen Sprite Atlas & Diorama Renderer
 *
 * Pre-bakes DPR-scaled vector-painted rolling stock sprites (4 locomotive classes × 2 directions,
 * 6 cargo wagon types × 2 directions, 3 drifting cloud puffs) and lazy-cached multi-layer
 * Region Diorama backdrops so runtime frames issue a single `ctx.drawImage()` per background
 * and zero heap allocations inside `tick()` / `render()`.
 */

import type { LocoClass, RegionId } from '../core/types.ts';

export type CargoWagonType = 'timber' | 'grain' | 'ore' | 'fuel' | 'steel' | 'tech';
export type SpriteFacing = 'right' | 'left';

export interface SpriteEntry {
  canvas: HTMLCanvasElement;
  logicalWidth: number;
  logicalHeight: number;
  dpr: number;
  /** Horizontal center of the sprite body (logical px). */
  anchorX: number;
  /** Vertical rail-contact datum: bottom of wheel rims / maglev induction gap line (logical px). */
  anchorY: number;
  /** Distance from body center to front coupler edge (logical px, unsigned). */
  frontCouplerOffset: number;
  /** Distance from body center to rear coupler edge (logical px, unsigned). */
  rearCouplerOffset: number;
}

export interface StationBounds {
  /** Left edge of the destination station depot zone. */
  x: number;
  /** Width of the station depot zone. */
  width: number;
  /** Alias for `x`. */
  left: number;
  /** Right edge of the station depot zone (`x + width`). */
  right: number;
  /** Horizontal center of the depot platform. */
  centerX: number;
  /** Platform deck overhang padding on the track side. */
  awningMargin: number;
}

export interface PropAnchor {
  x: number;
  y: number;
  size: number;
}

export interface BackdropPropAnchors {
  windmillHub: PropAnchor | null;
  derrickPivot: PropAnchor | null;
  signalMasts: readonly PropAnchor[];
  beaconLights: readonly PropAnchor[];
}

export interface SpriteAtlasOptions {
  /** Maximum backing-store DPR clamp (default 2, use 1 for lowPowerMode). */
  maxDpr?: number;
  /** Optional custom canvas factory for testing or OffscreenCanvas shims. */
  createCanvas?: (pixelWidth: number, pixelHeight: number) => HTMLCanvasElement;
}

interface BackdropCacheEntry {
  regionId: RegionId;
  width: number;
  height: number;
  dpr: number;
  canvas: HTMLCanvasElement;
  anchors: BackdropPropAnchors;
  bakeMs: number;
}

// ---------------------------------------------------------------------------
// Shared Pure Coordinate Contracts (safe in both Browser & Node/Vitest)
// ---------------------------------------------------------------------------

const LANE_COUNT = 4;
const LANE_FRACTIONS: readonly number[] = [0.5, 0.635, 0.77, 0.905];
const LANE_SCALES: readonly number[] = [0.88, 0.93, 0.98, 1.03];

const ALL_LOCOS: readonly LocoClass[] = ['steam', 'diesel', 'electric', 'maglev'];
const ALL_WAGONS: readonly CargoWagonType[] = ['timber', 'grain', 'ore', 'fuel', 'steel', 'tech'];
const ALL_FACINGS: readonly SpriteFacing[] = ['right', 'left'];

const LOCO_LOGICAL_W = 92;
const LOCO_LOGICAL_H = 48;
const LOCO_ANCHOR_X = 46;
const LOCO_ANCHOR_Y = 43;

const WAGON_LOGICAL_W = 66;
const WAGON_LOGICAL_H = 40;
const WAGON_ANCHOR_X = 33;
const WAGON_ANCHOR_Y = 35;

const CLOUD_LOGICAL_W = 88;
const CLOUD_LOGICAL_H = 36;

/**
 * Returns the pixel Y coordinate of the top surface of the steel rail for a given lane (0..3).
 * Both the Backdrop painter and the live Train/VFX renderer use this exact contact datum.
 */
export function getTrackLaneY(slotIndex: number, height: number): number {
  const clamped = Math.max(0, Math.min(LANE_COUNT - 1, Math.round(slotIndex)));
  return Math.round(height * LANE_FRACTIONS[clamped]);
}

/**
 * Subtle perspective depth scale per lane (back lane slightly smaller, foreground slightly bolder).
 */
export function getTrackLaneScale(slotIndex: number): number {
  const clamped = Math.max(0, Math.min(LANE_COUNT - 1, Math.round(slotIndex)));
  return LANE_SCALES[clamped];
}

/**
 * Returns the horizontal bounding box of the right-side destination Station Depot.
 */
export function getStationBounds(width: number): StationBounds {
  const safeW = Math.max(240, width);
  const depotWidth = Math.max(76, Math.min(138, Math.round(safeW * 0.27)));
  const rightMargin = Math.max(8, Math.round(safeW * 0.03));
  const right = safeW - rightMargin;
  const left = right - depotWidth;
  return {
    x: left,
    width: depotWidth,
    left,
    right,
    centerX: (left + right) * 0.5,
    awningMargin: Math.max(6, Math.round(depotWidth * 0.08)),
  };
}

/**
 * Returns the canonical default cargo wagon archetype paired with a region.
 */
export function getDefaultCargoForRegion(regionId: RegionId): CargoWagonType {
  switch (regionId) {
    case 'oakridge':
      return 'timber';
    case 'redrock':
      return 'ore';
    case 'alpine':
      return 'steel';
    case 'neotokyo':
      return 'tech';
  }
}

/**
 * Computes deterministic world anchor points for live animated props layered over the baked backdrop.
 */
export function getBackdropPropAnchors(
  regionId: RegionId,
  width: number,
  height: number,
): BackdropPropAnchors {
  const station = getStationBounds(width);
  const signalX = Math.max(40, station.left - 18);
  const signalMasts: PropAnchor[] = [
    { x: signalX, y: getTrackLaneY(0, height) - 18, size: 3.5 },
    { x: signalX + 4, y: getTrackLaneY(1, height) - 19, size: 3.8 },
    { x: signalX + 8, y: getTrackLaneY(2, height) - 20, size: 4.1 },
    { x: signalX + 12, y: getTrackLaneY(3, height) - 21, size: 4.4 },
  ];

  let windmillHub: PropAnchor | null = null;
  let derrickPivot: PropAnchor | null = null;
  let beaconLights: PropAnchor[] = [];

  if (regionId === 'oakridge') {
    windmillHub = {
      x: Math.round(width * 0.16),
      y: Math.round(height * 0.255),
      size: Math.max(18, Math.round(Math.min(width, height) * 0.072)),
    };
  } else if (regionId === 'redrock') {
    derrickPivot = {
      x: Math.round(width * 0.21),
      y: Math.round(height * 0.305),
      size: Math.max(14, Math.round(Math.min(width, height) * 0.055)),
    };
  } else if (regionId === 'neotokyo') {
    beaconLights = [
      { x: Math.round(width * 0.115), y: Math.round(height * 0.095), size: 3 },
      { x: Math.round(width * 0.285), y: Math.round(height * 0.14), size: 2.5 },
      { x: Math.round(width * 0.45), y: Math.round(height * 0.075), size: 3.2 },
      { x: Math.round(width * 0.61), y: Math.round(height * 0.125), size: 2.6 },
    ];
  }

  return { windmillHub, derrickPivot, signalMasts, beaconLights };
}

// ---------------------------------------------------------------------------
// Internal Fast Deterministic PRNG (Mulberry32) & Canvas Utilities
// ---------------------------------------------------------------------------

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Region Palette Constants
// ---------------------------------------------------------------------------

interface RegionArtPalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  farRidge: string;
  midRidge: string;
  groundPrimary: string;
  groundSecondary: string;
  ballastTop: string;
  ballastEdge: string;
  sleeperColor: string;
  sleeperHighlight: string;
  railWeb: string;
  railCrown: string;
  railGlow: string;
  accent: string;
  cloudTint: string;
}

const REGION_ART: Record<RegionId, RegionArtPalette> = {
  oakridge: {
    skyTop: '#5cb3e8',
    skyMid: '#9cd7f7',
    skyBottom: '#e5f6ff',
    horizonGlow: 'rgba(255, 248, 214, 0.55)',
    farRidge: '#6ea8a1',
    midRidge: '#3f7d58',
    groundPrimary: '#3f8a4c',
    groundSecondary: '#2d683b',
    ballastTop: '#7c756d',
    ballastEdge: '#4f4942',
    sleeperColor: '#5c3a21',
    sleeperHighlight: '#7c5130',
    railWeb: '#64748b',
    railCrown: '#e2e8f0',
    railGlow: 'rgba(245, 184, 61, 0.22)',
    accent: '#f5b83d',
    cloudTint: '#ffffff',
  },
  redrock: {
    skyTop: '#dc6b38',
    skyMid: '#f5a15b',
    skyBottom: '#fde68a',
    horizonGlow: 'rgba(254, 240, 138, 0.65)',
    farRidge: '#9d4834',
    midRidge: '#b8542a',
    groundPrimary: '#c66a38',
    groundSecondary: '#8c3e1e',
    ballastTop: '#966143',
    ballastEdge: '#5e3420',
    sleeperColor: '#4c2c1c',
    sleeperHighlight: '#6b4028',
    railWeb: '#785a4a',
    railCrown: '#fde68a',
    railGlow: 'rgba(245, 158, 98, 0.28)',
    accent: '#14b8a6',
    cloudTint: '#fff3d6',
  },
  alpine: {
    skyTop: '#3b82f6',
    skyMid: '#7cc4fa',
    skyBottom: '#e0f2fe',
    horizonGlow: 'rgba(240, 249, 255, 0.72)',
    farRidge: '#7ea2c9',
    midRidge: '#4f76a1',
    groundPrimary: '#dcebf7',
    groundSecondary: '#9ec1de',
    ballastTop: '#8b99ab',
    ballastEdge: '#556578',
    sleeperColor: '#6b7280',
    sleeperHighlight: '#9ca3af',
    railWeb: '#475569',
    railCrown: '#f0f9ff',
    railGlow: 'rgba(56, 189, 248, 0.34)',
    accent: '#2563eb',
    cloudTint: '#f8fafc',
  },
  neotokyo: {
    skyTop: '#0f0e2c',
    skyMid: '#261b5e',
    skyBottom: '#5b218a',
    horizonGlow: 'rgba(232, 121, 249, 0.36)',
    farRidge: '#1e1b4b',
    midRidge: '#17153b',
    groundPrimary: '#1a2035',
    groundSecondary: '#0f1424',
    ballastTop: '#242c44',
    ballastEdge: '#111626',
    sleeperColor: '#1e3a5f',
    sleeperHighlight: '#22d3ee',
    railWeb: '#334155',
    railCrown: '#a5f3fc',
    railGlow: 'rgba(34, 211, 238, 0.45)',
    accent: '#e879f9',
    cloudTint: '#c4b5fd',
  },
};

// ---------------------------------------------------------------------------
// SpriteAtlas Class
// ---------------------------------------------------------------------------

export class SpriteAtlas {
  private readonly maxDpr: number;
  private dpr: number;
  private readonly createCanvasImpl: ((w: number, h: number) => HTMLCanvasElement) | null;

  private readonly locoSprites: Map<string, SpriteEntry> = new Map();
  private readonly wagonSprites: Map<string, SpriteEntry> = new Map();
  private readonly cloudSprites: HTMLCanvasElement[] = [];
  private readonly backdropCache: Map<RegionId, BackdropCacheEntry> = new Map();

  private coreSpritesBaked = false;
  private lastBakeMs = 0;

  // Reusable scratch values? None needed — hot draw paths use pure arithmetic only!

  constructor(options: SpriteAtlasOptions = {}) {
    this.maxDpr = Math.max(1, Math.min(2, options.maxDpr ?? 2));
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.dpr = Math.max(1, Math.min(this.maxDpr, deviceDpr));

    if (options.createCanvas) {
      this.createCanvasImpl = options.createCanvas;
    } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      this.createCanvasImpl = (pw: number, ph: number) => {
        const c = document.createElement('canvas');
        c.width = pw;
        c.height = ph;
        return c;
      };
    } else {
      this.createCanvasImpl = null;
    }
  }

  /**
   * Eagerly bakes all rolling stock sprites + cloud puffs, and optionally bakes ONLY Region 1
   * (`oakridge`) backdrop so cold-start finishes comfortably under 15ms.
   * Regions 2–4 remain unbaked until unlocked/viewed via `renderBackdrop()` or `preloadRegion()`.
   */
  public warmUp(viewportWidth?: number, viewportHeight?: number): number {
    const t0 = nowMs();
    this.ensureCoreSprites();
    if (viewportWidth && viewportHeight && viewportWidth > 0 && viewportHeight > 0) {
      this.renderBackdrop('oakridge', viewportWidth, viewportHeight);
    }
    this.lastBakeMs = nowMs() - t0;
    return this.lastBakeMs;
  }

  /**
   * Adjusts backing DPR clamp (for example when toggling `lowPowerMode`).
   * Clears cached canvases so assets re-bake lazily at the new resolution on next draw.
   */
  public setLowPowerMode(enabled: boolean): void {
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const targetDpr = enabled ? 1 : Math.max(1, Math.min(this.maxDpr, deviceDpr));
    if (Math.abs(targetDpr - this.dpr) < 0.01) return;
    this.dpr = targetDpr;
    this.dispose();
  }

  public getDpr(): number {
    return this.dpr;
  }

  public getLastBakeMs(): number {
    return this.lastBakeMs;
  }

  public hasBackdrop(regionId: RegionId): boolean {
    return this.backdropCache.has(regionId);
  }

  public isRegionBaked(regionId: RegionId): boolean {
    return this.backdropCache.has(regionId);
  }

  public getBakedRegions(): RegionId[] {
    return Array.from(this.backdropCache.keys());
  }

  /**
   * Returns approximate GPU/RAM bytes consumed by all currently cached offscreen canvases.
   */
  public getMemoryEstimateBytes(): number {
    let bytes = 0;
    for (const entry of this.locoSprites.values()) {
      bytes += entry.canvas.width * entry.canvas.height * 4;
    }
    for (const entry of this.wagonSprites.values()) {
      bytes += entry.canvas.width * entry.canvas.height * 4;
    }
    for (const cloud of this.cloudSprites) {
      bytes += cloud.width * cloud.height * 4;
    }
    for (const entry of this.backdropCache.values()) {
      bytes += entry.canvas.width * entry.canvas.height * 4;
    }
    return bytes;
  }

  /**
   * Explicitly pre-bakes a specific region backdrop (useful right when a player unlocks Region 2–4).
   */
  public preloadRegion(regionId: RegionId, width: number, height: number): void {
    this.renderBackdrop(regionId, width, height);
  }

  /**
   * Frees a single region backdrop cache entry (e.g. under memory pressure).
   */
  public disposeRegionBackdrop(regionId: RegionId): void {
    this.backdropCache.delete(regionId);
  }

  /**
   * Releases all cached offscreen canvases.
   */
  public dispose(): void {
    this.locoSprites.clear();
    this.wagonSprites.clear();
    this.cloudSprites.length = 0;
    this.backdropCache.clear();
    this.coreSpritesBaked = false;
  }

  // -------------------------------------------------------------------------
  // Rolling Stock Retrieval & Zero-Allocation Draw Calls
  // -------------------------------------------------------------------------

  public getLocoSprite(locoClass: LocoClass, facing: SpriteFacing = 'right'): SpriteEntry | null {
    if (!this.coreSpritesBaked) this.ensureCoreSprites();
    return this.locoSprites.get(`${locoClass}:${facing}`) ?? null;
  }

  public getWagonSprite(
    wagonType: CargoWagonType,
    facing: SpriteFacing = 'right',
  ): SpriteEntry | null {
    if (!this.coreSpritesBaked) this.ensureCoreSprites();
    return this.wagonSprites.get(`${wagonType}:${facing}`) ?? null;
  }

  public getCloudSprite(variantIndex: number): HTMLCanvasElement | null {
    if (!this.coreSpritesBaked) this.ensureCoreSprites();
    if (this.cloudSprites.length === 0) return null;
    const idx = ((variantIndex % this.cloudSprites.length) + this.cloudSprites.length) % this.cloudSprites.length;
    return this.cloudSprites[idx];
  }

  /**
   * Zero-allocation draw of a locomotive anchored so its wheels kiss `railY`.
   */
  public drawLoco(
    ctx: CanvasRenderingContext2D,
    locoClass: LocoClass,
    centerX: number,
    railY: number,
    facingRight = true,
    scale = 1,
  ): void {
    const key = facingRight ? `${locoClass}:right` : `${locoClass}:left`;
    let entry = this.locoSprites.get(key);
    if (!entry) {
      this.ensureCoreSprites();
      entry = this.locoSprites.get(key);
      if (!entry) return;
    }
    const dw = entry.logicalWidth * scale;
    const dh = entry.logicalHeight * scale;
    ctx.drawImage(entry.canvas, centerX - entry.anchorX * scale, railY - entry.anchorY * scale, dw, dh);
  }

  /**
   * Zero-allocation draw of a cargo wagon anchored so its wheels kiss `railY`.
   */
  public drawWagon(
    ctx: CanvasRenderingContext2D,
    wagonType: CargoWagonType,
    centerX: number,
    railY: number,
    facingRight = true,
    scale = 1,
  ): void {
    const key = facingRight ? `${wagonType}:right` : `${wagonType}:left`;
    let entry = this.wagonSprites.get(key);
    if (!entry) {
      this.ensureCoreSprites();
      entry = this.wagonSprites.get(key);
      if (!entry) return;
    }
    const dw = entry.logicalWidth * scale;
    const dh = entry.logicalHeight * scale;
    ctx.drawImage(entry.canvas, centerX - entry.anchorX * scale, railY - entry.anchorY * scale, dw, dh);
  }

  /**
   * Zero-allocation draw of a soft cached cloud puff.
   */
  public drawCloud(
    ctx: CanvasRenderingContext2D,
    variantIndex: number,
    x: number,
    y: number,
    scale = 1,
    alpha = 0.72,
  ): void {
    const sprite = this.getCloudSprite(variantIndex);
    if (!sprite) return;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * alpha;
    ctx.drawImage(sprite, x, y, CLOUD_LOGICAL_W * scale, CLOUD_LOGICAL_H * scale);
    ctx.globalAlpha = prevAlpha;
  }

  // -------------------------------------------------------------------------
  // Cached Diorama Backdrop API
  // -------------------------------------------------------------------------

  /**
   * Returns the cached offscreen diorama `<canvas>` for `(regionId, width, height)`.
   * Lazily bakes Regions 2–4 only when first requested.
   */
  public renderBackdrop(
    regionId: RegionId,
    width: number,
    height: number,
  ): HTMLCanvasElement | null {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));

    const existing = this.backdropCache.get(regionId);
    if (
      existing &&
      existing.width === w &&
      existing.height === h &&
      Math.abs(existing.dpr - this.dpr) < 0.01
    ) {
      return existing.canvas;
    }

    if (!this.createCanvasImpl) return null;

    const t0 = nowMs();
    const pw = Math.max(1, Math.round(w * this.dpr));
    const ph = Math.max(1, Math.round(h * this.dpr));
    const canvas = this.createCanvasImpl(pw, ph);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const anchors = getBackdropPropAnchors(regionId, w, h);
    this.paintRegionBackdrop(ctx, regionId, w, h, anchors);

    const bakeMs = nowMs() - t0;
    this.lastBakeMs = bakeMs;

    this.backdropCache.set(regionId, {
      regionId,
      width: w,
      height: h,
      dpr: this.dpr,
      canvas,
      anchors,
      bakeMs,
    });

    return canvas;
  }

  /**
   * Single fast `ctx.drawImage()` blit of the cached backdrop onto the main canvas.
   */
  public drawBackdrop(
    ctx: CanvasRenderingContext2D,
    regionId: RegionId,
    width: number,
    height: number,
  ): void {
    const canvas = this.renderBackdrop(regionId, width, height);
    if (!canvas) return;
    ctx.drawImage(canvas, 0, 0, width, height);
  }

  public getCachedAnchors(
    regionId: RegionId,
    width: number,
    height: number,
  ): BackdropPropAnchors {
    const cached = this.backdropCache.get(regionId);
    if (cached && cached.width === Math.round(width) && cached.height === Math.round(height)) {
      return cached.anchors;
    }
    return getBackdropPropAnchors(regionId, width, height);
  }

  // -------------------------------------------------------------------------
  // Lightweight Zero-Allocation Live Environment Helpers
  // -------------------------------------------------------------------------

  /**
   * Spins Oakridge windmill blades around `hub` using live angle in radians.
   */
  public drawWindmillBlades(
    ctx: CanvasRenderingContext2D,
    hubX: number,
    hubY: number,
    radius: number,
    angleRad: number,
  ): void {
    ctx.save();
    ctx.translate(hubX, hubY);
    ctx.rotate(angleRad);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI * 0.5);
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(radius * 0.96, -radius * 0.14);
      ctx.lineTo(radius, radius * 0.18);
      ctx.lineTo(0, radius * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lattice crossbars
      ctx.strokeStyle = 'rgba(146, 64, 14, 0.5)';
      ctx.beginPath();
      ctx.moveTo(radius * 0.35, -radius * 0.05);
      ctx.lineTo(radius * 0.35, radius * 0.12);
      ctx.moveTo(radius * 0.68, -radius * 0.09);
      ctx.lineTo(radius * 0.68, radius * 0.15);
      ctx.stroke();
    }
    // Brass hub cap
    ctx.fillStyle = '#f5b83d';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2.2, radius * 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Draws a crisp animated railway signal light lens (green clear / amber caution / red stop).
   */
  public drawSignalLight(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    isGreen: boolean,
    pulse = 1,
  ): void {
    const color = isGreen ? '#22c55e' : '#ef4444';
    const glow = isGreen ? 'rgba(34, 197, 94, 0.42)' : 'rgba(239, 68, 68, 0.42)';
    const prevAlpha = ctx.globalAlpha;

    // Soft halo
    ctx.fillStyle = glow;
    ctx.globalAlpha = prevAlpha * Math.max(0.25, Math.min(1, pulse));
    ctx.beginPath();
    ctx.arc(x, y, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Bright core lens
    ctx.globalAlpha = prevAlpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.82, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.22, y - radius * 0.22, radius * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Applies a subtle, zero-allocation ambient sun/dusk lighting tint pass across the diorama.
   * `phase`: `0.0` crisp morning, `0.35` bright midday, `0.68` golden dusk, `0.95` twilight.
   */
  public drawDynamicLightingOverlay(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    phase: number,
    regionId: RegionId,
  ): void {
    const p = ((phase % 1) + 1) % 1;
    const prevAlpha = ctx.globalAlpha;

    // Neo-Tokyo is permanently stylized twilight with subtle magenta/violet mood pulse
    if (regionId === 'neotokyo') {
      ctx.globalAlpha = prevAlpha * (0.04 + 0.03 * Math.sin(p * Math.PI * 2));
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = prevAlpha;
      return;
    }

    if (p > 0.55 && p < 0.82) {
      // Golden hour / sunset wash
      const t = 1 - Math.abs(p - 0.685) / 0.135;
      ctx.globalAlpha = prevAlpha * (t * 0.16);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = prevAlpha;
    } else if (p >= 0.82 || p < 0.1) {
      // Soft twilight blue tint
      const t = p >= 0.82 ? (p - 0.82) / 0.18 : (0.1 - p) / 0.1;
      ctx.globalAlpha = prevAlpha * (Math.min(1, t) * 0.18);
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = prevAlpha;
    } else if (p > 0.25 && p < 0.5) {
      // Warm sunlit noon sparkle
      const t = 1 - Math.abs(p - 0.375) / 0.125;
      ctx.globalAlpha = prevAlpha * (t * 0.055);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = prevAlpha;
    }
  }

  // -------------------------------------------------------------------------
  // Core Sprite Baking
  // -------------------------------------------------------------------------

  private ensureCoreSprites(): void {
    if (this.coreSpritesBaked || !this.createCanvasImpl) return;

    // 4 Locomotives × 2 directions
    for (const loco of ALL_LOCOS) {
      for (const facing of ALL_FACINGS) {
        const entry = this.bakeLocoSprite(loco, facing);
        if (entry) this.locoSprites.set(`${loco}:${facing}`, entry);
      }
    }

    // 6 Cargo Wagons × 2 directions
    for (const wagon of ALL_WAGONS) {
      for (const facing of ALL_FACINGS) {
        const entry = this.bakeWagonSprite(wagon, facing);
        if (entry) this.wagonSprites.set(`${wagon}:${facing}`, entry);
      }
    }

    // 3 soft drifting cloud puff sprites
    for (let i = 0; i < 3; i++) {
      const cloud = this.bakeCloudSprite(i);
      if (cloud) this.cloudSprites.push(cloud);
    }

    this.coreSpritesBaked = true;
  }

  private bakeLocoSprite(locoClass: LocoClass, facing: SpriteFacing): SpriteEntry | null {
    if (!this.createCanvasImpl) return null;
    const pw = Math.round(LOCO_LOGICAL_W * this.dpr);
    const ph = Math.round(LOCO_LOGICAL_H * this.dpr);
    const canvas = this.createCanvasImpl(pw, ph);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, LOCO_LOGICAL_W, LOCO_LOGICAL_H);

    if (facing === 'left') {
      ctx.translate(LOCO_LOGICAL_W, 0);
      ctx.scale(-1, 1);
    }

    // Grounded soft contact shadow right along rail datum
    if (locoClass === 'maglev') {
      const glow = ctx.createRadialGradient(46, 41, 6, 46, 41, 40);
      glow.addColorStop(0, 'rgba(34, 211, 238, 0.58)');
      glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.22)');
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(4, 34, 84, 14);
    } else {
      ctx.fillStyle = 'rgba(11, 24, 38, 0.34)';
      ctx.beginPath();
      ctx.ellipse(46, LOCO_ANCHOR_Y + 0.5, 41, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    switch (locoClass) {
      case 'steam':
        this.paintSteamLoco(ctx);
        break;
      case 'diesel':
        this.paintDieselLoco(ctx);
        break;
      case 'electric':
        this.paintElectricLoco(ctx);
        break;
      case 'maglev':
        this.paintMaglevLoco(ctx);
        break;
    }

    return {
      canvas,
      logicalWidth: LOCO_LOGICAL_W,
      logicalHeight: LOCO_LOGICAL_H,
      dpr: this.dpr,
      anchorX: LOCO_ANCHOR_X,
      anchorY: LOCO_ANCHOR_Y,
      frontCouplerOffset: 41,
      rearCouplerOffset: 42,
    };
  }

  private bakeWagonSprite(wagonType: CargoWagonType, facing: SpriteFacing): SpriteEntry | null {
    if (!this.createCanvasImpl) return null;
    const pw = Math.round(WAGON_LOGICAL_W * this.dpr);
    const ph = Math.round(WAGON_LOGICAL_H * this.dpr);
    const canvas = this.createCanvasImpl(pw, ph);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, WAGON_LOGICAL_W, WAGON_LOGICAL_H);

    if (facing === 'left') {
      ctx.translate(WAGON_LOGICAL_W, 0);
      ctx.scale(-1, 1);
    }

    // Contact shadow along rail line
    ctx.fillStyle = wagonType === 'tech' ? 'rgba(34, 211, 238, 0.25)' : 'rgba(11, 24, 38, 0.30)';
    ctx.beginPath();
    ctx.ellipse(33, WAGON_ANCHOR_Y + 0.4, 29, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shared couplers & chassis frame (unless tech maglev pod overrides look slightly)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2, 26.5, 62, 3.2);
    // Coupler knuckles
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0.5, 27, 4, 2.2);
    ctx.fillRect(61.5, 27, 4, 2.2);

    if (wagonType === 'tech') {
      // Sleek maglev-style bogie shroud
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 8, 28, 50, 5.5, 2.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.65)';
      ctx.fillRect(14, 31.8, 38, 1.5);
      // Small inset wheels
      this.drawWheel(ctx, 16, 32, 3, '#38bdf8', '#0f172a');
      this.drawWheel(ctx, 50, 32, 3, '#38bdf8', '#0f172a');
    } else {
      // Standard twin bogies
      this.drawWheel(ctx, 13, 30.8, 4.2, '#475569', '#94a3b8');
      this.drawWheel(ctx, 22, 30.8, 4.2, '#475569', '#94a3b8');
      this.drawWheel(ctx, 44, 30.8, 4.2, '#475569', '#94a3b8');
      this.drawWheel(ctx, 53, 30.8, 4.2, '#475569', '#94a3b8');
      // Bogie bolsters
      ctx.fillStyle = '#334155';
      ctx.fillRect(10, 29.2, 15, 2.5);
      ctx.fillRect(41, 29.2, 15, 2.5);
    }

    switch (wagonType) {
      case 'timber':
        this.paintTimberWagon(ctx);
        break;
      case 'grain':
        this.paintGrainWagon(ctx);
        break;
      case 'ore':
        this.paintOreWagon(ctx);
        break;
      case 'fuel':
        this.paintFuelWagon(ctx);
        break;
      case 'steel':
        this.paintSteelWagon(ctx);
        break;
      case 'tech':
        this.paintTechWagon(ctx);
        break;
    }

    return {
      canvas,
      logicalWidth: WAGON_LOGICAL_W,
      logicalHeight: WAGON_LOGICAL_H,
      dpr: this.dpr,
      anchorX: WAGON_ANCHOR_X,
      anchorY: WAGON_ANCHOR_Y,
      frontCouplerOffset: 30,
      rearCouplerOffset: 30,
    };
  }

  private bakeCloudSprite(variant: number): HTMLCanvasElement | null {
    if (!this.createCanvasImpl) return null;
    const pw = Math.round(CLOUD_LOGICAL_W * this.dpr);
    const ph = Math.round(CLOUD_LOGICAL_H * this.dpr);
    const canvas = this.createCanvasImpl(pw, ph);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, CLOUD_LOGICAL_W, CLOUD_LOGICAL_H);

    const grad = ctx.createLinearGradient(0, 6, 0, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(1, 'rgba(226, 240, 255, 0.72)');
    ctx.fillStyle = grad;

    ctx.beginPath();
    if (variant === 0) {
      ctx.arc(24, 23, 9, Math.PI * 0.5, Math.PI * 1.6);
      ctx.arc(38, 17, 12, Math.PI, Math.PI * 1.9);
      ctx.arc(54, 18, 10, Math.PI * 1.15, Math.PI * 1.95);
      ctx.arc(66, 23, 8, Math.PI * 1.4, Math.PI * 0.5);
    } else if (variant === 1) {
      ctx.arc(20, 24, 7.5, Math.PI * 0.5, Math.PI * 1.6);
      ctx.arc(34, 19, 10.5, Math.PI, Math.PI * 1.85);
      ctx.arc(49, 14, 11.5, Math.PI * 1.05, Math.PI * 1.92);
      ctx.arc(66, 22, 9, Math.PI * 1.3, Math.PI * 0.5);
    } else {
      ctx.arc(26, 24, 8, Math.PI * 0.5, Math.PI * 1.6);
      ctx.arc(42, 18, 11, Math.PI, Math.PI * 1.9);
      ctx.arc(57, 23, 8.5, Math.PI * 1.35, Math.PI * 0.5);
    }
    ctx.closePath();
    ctx.fill();
    return canvas;
  }

  // -------------------------------------------------------------------------
  // Individual Locomotive Painters (facing RIGHT, rail datum Y = 43)
  // -------------------------------------------------------------------------

  private drawWheel(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    rimColor: string,
    hubColor: string,
    spoked = false,
  ): void {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(1.2, r * 0.24);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    if (spoked) {
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
        ctx.stroke();
      }
    }

    ctx.fillStyle = hubColor;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.4, r * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }

  private paintSteamLoco(ctx: CanvasRenderingContext2D): void {
    // Rear coupler
    ctx.fillStyle = '#475569';
    ctx.fillRect(3, 33, 5, 2.5);

    // Swept iron cowcatcher at front
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(76, 33);
    ctx.lineTo(88, 42.2);
    ctx.lineTo(76, 42.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f5b83d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(78, 35.5);
    ctx.lineTo(84.5, 42);
    ctx.moveTo(81, 35.5);
    ctx.lineTo(87, 42);
    ctx.moveTo(76, 33.2);
    ctx.lineTo(87.8, 42.2);
    ctx.stroke();

    // Heavy running board & frame
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 7, 30, 72, 4.5, 1.5);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(8, 29.2, 70, 2);

    // Coal bunker rear shoulder
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(7, 29.5);
    ctx.lineTo(7, 17);
    ctx.lineTo(14, 15.5);
    ctx.lineTo(16, 29.5);
    ctx.closePath();
    ctx.fill();

    // Main crimson & charcoal cab
    const cabGrad = ctx.createLinearGradient(0, 10, 0, 31);
    cabGrad.addColorStop(0, '#dc2626');
    cabGrad.addColorStop(0.55, '#b91c1c');
    cabGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = cabGrad;
    roundRectPath(ctx, 11, 10, 22, 20.5, 2);
    ctx.fill();
    ctx.strokeStyle = '#450a0a';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Cab arched overhanging roof
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 8, 7.5, 28, 4, 2);
    ctx.fill();
    ctx.fillStyle = '#f5b83d';
    ctx.fillRect(9.5, 11, 25, 1);

    // Warm lit cab window with brass frame
    ctx.fillStyle = '#fef08a';
    roundRectPath(ctx, 16, 13.5, 11, 8.5, 1.8);
    ctx.fill();
    ctx.strokeStyle = '#f5b83d';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(17.5, 14.5, 3, 6.5);

    // Brass domes on boiler top
    const domeGrad = ctx.createLinearGradient(0, 9, 0, 18);
    domeGrad.addColorStop(0, '#ffe08a');
    domeGrad.addColorStop(0.5, '#f5b83d');
    domeGrad.addColorStop(1, '#b45309');
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(43, 16.5, 4.8, Math.PI, 0);
    ctx.lineTo(47.8, 19.5);
    ctx.lineTo(38.2, 19.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(56.5, 17, 3.6, Math.PI, 0);
    ctx.lineTo(60.1, 19.5);
    ctx.lineTo(52.9, 19.5);
    ctx.closePath();
    ctx.fill();

    // Tall flared brass-rimmed smokestack
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(66, 20);
    ctx.lineTo(67.2, 8.5);
    ctx.lineTo(64.5, 4.5);
    ctx.lineTo(75.5, 4.5);
    ctx.lineTo(72.8, 8.5);
    ctx.lineTo(74, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f5b83d';
    roundRectPath(ctx, 64, 4, 12, 2.5, 1.2);
    ctx.fill();

    // Cylindrical riveted boiler (charcoal with gleaming brass bands)
    const boilerGrad = ctx.createLinearGradient(0, 17.5, 0, 31);
    boilerGrad.addColorStop(0, '#475569');
    boilerGrad.addColorStop(0.28, '#334155');
    boilerGrad.addColorStop(0.65, '#1e293b');
    boilerGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = boilerGrad;
    roundRectPath(ctx, 32, 17.8, 44, 13, 3);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Specular cylinder highlight streak
    ctx.fillStyle = 'rgba(248, 250, 252, 0.25)';
    ctx.fillRect(34, 19.5, 40, 2);

    // Three burnished brass boiler bands
    ctx.fillStyle = '#f5b83d';
    ctx.fillRect(38, 17.8, 2.4, 13);
    ctx.fillRect(50.5, 17.8, 2.4, 13);
    ctx.fillRect(62.5, 17.8, 2.4, 13);
    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(38.5, 18.8, 1.2, 4);
    ctx.fillRect(51, 18.8, 1.2, 4);
    ctx.fillRect(63, 18.8, 1.2, 4);

    // Brass headlamp housing + warm beam lens
    ctx.fillStyle = '#f5b83d';
    roundRectPath(ctx, 73.5, 17.5, 6.2, 6, 1.5);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(79.6, 20.5, 2.4, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.fill();

    // Spoked crimson/brass driving wheels + pilot wheel
    this.drawWheel(ctx, 20, 35.8, 7.2, '#dc2626', '#f5b83d', true);
    this.drawWheel(ctx, 36.5, 35.8, 7.2, '#dc2626', '#f5b83d', true);
    this.drawWheel(ctx, 53, 35.8, 7.2, '#dc2626', '#f5b83d', true);
    this.drawWheel(ctx, 68.5, 38.4, 4.6, '#94a3b8', '#f5b83d', false);

    // Steam cylinder chest & brass connecting rod
    ctx.fillStyle = '#334155';
    roundRectPath(ctx, 60.5, 31.2, 11.5, 7, 1.6);
    ctx.fill();
    ctx.fillStyle = '#f5b83d';
    ctx.fillRect(60.5, 31.5, 11.5, 1.2);

    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(20, 37.6);
    ctx.lineTo(53, 37.6);
    ctx.lineTo(66, 35);
    ctx.stroke();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  private paintDieselLoco(ctx: CanvasRenderingContext2D): void {
    // Couplers
    ctx.fillStyle = '#475569';
    ctx.fillRect(3, 33, 5, 2.6);
    ctx.fillRect(83.5, 33, 4.5, 2.6);

    // Heavy underframe & slung fuel tank
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, 7, 30, 77, 5, 1.5);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 31, 33.5, 29, 7.5, 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(31.5, 35, 28, 1.1);

    // Main twin-cab deep teal fuselage
    const bodyGrad = ctx.createLinearGradient(0, 12, 0, 31.5);
    bodyGrad.addColorStop(0, '#14b8a6');
    bodyGrad.addColorStop(0.55, '#0f766e');
    bodyGrad.addColorStop(1, '#115e59');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(8, 30.5);
    ctx.lineTo(8, 17);
    ctx.lineTo(13, 12);
    ctx.lineTo(75, 12);
    ctx.lineTo(83, 17.5);
    ctx.lineTo(84, 30.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#042f2e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Bold golden-yellow dual-tone freight racing band + front chevron
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(8, 22);
    ctx.lineTo(66, 22);
    ctx.lineTo(74, 29.5);
    ctx.lineTo(84, 29.5);
    ctx.lineTo(84, 30.8);
    ctx.lineTo(72, 30.8);
    ctx.lineTo(63, 24.8);
    ctx.lineTo(8, 24.8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(8, 25.4, 54, 2.2);

    // Crisp front nose stripe + warning pilot bars
    ctx.fillStyle = '#facc15';
    ctx.fillRect(76, 18.8, 7.6, 3.2);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(76, 34);
    ctx.lineTo(85.5, 34);
    ctx.lineTo(83.5, 42);
    ctx.lineTo(76, 42);
    ctx.closePath();
    ctx.fill();

    // Recessed chamfered roofline & twin exhaust stacks
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 18, 9.8, 48, 3, 1.4);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.fillRect(36, 7.2, 5.5, 3);
    ctx.fillRect(46, 7.2, 5.5, 3);
    // Amber beacon lamp
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(69.5, 11.2, 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Twin-cab tinted windshields & side windows
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, 64, 14, 12.5, 6.2, 1.5);
    ctx.fill();
    roundRectPath(ctx, 11.5, 14, 10, 5.8, 1.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.beginPath();
    ctx.moveTo(65.5, 14.8);
    ctx.lineTo(69.5, 14.8);
    ctx.lineTo(67, 19.6);
    ctx.lineTo(65.5, 19.6);
    ctx.closePath();
    ctx.fill();

    // Industrial side radiator louver grilles
    ctx.fillStyle = '#134e4a';
    roundRectPath(ctx, 27, 14.5, 31, 6, 1.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(204, 251, 241, 0.35)';
    ctx.lineWidth = 1;
    for (let lx = 30; lx <= 55; lx += 4.2) {
      ctx.beginPath();
      ctx.moveTo(lx, 15.5);
      ctx.lineTo(lx, 19.5);
      ctx.stroke();
    }

    // Specular shoulder highlight
    ctx.fillStyle = 'rgba(240, 253, 250, 0.28)';
    ctx.fillRect(14, 12.8, 59, 1.5);

    // Bright LED twin headlamps
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(83.2, 20.4, 2, 0, Math.PI * 2);
    ctx.arc(83.2, 26.8, 1.7, 0, Math.PI * 2);
    ctx.fill();

    // Heavy twin bogies (2 × 2 wheels)
    this.drawWheel(ctx, 15.5, 38.2, 4.8, '#475569', '#94a3b8');
    this.drawWheel(ctx, 25.5, 38.2, 4.8, '#475569', '#94a3b8');
    this.drawWheel(ctx, 64.5, 38.2, 4.8, '#475569', '#94a3b8');
    this.drawWheel(ctx, 74.5, 38.2, 4.8, '#475569', '#94a3b8');
    // Bogie frames
    ctx.fillStyle = '#334155';
    ctx.fillRect(12, 35.8, 17, 3.2);
    ctx.fillRect(61, 35.8, 17, 3.2);
  }

  private paintElectricLoco(ctx: CanvasRenderingContext2D): void {
    // Articulated diamond Pantograph touching catenary overhead
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(27, 15);
    ctx.lineTo(22, 9.5);
    ctx.lineTo(31, 4.2);
    ctx.lineTo(39, 9.5);
    ctx.lineTo(34, 15);
    ctx.stroke();
    // Copper collector shoe + subtle cyan arc sparkle
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24.5, 3.8);
    ctx.lineTo(37.5, 3.8);
    ctx.stroke();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.beginPath();
    ctx.arc(31, 3.2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Recessed under-skirt shadow + brushed wheel rims
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 6, 33, 76, 6.2, 3);
    ctx.fill();
    this.drawWheel(ctx, 18, 39.2, 3.8, '#94a3b8', '#38bdf8');
    this.drawWheel(ctx, 28, 39.2, 3.8, '#94a3b8', '#38bdf8');
    this.drawWheel(ctx, 60, 39.2, 3.8, '#94a3b8', '#38bdf8');
    this.drawWheel(ctx, 70, 39.2, 3.8, '#94a3b8', '#38bdf8');

    // Swept aerodynamic Shinkansen/Alpine bullet body
    const hullGrad = ctx.createLinearGradient(0, 13, 0, 35);
    hullGrad.addColorStop(0, '#ffffff');
    hullGrad.addColorStop(0.55, '#f1f5f9');
    hullGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(5, 34.5);
    ctx.lineTo(5, 19);
    ctx.quadraticCurveTo(5, 14.5, 11, 14.5);
    ctx.lineTo(55, 14.5);
    ctx.quadraticCurveTo(68, 14.5, 81, 24.5);
    ctx.quadraticCurveTo(88, 29.8, 88.5, 32);
    ctx.quadraticCurveTo(88.5, 34.5, 83, 34.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Sweeping cobalt-blue high-speed livery ribbon
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(5, 25);
    ctx.lineTo(66, 25);
    ctx.quadraticCurveTo(78, 25, 87.8, 31.8);
    ctx.lineTo(86, 33.4);
    ctx.quadraticCurveTo(75, 29.2, 62, 29.2);
    ctx.lineTo(5, 29.2);
    ctx.closePath();
    ctx.fill();

    // Crisp electric cyan accent pinstripe
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(5, 29.2, 60, 1.4);

    // Panoramic smoked cockpit canopy
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(56, 17.5);
    ctx.quadraticCurveTo(66.5, 17.8, 74.5, 23.2);
    ctx.lineTo(60, 23.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
    ctx.beginPath();
    ctx.moveTo(58.5, 18.4);
    ctx.lineTo(63, 18.4);
    ctx.lineTo(65.5, 22.4);
    ctx.lineTo(61, 22.4);
    ctx.closePath();
    ctx.fill();

    // Flush warm-lit passenger windows
    for (let wx = 12; wx <= 44; wx += 10.5) {
      ctx.fillStyle = '#1e3a8a';
      roundRectPath(ctx, wx, 18.2, 8.2, 4.6, 1.6);
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.6)';
      ctx.fillRect(wx + 1, 18.9, 6.2, 1.4);
    }

    // Crisp top specular streak
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(10, 15.6, 44, 1.5);

    // Sharp LED nose beam
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(83.5, 29.2, 3.2, 1.3, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  private paintMaglevLoco(ctx: CanvasRenderingContext2D): void {
    // Magnetic hover air-gap plasma emitters underneath (floating 4px above rail datum Y=43!)
    const levGrad = ctx.createLinearGradient(0, 34, 0, 42);
    levGrad.addColorStop(0, 'rgba(34, 211, 238, 0.92)');
    levGrad.addColorStop(1, 'rgba(232, 121, 249, 0.08)');
    ctx.fillStyle = levGrad;
    roundRectPath(ctx, 13, 35, 64, 6.5, 3);
    ctx.fill();

    // Twin magnetic skids on belly
    ctx.fillStyle = '#0f172a';
    roundRectPath(ctx, 16, 33.8, 22, 4.2, 1.8);
    ctx.fill();
    roundRectPath(ctx, 50, 33.8, 22, 4.2, 1.8);
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(19, 36.8, 16, 1.3);
    ctx.fillRect(53, 36.8, 16, 1.3);

    // Rear plasma thruster fin glow
    const thrust = ctx.createRadialGradient(8, 26, 1, 8, 26, 10);
    thrust.addColorStop(0, 'rgba(232, 121, 249, 0.95)');
    thrust.addColorStop(1, 'rgba(232, 121, 249, 0)');
    ctx.fillStyle = thrust;
    ctx.fillRect(0, 16, 16, 20);

    // Futuristic pearlescent-indigo sculpted maglev shell
    const podGrad = ctx.createLinearGradient(0, 12, 0, 35);
    podGrad.addColorStop(0, '#f0f9ff');
    podGrad.addColorStop(0.35, '#cbd5e1');
    podGrad.addColorStop(0.7, '#312e81');
    podGrad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = podGrad;
    ctx.beginPath();
    ctx.moveTo(8, 33);
    ctx.quadraticCurveTo(5, 25, 10, 17);
    ctx.lineTo(16, 13.5);
    ctx.lineTo(54, 13.5);
    ctx.quadraticCurveTo(72, 14, 86, 27);
    ctx.quadraticCurveTo(89.5, 30.2, 86, 33);
    ctx.lineTo(68, 35);
    ctx.lineTo(18, 35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Bi-color cyan & magenta neon plasma side channels
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(11, 27.5);
    ctx.lineTo(60, 27.5);
    ctx.quadraticCurveTo(73, 27.5, 85, 30.2);
    ctx.stroke();

    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(10, 24.5);
    ctx.lineTo(48, 24.5);
    ctx.stroke();

    // Wrap-around dark obsidian cyber canopy
    ctx.fillStyle = '#090b1a';
    ctx.beginPath();
    ctx.moveTo(46, 16);
    ctx.lineTo(58, 16);
    ctx.quadraticCurveTo(70, 16.5, 79, 24.2);
    ctx.lineTo(48, 24.2);
    ctx.closePath();
    ctx.fill();

    // Canopy cyan holographic reflection
    ctx.fillStyle = 'rgba(34, 211, 238, 0.72)';
    ctx.beginPath();
    ctx.moveTo(52, 17);
    ctx.lineTo(57.5, 17);
    ctx.lineTo(62, 23);
    ctx.lineTo(56.5, 23);
    ctx.closePath();
    ctx.fill();

    // Side glowing deck slit windows
    for (let sx = 16; sx <= 38; sx += 9.5) {
      ctx.fillStyle = '#38bdf8';
      roundRectPath(ctx, sx, 17.8, 7, 3.6, 1.8);
      ctx.fill();
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(sx + 1, 18.6, 5, 1.1);
    }

    // Aerodynamic dorsal fin & holographic nose beacon
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.moveTo(12, 14);
    ctx.lineTo(6, 9);
    ctx.lineTo(22, 13.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#a5f3fc';
    ctx.beginPath();
    ctx.ellipse(84.5, 28.4, 3.2, 1.2, 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // -------------------------------------------------------------------------
  // Individual Cargo Wagon Painters (chassis top Y = 26.5, width ~ 62)
  // -------------------------------------------------------------------------

  private paintTimberWagon(ctx: CanvasRenderingContext2D): void {
    // Timber deck plank base
    ctx.fillStyle = '#78350f';
    ctx.fillRect(6, 24.5, 54, 2.5);

    // Stacked pine logs with concentric cut-wood rings
    const logRows = [
      { y: 21.8, xs: [15, 24, 33, 42, 51], r: 4.1 },
      { y: 15.8, xs: [19.5, 28.5, 37.5, 46.5], r: 4.0 },
      { y: 10.6, xs: [28.5, 37.5], r: 3.6 },
    ];
    for (const row of logRows) {
      for (const lx of row.xs) {
        ctx.fillStyle = '#7c2d12';
        roundRectPath(ctx, lx - 6.5, row.y - row.r, 13, row.r * 2, row.r * 0.6);
        ctx.fill();
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(lx - 5.5, row.y - row.r + 0.8, 11, row.r * 0.6);
        // Bright cut end face on right
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(lx + 4.8, row.y, row.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }

    // Steel side stakes & brass retaining chains
    ctx.fillStyle = '#334155';
    ctx.fillRect(9.5, 8.5, 2.4, 18.5);
    ctx.fillRect(54.1, 8.5, 2.4, 18.5);
    ctx.fillRect(23.5, 9.5, 1.8, 17.5);
    ctx.fillRect(40.5, 9.5, 1.8, 17.5);
    ctx.strokeStyle = '#f5b83d';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(11, 13);
    ctx.lineTo(55, 13);
    ctx.moveTo(11, 20.5);
    ctx.lineTo(55, 20.5);
    ctx.stroke();
  }

  private paintGrainWagon(ctx: CanvasRenderingContext2D): void {
    // Heaped golden wheat mound visible above hopper lip
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(9, 13);
    ctx.quadraticCurveTo(22, 5.5, 33, 6.2);
    ctx.quadraticCurveTo(45, 5.5, 57, 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.ellipse(30, 8.8, 13, 2.4, -0.05, 0, Math.PI * 2);
    ctx.fill();

    // Rounded hopper body (warm olive-amber farm charm)
    const g = ctx.createLinearGradient(0, 12, 0, 27);
    g.addColorStop(0, '#65a30d');
    g.addColorStop(1, '#3f6212');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(7, 12.5);
    ctx.lineTo(59, 12.5);
    ctx.lineTo(55, 27);
    ctx.lineTo(11, 27);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1a2e05';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Cream brass belt & vertical structural ribs
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(8.5, 17, 49, 2.4);
    ctx.fillStyle = '#365314';
    for (let rx = 16; rx <= 50; rx += 11) {
      ctx.fillRect(rx, 12.8, 2, 13.8);
    }
  }

  private paintOreWagon(ctx: CanvasRenderingContext2D): void {
    // Overflowing faceted iron/copper ore chunks
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(9, 15);
    ctx.lineTo(16, 8.5);
    ctx.lineTo(25, 10.5);
    ctx.lineTo(34, 6.8);
    ctx.lineTo(44, 9.5);
    ctx.lineTo(51, 8.2);
    ctx.lineTo(57, 15);
    ctx.closePath();
    ctx.fill();

    // Copper & amber mineral flecks
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.moveTo(19, 12.5);
    ctx.lineTo(24, 10.2);
    ctx.lineTo(27, 13.2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(35, 11.2);
    ctx.lineTo(41, 9.2);
    ctx.lineTo(43, 12.8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(31, 8.6, 2.8, 2);
    ctx.fillRect(46.5, 10.4, 2.4, 1.8);

    // Heavy riveted gondola walls
    const bodyGrad = ctx.createLinearGradient(0, 14, 0, 27);
    bodyGrad.addColorStop(0, '#78350f');
    bodyGrad.addColorStop(1, '#451a03');
    ctx.fillStyle = bodyGrad;
    roundRectPath(ctx, 6.5, 14, 53, 13, 1.6);
    ctx.fill();
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Top rolled lip & steel side ribs
    ctx.fillStyle = '#92400e';
    ctx.fillRect(6, 13.5, 54, 2.2);
    ctx.fillStyle = '#292524';
    for (let rx = 13; rx <= 51; rx += 9.5) {
      ctx.fillRect(rx, 15.5, 2, 11.2);
    }
  }

  private paintFuelWagon(ctx: CanvasRenderingContext2D): void {
    // Pressurized cylindrical tank with ivory & crimson hazard livery
    const tGrad = ctx.createLinearGradient(0, 9.5, 0, 26.5);
    tGrad.addColorStop(0, '#f8fafc');
    tGrad.addColorStop(0.45, '#e2e8f0');
    tGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = tGrad;
    roundRectPath(ctx, 7, 10, 52, 16, 7.8);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Bold crimson center stripe
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(7.5, 16.5, 51, 3.6);
    // Steel hold-down straps
    ctx.fillStyle = '#334155';
    ctx.fillRect(19, 10, 2.2, 16);
    ctx.fillRect(45, 10, 2.2, 16);

    // Top safety valve dome
    ctx.fillStyle = '#ef4444';
    roundRectPath(ctx, 27.5, 6.2, 11, 4.4, 1.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(13, 11.8, 39, 2);
  }

  private paintSteelWagon(ctx: CanvasRenderingContext2D): void {
    // Deck plate
    ctx.fillStyle = '#475569';
    ctx.fillRect(6, 24.5, 54, 2.4);

    // Stacked brushed steel I-beams
    ctx.fillStyle = '#94a3b8';
    roundRectPath(ctx, 9, 17, 48, 7.5, 1);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(9, 17, 48, 2);
    ctx.fillStyle = '#475569';
    ctx.fillRect(9, 19.6, 48, 2.4);

    // Twin coiled sheet-steel rolls seated on beams
    for (const cx of [21, 45]) {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(cx, 12.2, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, 12.2, 3.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx, 12.2, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cobalt tie-down straps
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(19.5, 17, 3, 8.5);
    ctx.fillRect(43.5, 17, 3, 8.5);
  }

  private paintTechWagon(ctx: CanvasRenderingContext2D): void {
    // Futuristic enclosed high-tech container pod
    const podGrad = ctx.createLinearGradient(0, 9, 0, 27);
    podGrad.addColorStop(0, '#f8fafc');
    podGrad.addColorStop(0.32, '#cbd5e1');
    podGrad.addColorStop(0.35, '#1e293b');
    podGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = podGrad;
    roundRectPath(ctx, 7, 9.5, 52, 17.5, 3.6);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Glowing cyan/magenta core status bars
    ctx.fillStyle = '#22d3ee';
    roundRectPath(ctx, 13, 18.2, 22, 3.2, 1.5);
    ctx.fill();
    ctx.fillStyle = '#e879f9';
    roundRectPath(ctx, 39, 18.2, 14, 3.2, 1.5);
    ctx.fill();

    // Roof cooling module
    ctx.fillStyle = '#334155';
    roundRectPath(ctx, 20, 6.8, 26, 3.4, 1.4);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(23, 7.9, 20, 1);
  }

  // -------------------------------------------------------------------------
  // Region Diorama Backdrop Painters
  // -------------------------------------------------------------------------

  private paintRegionBackdrop(
    ctx: CanvasRenderingContext2D,
    regionId: RegionId,
    w: number,
    h: number,
    anchors: BackdropPropAnchors,
  ): void {
    const pal = REGION_ART[regionId];

    // 0. Multi-stop Sky Gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.52);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(0.55, pal.skyMid);
    sky.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.56);

    // Horizon bloom
    const glow = ctx.createRadialGradient(w * 0.34, h * 0.28, 6, w * 0.34, h * 0.28, w * 0.45);
    glow.addColorStop(0, pal.horizonGlow);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h * 0.56);

    // Region-specific upper scenery (Z 1–3)
    switch (regionId) {
      case 'oakridge':
        this.paintOakridgeScenery(ctx, w, h, anchors);
        break;
      case 'redrock':
        this.paintRedrockScenery(ctx, w, h, anchors);
        break;
      case 'alpine':
        this.paintAlpineScenery(ctx, w, h);
        break;
      case 'neotokyo':
        this.paintNeoTokyoScenery(ctx, w, h);
        break;
    }

    // Ground terrace fill behind/under the 4 track lanes
    const trackTopY = getTrackLaneY(0, h) - 20;
    const groundGrad = ctx.createLinearGradient(0, trackTopY, 0, h);
    groundGrad.addColorStop(0, pal.groundPrimary);
    groundGrad.addColorStop(1, pal.groundSecondary);
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, trackTopY, w, h - trackTopY);

    // Region bridge / river / viaduct crossing under tracks
    this.paintTrackCrossings(ctx, regionId, w, h);

    // Origin loading shed on far left (gives departing trains storytelling context)
    this.paintOriginShed(ctx, regionId, w, h);

    // 4 Track Lanes (back → front) with ballast bed, sleepers, twin steel rails, subtle highlights
    for (let slot = 0; slot < LANE_COUNT; slot++) {
      const railY = getTrackLaneY(slot, h);
      const scale = getTrackLaneScale(slot);
      this.paintTrackLane(ctx, regionId, w, railY, scale, slot);
    }

    // Grand Station Depot building & platform anchored to `getStationBounds(w)`
    this.paintStationDepot(ctx, regionId, w, h);

    // Alpine overhead catenary wire hint
    if (regionId === 'alpine') {
      this.paintAlpineCatenary(ctx, w, h);
    }

    // Signal mast bases anchored to `anchors.signalMasts` (live lights painted on top!)
    for (const mast of anchors.signalMasts) {
      ctx.fillStyle = regionId === 'neotokyo' ? '#334155' : '#1e293b';
      ctx.fillRect(mast.x - 1, mast.y, 2, 18);
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, mast.x - mast.size * 1.15, mast.y - mast.size * 1.15, mast.size * 2.3, mast.size * 2.3, 2);
      ctx.fill();
    }

    // Subtle bottom framing vignette grounding the diorama against the thumb-zone deck
    const bottomFade = ctx.createLinearGradient(0, h - 16, 0, h);
    bottomFade.addColorStop(0, 'rgba(11, 24, 38, 0)');
    bottomFade.addColorStop(1, 'rgba(11, 24, 38, 0.58)');
    ctx.fillStyle = bottomFade;
    ctx.fillRect(0, h - 16, w, 16);
  }

  private paintOakridgeScenery(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    anchors: BackdropPropAnchors,
  ): void {
    const rng = createSeededRng(101);
    const horizon = h * 0.43;

    // Warm morning sun
    ctx.fillStyle = 'rgba(255, 251, 235, 0.9)';
    ctx.beginPath();
    ctx.arc(w * 0.34, h * 0.16, Math.max(18, h * 0.058), 0, Math.PI * 2);
    ctx.fill();

    // Far hazy mountain ridge
    ctx.fillStyle = '#7bb4ad';
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.quadraticCurveTo(w * 0.16, h * 0.21, w * 0.32, h * 0.31);
    ctx.quadraticCurveTo(w * 0.49, h * 0.18, w * 0.67, h * 0.30);
    ctx.quadraticCurveTo(w * 0.84, h * 0.20, w, h * 0.29);
    ctx.lineTo(w, horizon + 12);
    ctx.lineTo(0, horizon + 12);
    ctx.closePath();
    ctx.fill();

    // Sunlit rolling meadow hills
    ctx.fillStyle = '#539e62';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 10);
    ctx.quadraticCurveTo(w * 0.22, h * 0.29, w * 0.46, h * 0.37);
    ctx.quadraticCurveTo(w * 0.72, h * 0.27, w, h * 0.36);
    ctx.lineTo(w, horizon + 24);
    ctx.lineTo(0, horizon + 24);
    ctx.closePath();
    ctx.fill();

    // Distant charming red barn + silo
    const barnX = w * 0.56;
    const barnY = h * 0.35;
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(barnX, barnY, 22, 14);
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.moveTo(barnX - 2, barnY);
    ctx.lineTo(barnX + 11, barnY - 9);
    ctx.lineTo(barnX + 24, barnY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(barnX + 24, barnY - 4, 8, 18);
    ctx.beginPath();
    ctx.arc(barnX + 28, barnY - 4, 4, Math.PI, 0);
    ctx.fill();

    // Windmill tower base (live blades rotate at anchors.windmillHub)
    if (anchors.windmillHub) {
      const hx = anchors.windmillHub.x;
      const hy = anchors.windmillHub.y;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(hx - 5, hy + 2);
      ctx.lineTo(hx + 5, hy + 2);
      ctx.lineTo(hx + 10, horizon + 4);
      ctx.lineTo(hx - 10, horizon + 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(hx, hy, 5.8, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    }

    // Layered pine trees across valley ridge
    const treeCount = Math.max(10, Math.round(w / 28));
    for (let i = 0; i < treeCount; i++) {
      const tx = 10 + (i / treeCount) * (w - 20) + (rng() - 0.5) * 14;
      // Keep clear right around station depot roof, windmill, & barn
      if (anchors.windmillHub && Math.abs(tx - anchors.windmillHub.x) < 18) continue;
      if (tx > barnX - 10 && tx < barnX + 40) continue;
      if (tx > w * 0.72) continue;
      const ty = h * 0.375 + rng() * 16;
      const th = 16 + rng() * 16;
      this.paintPineTree(ctx, tx, ty, th, rng() > 0.45 ? '#1f5136' : '#2b6a44', false);
    }
  }

  private paintRedrockScenery(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    anchors: BackdropPropAnchors,
  ): void {
    const rng = createSeededRng(202);
    const horizon = h * 0.43;

    // Low golden desert sun
    const sunX = w * 0.62;
    const sunY = h * 0.19;
    ctx.fillStyle = 'rgba(254, 240, 138, 0.92)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, Math.max(20, h * 0.068), 0, Math.PI * 2);
    ctx.fill();

    // Far stratified mesa silhouette
    ctx.fillStyle = '#a34a31';
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(0, h * 0.25);
    ctx.lineTo(w * 0.14, h * 0.25);
    ctx.lineTo(w * 0.2, h * 0.33);
    ctx.lineTo(w * 0.33, h * 0.33);
    ctx.lineTo(w * 0.39, h * 0.19);
    ctx.lineTo(w * 0.58, h * 0.19);
    ctx.lineTo(w * 0.64, h * 0.31);
    ctx.lineTo(w * 0.76, h * 0.31);
    ctx.lineTo(w * 0.81, h * 0.23);
    ctx.lineTo(w, h * 0.23);
    ctx.lineTo(w, horizon + 10);
    ctx.closePath();
    ctx.fill();

    // Sandstone geological strata bands
    ctx.fillStyle = 'rgba(253, 186, 116, 0.26)';
    ctx.fillRect(0, h * 0.27, w * 0.15, 3);
    ctx.fillRect(w * 0.39, h * 0.24, w * 0.2, 3.5);
    ctx.fillRect(w * 0.41, h * 0.285, w * 0.19, 2.5);
    ctx.fillRect(w * 0.81, h * 0.27, w * 0.19, 3);

    // Midground terracotta bluff
    ctx.fillStyle = '#c25e2f';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 12);
    ctx.quadraticCurveTo(w * 0.24, h * 0.33, w * 0.48, h * 0.39);
    ctx.quadraticCurveTo(w * 0.74, h * 0.32, w, h * 0.38);
    ctx.lineTo(w, horizon + 20);
    ctx.lineTo(0, horizon + 20);
    ctx.closePath();
    ctx.fill();

    // Distant Oil Derrick lattice frame
    if (anchors.derrickPivot) {
      const dx = anchors.derrickPivot.x;
      const dy = anchors.derrickPivot.y;
      ctx.strokeStyle = '#3b1d14';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(dx - 8, horizon + 6);
      ctx.lineTo(dx - 2, dy);
      ctx.lineTo(dx + 2, dy);
      ctx.lineTo(dx + 8, horizon + 6);
      ctx.moveTo(dx - 6, horizon - 4);
      ctx.lineTo(dx + 6, horizon - 4);
      ctx.moveTo(dx - 11, dy + 2);
      ctx.lineTo(dx + 12, dy - 6);
      ctx.stroke();
    }

    // Saguaro cacti accents
    const cactusCount = Math.max(5, Math.round(w / 62));
    for (let i = 0; i < cactusCount; i++) {
      const cx = 24 + i * ((w * 0.68) / cactusCount) + (rng() - 0.5) * 18;
      const cy = h * 0.415 + (rng() - 0.5) * 8;
      this.paintCactus(ctx, cx, cy, 12 + rng() * 10);
    }
  }

  private paintAlpineScenery(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
  ): void {
    const rng = createSeededRng(303);
    const horizon = h * 0.43;

    // Crisp glacial peaks with sunlit white & cool blue shadow planes
    const peaks = [
      { x: w * 0.14, top: h * 0.11, half: w * 0.2 },
      { x: w * 0.39, top: h * 0.08, half: w * 0.23 },
      { x: w * 0.65, top: h * 0.13, half: w * 0.21 },
      { x: w * 0.89, top: h * 0.15, half: w * 0.19 },
    ];
    for (const pk of peaks) {
      // Shaded face
      ctx.fillStyle = '#5a82ad';
      ctx.beginPath();
      ctx.moveTo(pk.x, pk.top);
      ctx.lineTo(pk.x + pk.half, horizon + 10);
      ctx.lineTo(pk.x - pk.half, horizon + 10);
      ctx.closePath();
      ctx.fill();

      // Sunlit snow left facet
      ctx.fillStyle = '#f0f9ff';
      ctx.beginPath();
      ctx.moveTo(pk.x, pk.top);
      ctx.lineTo(pk.x - pk.half * 0.58, horizon - 2);
      ctx.lineTo(pk.x - pk.half * 0.08, pk.top + (horizon - pk.top) * 0.52);
      ctx.closePath();
      ctx.fill();

      // Crisp snow cap highlight
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(pk.x, pk.top);
      ctx.lineTo(pk.x + pk.half * 0.22, pk.top + (horizon - pk.top) * 0.34);
      ctx.lineTo(pk.x, pk.top + (horizon - pk.top) * 0.28);
      ctx.lineTo(pk.x - pk.half * 0.25, pk.top + (horizon - pk.top) * 0.36);
      ctx.closePath();
      ctx.fill();
    }

    // Charming Alpine timber chalets with snowy pitched roofs
    this.paintChalet(ctx, w * 0.28, h * 0.37);
    this.paintChalet(ctx, w * 0.57, h * 0.385);

    // Snow-dusted alpine spruces
    const count = Math.max(9, Math.round(w / 32));
    for (let i = 0; i < count; i++) {
      const tx = 14 + (i / count) * (w * 0.72) + (rng() - 0.5) * 14;
      const ty = h * 0.39 + rng() * 12;
      this.paintPineTree(ctx, tx, ty, 15 + rng() * 14, '#1e4b63', true);
    }
  }

  private paintNeoTokyoScenery(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
  ): void {
    const rng = createSeededRng(404);
    const horizon = h * 0.44;

    // Distant twilight crescent glow
    const moon = ctx.createRadialGradient(w * 0.78, h * 0.12, 4, w * 0.78, h * 0.12, 46);
    moon.addColorStop(0, 'rgba(224, 231, 255, 0.85)');
    moon.addColorStop(0.28, 'rgba(167, 139, 250, 0.38)');
    moon.addColorStop(1, 'rgba(76, 29, 149, 0)');
    ctx.fillStyle = moon;
    ctx.fillRect(w * 0.55, 0, w * 0.45, h * 0.32);

    // Far skyline silhouettes
    let bx = 0;
    while (bx < w) {
      const bw = 20 + Math.round(rng() * 28);
      const bh = h * (0.14 + rng() * 0.22);
      ctx.fillStyle = rng() > 0.5 ? '#17153b' : '#1e1b4b';
      ctx.fillRect(bx, horizon - bh, bw - 2, bh + 18);
      bx += bw;
    }

    // Hero foreground skyscrapers with glowing geometric window grids & neon strips
    const towers = [
      { x: w * 0.04, width: w * 0.12, top: h * 0.12, neon: '#22d3ee' },
      { x: w * 0.18, width: w * 0.15, top: h * 0.16, neon: '#e879f9' },
      { x: w * 0.38, width: w * 0.14, top: h * 0.09, neon: '#38bdf8' },
      { x: w * 0.54, width: w * 0.13, top: h * 0.14, neon: '#f472b6' },
      { x: w * 0.72, width: w * 0.15, top: h * 0.18, neon: '#22d3ee' },
    ];
    for (const tw of towers) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(tw.x, tw.top, tw.width, horizon - tw.top + 16);
      ctx.fillStyle = tw.neon;
      ctx.fillRect(tw.x, tw.top, tw.width, 2.2);
      // Side neon signage strip
      ctx.fillRect(tw.x + tw.width - 4.5, tw.top + 14, 2.4, Math.min(34, (horizon - tw.top) * 0.5));

      // Lit window grid
      const cols = Math.max(2, Math.floor((tw.width - 10) / 7));
      const rows = Math.max(3, Math.floor((horizon - tw.top - 10) / 9));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < 0.42) continue;
          ctx.fillStyle = rng() > 0.2 ? 'rgba(125, 211, 252, 0.55)' : 'rgba(244, 114, 182, 0.55)';
          ctx.fillRect(tw.x + 5 + c * 7, tw.top + 10 + r * 9, 4, 3.2);
        }
      }
    }

    // Elevated futuristic monorail arch sweeping behind tracks
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.36);
    ctx.quadraticCurveTo(w * 0.48, h * 0.29, w, h * 0.35);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  private paintPineTree(
    ctx: CanvasRenderingContext2D,
    x: number,
    baseY: number,
    height: number,
    color: string,
    snowy: boolean,
  ): void {
    ctx.fillStyle = '#4a321f';
    ctx.fillRect(x - 1.5, baseY - 4, 3, 6);

    ctx.fillStyle = color;
    for (let tier = 0; tier < 3; tier++) {
      const ty = baseY - 3 - tier * (height * 0.26);
      const tw = (height * 0.36) * (1 - tier * 0.22);
      const th = height * 0.42;
      ctx.beginPath();
      ctx.moveTo(x, ty - th);
      ctx.lineTo(x + tw, ty);
      ctx.lineTo(x - tw, ty);
      ctx.closePath();
      ctx.fill();

      if (snowy) {
        ctx.fillStyle = '#f0f9ff';
        ctx.beginPath();
        ctx.moveTo(x, ty - th);
        ctx.lineTo(x + tw * 0.52, ty - th * 0.45);
        ctx.lineTo(x - tw * 0.52, ty - th * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = color;
      }
    }
  }

  private paintCactus(
    ctx: CanvasRenderingContext2D,
    x: number,
    baseY: number,
    h: number,
  ): void {
    ctx.strokeStyle = '#2f6d3d';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - h);
    ctx.moveTo(x, baseY - h * 0.55);
    ctx.lineTo(x - 5.5, baseY - h * 0.55);
    ctx.lineTo(x - 5.5, baseY - h * 0.78);
    ctx.moveTo(x, baseY - h * 0.42);
    ctx.lineTo(x + 5.5, baseY - h * 0.42);
    ctx.lineTo(x + 5.5, baseY - h * 0.68);
    ctx.stroke();
  }

  private paintChalet(ctx: CanvasRenderingContext2D, x: number, baseY: number): void {
    ctx.fillStyle = '#7c4a2d';
    ctx.fillRect(x, baseY, 22, 14);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(x + 4, baseY + 4, 4.5, 4.5);
    ctx.fillRect(x + 13.5, baseY + 4, 4.5, 4.5);
    // Snowy pitched roof
    ctx.fillStyle = '#3e2723';
    ctx.beginPath();
    ctx.moveTo(x - 4, baseY + 1);
    ctx.lineTo(x + 11, baseY - 10);
    ctx.lineTo(x + 26, baseY + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(x - 4.5, baseY + 0.5);
    ctx.lineTo(x + 11, baseY - 10.5);
    ctx.lineTo(x + 26.5, baseY + 0.5);
    ctx.lineTo(x + 11, baseY - 6);
    ctx.closePath();
    ctx.fill();
  }

  private paintTrackCrossings(
    ctx: CanvasRenderingContext2D,
    regionId: RegionId,
    w: number,
    h: number,
  ): void {
    const topY = getTrackLaneY(0, h) - 20;
    const crossX = Math.round(w * 0.43);
    const crossW = Math.max(46, Math.round(w * 0.14));

    if (regionId === 'oakridge') {
      // Sparkling blue valley river crossing beneath stone bridge embankments
      const river = ctx.createLinearGradient(crossX, topY, crossX + crossW, topY);
      river.addColorStop(0, '#0284c7');
      river.addColorStop(0.5, '#38bdf8');
      river.addColorStop(1, '#0369a1');
      ctx.fillStyle = river;
      ctx.beginPath();
      ctx.moveTo(crossX + 10, topY);
      ctx.lineTo(crossX + crossW - 6, topY);
      ctx.lineTo(crossX + crossW + 18, h);
      ctx.lineTo(crossX - 18, h);
      ctx.closePath();
      ctx.fill();

      // Subtle sparkling water foam streaks
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 6; i++) {
        const fy = topY + 12 + i * ((h - topY) / 6);
        const fx = crossX + 12 + (i % 2) * 14;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + 18, fy);
        ctx.stroke();
      }
    } else if (regionId === 'redrock') {
      // Shadowed canyon ravine beneath steel trestle girders
      ctx.fillStyle = '#4a1f12';
      ctx.fillRect(crossX - 8, topY, crossW + 16, h - topY);
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2.4;
      for (let gx = crossX; gx <= crossX + crossW; gx += 16) {
        ctx.beginPath();
        ctx.moveTo(gx, topY);
        ctx.lineTo(gx + 16, h);
        ctx.moveTo(gx + 16, topY);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
    } else if (regionId === 'alpine') {
      // Glacial turquoise gorge beneath granite viaduct arches
      ctx.fillStyle = '#0e7490';
      ctx.fillRect(crossX - 4, topY, crossW + 8, h - topY);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.4)';
      ctx.fillRect(crossX + 6, topY + 8, 8, h - topY);
      ctx.fillRect(crossX + crossW - 18, topY + 20, 6, h - topY);
    } else if (regionId === 'neotokyo') {
      // Illuminated elevated viaduct underside glow ribs
      ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
      ctx.fillRect(0, topY, w, h - topY);
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.25)';
      ctx.lineWidth = 1.5;
      for (let vx = 32; vx < w; vx += 64) {
        ctx.beginPath();
        ctx.moveTo(vx, topY);
        ctx.lineTo(vx, h);
        ctx.stroke();
      }
    }
  }

  private paintOriginShed(
    ctx: CanvasRenderingContext2D,
    regionId: RegionId,
    w: number,
    h: number,
  ): void {
    const shedW = Math.max(20, Math.round(w * 0.065));
    const topY = getTrackLaneY(0, h) - 24;
    ctx.fillStyle =
      regionId === 'neotokyo'
        ? '#1e293b'
        : regionId === 'alpine'
          ? '#64748b'
          : '#5c3a21';
    ctx.fillRect(0, topY, shedW, h - topY - 4);
    // Archway hint on far left (arched stone tunnel portals for Alpine!)
    ctx.fillStyle = '#0b1220';
    for (let slot = 0; slot < LANE_COUNT; slot++) {
      const ly = getTrackLaneY(slot, h);
      if (regionId === 'alpine') {
        const archR = Math.max(6, Math.min(8, Math.round(shedW * 0.34)));
        const cx = Math.max(0, shedW - archR - 3);
        const cy = ly - 15 + archR;
        ctx.beginPath();
        ctx.moveTo(0, ly + 1);
        ctx.lineTo(0, ly - 15);
        ctx.lineTo(cx, ly - 15);
        ctx.arc(cx, cy, archR, -Math.PI * 0.5, 0, false);
        ctx.lineTo(shedW - 3, ly + 1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(cx - 2, ly - 17, 4, 2.5);
        ctx.fillStyle = '#0b1220';
      } else {
        ctx.fillRect(0, ly - 15, shedW - 2, 16);
      }
    }
    ctx.fillStyle = REGION_ART[regionId].accent;
    ctx.fillRect(shedW - 3, topY, 3, h - topY - 4);
  }

  private paintTrackLane(
    ctx: CanvasRenderingContext2D,
    regionId: RegionId,
    w: number,
    railY: number,
    scale: number,
    slot: number,
  ): void {
    const pal = REGION_ART[regionId];
    const ballastH = Math.round(13 * scale);
    const sleeperH = Math.round(7.5 * scale);
    const sleeperW = Math.round(4.5 * scale);
    const sleeperGap = Math.round(11.5 * scale);

    // Subtle divider drop shadow under embankment
    ctx.fillStyle = 'rgba(11, 24, 38, 0.24)';
    ctx.fillRect(0, railY + ballastH - 2, w, 4);

    // Ballast gravel / viaduct deck bed
    const bedGrad = ctx.createLinearGradient(0, railY - 4, 0, railY + ballastH);
    bedGrad.addColorStop(0, pal.ballastTop);
    bedGrad.addColorStop(1, pal.ballastEdge);
    ctx.fillStyle = bedGrad;
    ctx.fillRect(0, railY - 3, w, ballastH + 3);

    // Subtle luminous glow along Neo-Tokyo induction trackway
    if (regionId === 'neotokyo') {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.fillRect(0, railY - 4, w, 9);
    }

    // Sleepers / ties / magnetic coils
    for (let x = 2 + (slot % 2) * 5; x < w; x += sleeperGap) {
      ctx.fillStyle = pal.sleeperColor;
      ctx.fillRect(x, railY - 1, sleeperW, sleeperH);
      ctx.fillStyle = pal.sleeperHighlight;
      ctx.fillRect(x + 0.5, railY, sleeperW - 1, regionId === 'neotokyo' ? 1.8 : 1.2);
    }

    // Rear shadow rail + foreground twin steel rail crown
    const railBackY = railY - 2;
    ctx.fillStyle = pal.railWeb;
    ctx.fillRect(0, railBackY, w, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(0, railBackY, w, 0.8);

    // Primary wheel-contact rail right at exact `railY`
    ctx.fillStyle = pal.railWeb;
    ctx.fillRect(0, railY, w, 2.8);
    ctx.fillStyle = pal.railCrown;
    ctx.fillRect(0, railY, w, 1.3);

    // Subtle specular accent streak matching region palette
    ctx.fillStyle = pal.railGlow;
    ctx.fillRect(0, railY + 2.8, w, 1.6);
  }

  private paintStationDepot(
    ctx: CanvasRenderingContext2D,
    regionId: RegionId,
    w: number,
    h: number,
  ): void {
    const bounds = getStationBounds(w);
    const topLaneY = getTrackLaneY(0, h);
    const depotH = Math.max(46, Math.round(h * 0.155));
    const depotY = topLaneY - depotH - 4;

    // Platform foundation apron along all 4 lanes on the right side
    ctx.fillStyle =
      regionId === 'neotokyo'
        ? '#1e293b'
        : regionId === 'redrock'
          ? '#a8896c'
          : '#cbd5e1';
    ctx.fillRect(bounds.left, topLaneY - 6, bounds.width, h - topLaneY + 6);
    // Yellow/cyan platform safety edge strip
    ctx.fillStyle = regionId === 'neotokyo' ? '#22d3ee' : '#facc15';
    ctx.fillRect(bounds.left, topLaneY - 6, 3.5, h - topLaneY + 6);

    // Main Station Depot facade
    if (regionId === 'oakridge') {
      ctx.fillStyle = '#fef3c7';
      roundRectPath(ctx, bounds.left + 4, depotY + 12, bounds.width - 8, depotH - 8, 2);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Pitched timber gable roof
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.moveTo(bounds.left - 2, depotY + 15);
      ctx.lineTo(bounds.centerX, depotY - 4);
      ctx.lineTo(bounds.right + 2, depotY + 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f5b83d';
      ctx.fillRect(bounds.left + 1, depotY + 13, bounds.width - 2, 2.5);

      // Red & cream striped station awning
      const awningY = depotY + depotH * 0.56;
      const stripeCount = 6;
      const stripeW = (bounds.width - 4) / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#fffbeb';
        ctx.fillRect(bounds.left + 2 + i * stripeW, awningY, stripeW, 7);
      }

      // Brass station clock medallion
      ctx.fillStyle = '#f5b83d';
      ctx.beginPath();
      ctx.arc(bounds.centerX, depotY + 10, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(bounds.centerX, depotY + 10, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bounds.centerX, depotY + 10);
      ctx.lineTo(bounds.centerX, depotY + 7);
      ctx.moveTo(bounds.centerX, depotY + 10);
      ctx.lineTo(bounds.centerX + 2.5, depotY + 10);
      ctx.stroke();
    } else if (regionId === 'redrock') {
      // Elevated wooden water tower tucked just behind the adobe depot
      const wtX = bounds.right - 22;
      const wtBaseY = depotY + 12;
      ctx.strokeStyle = '#5c3420';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wtX + 3, wtBaseY);
      ctx.lineTo(wtX + 3, wtBaseY - 12);
      ctx.moveTo(wtX + 13, wtBaseY);
      ctx.lineTo(wtX + 13, wtBaseY - 12);
      ctx.stroke();
      ctx.fillStyle = '#9a5b32';
      ctx.fillRect(wtX + 1, wtBaseY - 22, 14, 11);
      ctx.fillStyle = '#5c3420';
      ctx.beginPath();
      ctx.moveTo(wtX - 1, wtBaseY - 22);
      ctx.lineTo(wtX + 8, wtBaseY - 28);
      ctx.lineTo(wtX + 17, wtBaseY - 22);
      ctx.closePath();
      ctx.fill();

      // Adobe desert depot + corrugated awning
      ctx.fillStyle = '#e7b888';
      roundRectPath(ctx, bounds.left + 4, depotY + 10, bounds.width - 8, depotH - 6, 3);
      ctx.fill();
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(bounds.left + 2, depotY + 6, bounds.width - 4, 6);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(bounds.left + 1, depotY + depotH * 0.56, bounds.width - 2, 6);
    } else if (regionId === 'alpine') {
      // Snow-topped Swiss chalet station
      ctx.fillStyle = '#7c4a2d';
      roundRectPath(ctx, bounds.left + 4, depotY + 12, bounds.width - 8, depotH - 8, 2);
      ctx.fill();
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.moveTo(bounds.left - 3, depotY + 15);
      ctx.lineTo(bounds.centerX, depotY - 6);
      ctx.lineTo(bounds.right + 3, depotY + 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f0f9ff';
      ctx.beginPath();
      ctx.moveTo(bounds.left - 3, depotY + 14);
      ctx.lineTo(bounds.centerX, depotY - 6);
      ctx.lineTo(bounds.right + 3, depotY + 14);
      ctx.lineTo(bounds.centerX, depotY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(bounds.left + 2, depotY + depotH * 0.56, bounds.width - 4, 6.5);
    } else {
      // Neo-Tokyo sleek glass & neon terminal canopy
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      roundRectPath(ctx, bounds.left + 3, depotY + 8, bounds.width - 6, depotH - 4, 6);
      ctx.fill();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Curved glowing glass roof edge
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(bounds.left + 8, depotY + 12, bounds.width - 16, 2.5);
      // Holographic departure board strip
      ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.fillRect(bounds.left + 12, depotY + 22, bounds.width - 24, 5);
    }

    // Warm lit depot windows
    const winCount = 3;
    const winGap = (bounds.width - 26) / winCount;
    for (let i = 0; i < winCount; i++) {
      ctx.fillStyle = regionId === 'neotokyo' ? '#38bdf8' : '#fef08a';
      roundRectPath(ctx, bounds.left + 14 + i * winGap, depotY + depotH * 0.72, 9, 10, 1.8);
      ctx.fill();
    }

    // Charming tiny cargo crates resting on platform deck
    ctx.fillStyle = regionId === 'neotokyo' ? '#334155' : '#b45309';
    ctx.fillRect(bounds.left + 9, topLaneY - 12, 8, 6);
    ctx.fillRect(bounds.left + 19, topLaneY - 10, 7, 4);
  }

  private paintAlpineCatenary(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const mastGap = Math.max(96, Math.round(w * 0.28));
    const topWireY = getTrackLaneY(0, h) - 36;
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.55)';
    ctx.lineWidth = 1.5;

    for (let x = 52; x < w - 40; x += mastGap) {
      ctx.beginPath();
      ctx.moveTo(x, getTrackLaneY(0, h) + 2);
      ctx.lineTo(x, topWireY - 2);
      ctx.lineTo(x + 12, topWireY);
      ctx.stroke();
    }

    // Subtle sagging overhead power wire
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, topWireY);
    for (let x = 0; x < w; x += mastGap) {
      ctx.quadraticCurveTo(x + mastGap * 0.5, topWireY + 3.5, x + mastGap, topWireY);
    }
    ctx.stroke();
  }
}
