/** Original isometric projection helpers for the Ironline city map. */

export const TILE_W = 56;
export const TILE_H = 28;

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export function isoProject(tileX: number, tileY: number): ScreenPoint {
  return {
    x: (tileX - tileY) * (TILE_W * 0.5),
    y: (tileX + tileY) * (TILE_H * 0.5),
  };
}

export function isoUnproject(worldX: number, worldY: number): ScreenPoint {
  const a = worldX / (TILE_W * 0.5);
  const b = worldY / (TILE_H * 0.5);
  return {
    x: (a + b) * 0.5,
    y: (b - a) * 0.5,
  };
}

export function worldToScreen(
  tileX: number,
  tileY: number,
  camera: CameraState,
  viewW: number,
  viewH: number,
): ScreenPoint {
  const p = isoProject(tileX, tileY);
  return {
    x: (p.x - camera.x) * camera.zoom + viewW * 0.5,
    y: (p.y - camera.y) * camera.zoom + viewH * 0.5,
  };
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  camera: CameraState,
  viewW: number,
  viewH: number,
): ScreenPoint {
  const worldX = (screenX - viewW * 0.5) / camera.zoom + camera.x;
  const worldY = (screenY - viewH * 0.5) / camera.zoom + camera.y;
  return isoUnproject(worldX, worldY);
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function pointOnPolyline(
  points: readonly ScreenPoint[],
  t: number,
): ScreenPoint {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y };
  const clamped = clamp(t, 0, 1);
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    const len = Math.hypot(dx, dy);
    lengths.push(len);
    total += len;
  }
  if (total <= 0) return { x: points[0].x, y: points[0].y };
  let remain = clamped * total;
  for (let i = 0; i < lengths.length; i++) {
    if (remain <= lengths[i] || i === lengths.length - 1) {
      const u = lengths[i] <= 0 ? 0 : remain / lengths[i];
      return {
        x: lerp(points[i].x, points[i + 1].x, u),
        y: lerp(points[i].y, points[i + 1].y, u),
      };
    }
    remain -= lengths[i];
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y };
}
