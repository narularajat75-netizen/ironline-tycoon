import { describe, expect, it, vi } from 'vitest';
import {
  SpriteAtlas,
  getBackdropPropAnchors,
  getDefaultCargoForRegion,
  getStationBounds,
  getTrackLaneScale,
  getTrackLaneY,
} from '../src/render/SpriteAtlas.ts';
import type { LocoClass, RegionId } from '../src/core/types.ts';
import type { CargoWagonType } from '../src/render/SpriteAtlas.ts';

function createMockContext() {
  const noopGrad = { addColorStop: vi.fn() };
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => noopGrad),
    createRadialGradient: vi.fn(() => noopGrad),
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

function createMockCanvasFactory() {
  const created: Array<{ width: number; height: number; ctx: CanvasRenderingContext2D }> = [];
  const createCanvas = (width: number, height: number): HTMLCanvasElement => {
    const ctx = createMockContext();
    const canvas = {
      width,
      height,
      getContext: vi.fn(() => ctx),
    } as unknown as HTMLCanvasElement;
    created.push({ width, height, ctx });
    return canvas;
  };
  return { createCanvas, created };
}

describe('SpriteAtlas coordinate contracts', () => {
  it('computes strictly increasing rail Y coordinates across lanes 0..3 and clamps out-of-range slots', () => {
    const h = 380;
    const ys = [0, 1, 2, 3].map((slot) => getTrackLaneY(slot, h));
    expect(ys[0]).toBe(190);
    expect(ys[1]).toBeGreaterThan(ys[0]);
    expect(ys[2]).toBeGreaterThan(ys[1]);
    expect(ys[3]).toBeGreaterThan(ys[2]);
    expect(ys[3]).toBeLessThan(h);
    expect(getTrackLaneY(-2, h)).toBe(ys[0]);
    expect(getTrackLaneY(9, h)).toBe(ys[3]);
  });

  it('scales track depth subtly from back to front lane', () => {
    expect(getTrackLaneScale(0)).toBeLessThan(getTrackLaneScale(1));
    expect(getTrackLaneScale(1)).toBeLessThan(getTrackLaneScale(2));
    expect(getTrackLaneScale(2)).toBeLessThan(getTrackLaneScale(3));
  });

  it('places the station depot cleanly along the right margin across viewport widths', () => {
    for (const w of [320, 390, 430, 800]) {
      const b = getStationBounds(w);
      expect(b.left).toBe(b.x);
      expect(b.right).toBe(b.left + b.width);
      expect(b.right).toBeLessThan(w);
      expect(b.left).toBeGreaterThan(w * 0.6);
      expect(b.centerX).toBeCloseTo((b.left + b.right) * 0.5, 4);
    }
  });

  it('provides region-specific animated prop anchors and 4 signal masts', () => {
    const oak = getBackdropPropAnchors('oakridge', 390, 380);
    expect(oak.windmillHub).not.toBeNull();
    expect(oak.derrickPivot).toBeNull();
    expect(oak.signalMasts).toHaveLength(4);

    const red = getBackdropPropAnchors('redrock', 390, 380);
    expect(red.derrickPivot).not.toBeNull();
    expect(red.windmillHub).toBeNull();

    const neo = getBackdropPropAnchors('neotokyo', 390, 380);
    expect(neo.beaconLights.length).toBeGreaterThanOrEqual(3);

    expect(getDefaultCargoForRegion('oakridge')).toBe('timber');
    expect(getDefaultCargoForRegion('redrock')).toBe('ore');
    expect(getDefaultCargoForRegion('alpine')).toBe('steel');
    expect(getDefaultCargoForRegion('neotokyo')).toBe('tech');
  });
});

describe('SpriteAtlas baking, caching & draw helpers', () => {
  it('bakes all 4 locomotives and 6 cargo wagons in both directions and lazy-bakes Regions 2–4', () => {
    const { createCanvas } = createMockCanvasFactory();
    const atlas = new SpriteAtlas({ maxDpr: 2, createCanvas });

    atlas.warmUp(390, 380);
    expect(atlas.getBakedRegions()).toEqual(['oakridge']);
    expect(atlas.hasBackdrop('oakridge')).toBe(true);
    expect(atlas.hasBackdrop('redrock')).toBe(false);
    expect(atlas.hasBackdrop('alpine')).toBe(false);
    expect(atlas.hasBackdrop('neotokyo')).toBe(false);

    const locos: LocoClass[] = ['steam', 'diesel', 'electric', 'maglev'];
    for (const loco of locos) {
      const right = atlas.getLocoSprite(loco, 'right');
      const left = atlas.getLocoSprite(loco, 'left');
      expect(right).not.toBeNull();
      expect(left).not.toBeNull();
      expect(right!.anchorY).toBeGreaterThan(0);
      expect(right!.canvas).not.toBe(left!.canvas);
    }

    const wagons: CargoWagonType[] = ['timber', 'grain', 'ore', 'fuel', 'steel', 'tech'];
    for (const wagon of wagons) {
      expect(atlas.getWagonSprite(wagon, 'right')).not.toBeNull();
      expect(atlas.getWagonSprite(wagon, 'left')).not.toBeNull();
    }

    // Repeat backdrop requests reuse the exact cached offscreen canvas
    const oak1 = atlas.renderBackdrop('oakridge', 390, 380);
    const oak2 = atlas.renderBackdrop('oakridge', 390, 380);
    expect(oak1).toBe(oak2);

    // Resize invalidates and creates a fresh canvas for that region
    const oakResized = atlas.renderBackdrop('oakridge', 430, 400);
    expect(oakResized).not.toBe(oak1);

    // Lazy baking regions 2–4
    const lazyRegions: RegionId[] = ['redrock', 'alpine', 'neotokyo'];
    for (const r of lazyRegions) {
      expect(atlas.hasBackdrop(r)).toBe(false);
      const canvas = atlas.renderBackdrop(r, 390, 380);
      expect(canvas).not.toBeNull();
      expect(atlas.hasBackdrop(r)).toBe(true);
    }

    expect(atlas.getMemoryEstimateBytes()).toBeGreaterThan(0);

    // Dispose cleans everything safely
    atlas.disposeRegionBackdrop('redrock');
    expect(atlas.hasBackdrop('redrock')).toBe(false);
    atlas.dispose();
    expect(atlas.getBakedRegions()).toEqual([]);
    expect(atlas.getMemoryEstimateBytes()).toBe(0);
  });

  it('executes hot-path draw helpers cleanly with one drawImage per backdrop', () => {
    const { createCanvas } = createMockCanvasFactory();
    const atlas = new SpriteAtlas({ maxDpr: 2, createCanvas });
    const mainCtx = createMockContext();

    atlas.warmUp(390, 380);
    atlas.drawBackdrop(mainCtx, 'oakridge', 390, 380);
    expect(mainCtx.drawImage).toHaveBeenCalledTimes(1);

    atlas.drawLoco(mainCtx, 'steam', 150, getTrackLaneY(0, 380), true, 0.9);
    atlas.drawWagon(mainCtx, 'timber', 80, getTrackLaneY(0, 380), true, 0.9);
    atlas.drawCloud(mainCtx, 0, 20, 18, 1.0, 0.7);
    atlas.drawWindmillBlades(mainCtx, 62, 97, 24, 0.65);
    atlas.drawSignalLight(mainCtx, 255, 172, 3.5, true, 0.8);
    atlas.drawDynamicLightingOverlay(mainCtx, 390, 380, 0.68, 'oakridge');
    atlas.drawDynamicLightingOverlay(mainCtx, 390, 380, 0.5, 'neotokyo');

    expect(mainCtx.drawImage).toHaveBeenCalledTimes(4);
  });
});
