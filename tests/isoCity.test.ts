import { describe, expect, it } from 'vitest';
import {
  CITY_BUILDINGS,
  CITY_ROUTES,
  defaultCameraTarget,
  trainTilePosition,
} from '../src/render/iso/IsoCity.ts';
import { isoProject, isoUnproject, pointOnPolyline, worldToScreen } from '../src/render/iso/IsoMath.ts';

describe('Isometric city map', () => {
  it('projects and unprojects tile coordinates', () => {
    const p = isoProject(8, 12);
    const back = isoUnproject(p.x, p.y);
    expect(back.x).toBeCloseTo(8, 5);
    expect(back.y).toBeCloseTo(12, 5);
  });

  it('places a station and factory for every track and factory', () => {
    expect(CITY_BUILDINGS.filter((b) => b.kind === 'station')).toHaveLength(16);
    expect(CITY_BUILDINGS.filter((b) => b.kind === 'factory')).toHaveLength(12);
    expect(CITY_ROUTES).toHaveLength(16);
    expect(CITY_BUILDINGS.some((b) => b.id === 'oak_t0')).toBe(true);
  });

  it('moves trains along their route from yard to station', () => {
    const start = trainTilePosition('oak_t0', 0);
    const end = trainTilePosition('oak_t0', 1);
    expect(start.x).not.toBeCloseTo(end.x, 2);
    const mid = pointOnPolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      0.5,
    );
    expect(mid.x).toBeCloseTo(5, 5);
  });

  it('centers the default camera on Oakridge', () => {
    const cam = defaultCameraTarget();
    const screen = worldToScreen(10, 32, { x: cam.x, y: cam.y, zoom: 1 }, 390, 844);
    expect(screen.x).toBeGreaterThan(0);
    expect(screen.y).toBeGreaterThan(0);
  });
});
