import type { LocoClass, RegionId, SaveStateV1 } from '../../core/types.ts';
import { REGION_MAP } from '../../data/gameData.ts';
export interface IsoTrainView {
  active: boolean;
  trackId: string;
  progress: number;
  direction: 1 | -1;
  locoClass: LocoClass;
}
import {
  CITY_BUILDINGS,
  CITY_ROUTES,
  DISTRICTS,
  MAP_H,
  MAP_W,
  buildingCenter,
  districtAt,
  getRoute,
  trainTilePosition,
  type CityBuilding,
} from './IsoCity.ts';
import { TILE_H, TILE_W, isoProject, worldToScreen, type CameraState } from './IsoMath.ts';

export interface FollowState {
  trainIndex: number | null;
  trackId: string | null;
}

export interface IsoRenderInput {
  ctx: CanvasRenderingContext2D;
  viewW: number;
  viewH: number;
  dpr: number;
  camera: CameraState;
  state: SaveStateV1;
  trains: readonly IsoTrainView[];
  worldClockSec: number;
  lowPower: boolean;
  follow: FollowState;
  selectedBuildingId: string | null;
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  zoom: number,
  fill: string,
): void {
  const hw = TILE_W * 0.5 * zoom;
  const hh = TILE_H * 0.5 * zoom;
  ctx.beginPath();
  ctx.moveTo(x, y - hh);
  ctx.lineTo(x + hw, y);
  ctx.lineTo(x, y + hh);
  ctx.lineTo(x - hw, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  zoom: number,
  wTiles: number,
  dTiles: number,
  height: number,
  wall: string,
  wallDark: string,
  roof: string,
): void {
  const hw = TILE_W * 0.5 * zoom;
  const w = wTiles * hw;
  const d = dTiles * hw;
  const h = height * zoom;
  const topY = sy - h;

  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + w, sy - w * 0.5);
  ctx.lineTo(sx + w, sy - w * 0.5 - h);
  ctx.lineTo(sx, sy - h);
  ctx.closePath();
  ctx.fillStyle = wallDark;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - d, sy - d * 0.5);
  ctx.lineTo(sx - d, sy - d * 0.5 - h);
  ctx.lineTo(sx, sy - h);
  ctx.closePath();
  ctx.fillStyle = wall;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(sx, topY);
  ctx.lineTo(sx + w, topY - w * 0.5);
  ctx.lineTo(sx + w - d, topY - w * 0.5 - d * 0.5);
  ctx.lineTo(sx - d, topY - d * 0.5);
  ctx.closePath();
  ctx.fillStyle = roof;
  ctx.fill();
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, snow: boolean): void {
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(x - 2 * zoom, y - 8 * zoom, 4 * zoom, 8 * zoom);
  ctx.beginPath();
  ctx.fillStyle = snow ? '#e2e8f0' : '#2f7d3a';
  ctx.moveTo(x, y - 22 * zoom);
  ctx.lineTo(x + 9 * zoom, y - 6 * zoom);
  ctx.lineTo(x - 9 * zoom, y - 6 * zoom);
  ctx.closePath();
  ctx.fill();
}

function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, zoom: number, hue: number): void {
  ctx.fillStyle = `hsl(${hue} 70% 48%)`;
  ctx.beginPath();
  ctx.arc(x, y - 7 * zoom, 2.4 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x - 1.6 * zoom, y - 5 * zoom, 3.2 * zoom, 5 * zoom);
}

function drawTrain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  zoom: number,
  loco: LocoClass,
  facingRight: boolean,
): void {
  const body =
    loco === 'steam' ? '#b91c1c' : loco === 'diesel' ? '#0f766e' : loco === 'electric' ? '#1d4ed8' : '#a21caf';
  const cabin = loco === 'maglev' ? '#f5d0fe' : '#f5b83d';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facingRight ? 1 : -1, 1);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 4 * zoom, 16 * zoom, 5 * zoom, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = body;
  ctx.fillRect(-14 * zoom, -10 * zoom, 26 * zoom, 10 * zoom);
  ctx.fillStyle = cabin;
  ctx.fillRect(-12 * zoom, -16 * zoom, 10 * zoom, 7 * zoom);
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(-8 * zoom, 1 * zoom, 3 * zoom, 0, Math.PI * 2);
  ctx.arc(6 * zoom, 1 * zoom, 3 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(8 * zoom, -8 * zoom, 5 * zoom, 3 * zoom);
  ctx.restore();
}

export function renderIsoCity(input: IsoRenderInput): void {
  const { ctx, viewW, viewH, camera, state, trains, worldClockSec, lowPower, follow } = input;
  const zoom = camera.zoom;

  const sky = ctx.createLinearGradient(0, 0, 0, viewH);
  sky.addColorStop(0, '#8fd0f5');
  sky.addColorStop(1, '#d7eef8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewW, viewH);

  const unlocked = new Set(state.unlockedRegions);

  for (let ty = 0; ty < MAP_H; ty++) {
    for (let tx = 0; tx < MAP_W; tx++) {
      const screen = worldToScreen(tx, ty, camera, viewW, viewH);
      if (screen.x < -40 || screen.x > viewW + 40 || screen.y < -40 || screen.y > viewH + 40) continue;
      const district = districtAt(tx, ty);
      let fill = (tx + ty) % 2 === 0 ? '#5f9a4a' : '#548c42';
      if (district) {
        const locked = !unlocked.has(district.id);
        fill = (tx + ty) % 2 === 0 ? district.ground : district.groundAlt;
        if (locked) fill = '#7b8794';
        const localX = tx - district.originX;
        const localY = ty - district.originY;
        if (localX === 9 || localY === 9) fill = locked ? '#6b7280' : district.road;
      }
      drawDiamond(ctx, screen.x, screen.y, zoom, fill);
    }
  }

  if (!lowPower) {
    for (let i = 0; i < 28; i++) {
      const tx = 2 + ((i * 7) % 42);
      const ty = 2 + ((i * 11) % 42);
      const district = districtAt(tx, ty);
      if (!district) continue;
      const screen = worldToScreen(tx + 0.4, ty + 0.3, camera, viewW, viewH);
      if (screen.x < -20 || screen.x > viewW + 20 || screen.y < -20 || screen.y > viewH + 20) continue;
      drawTree(ctx, screen.x, screen.y, zoom, district.id === 'alpine');
    }
  }

  for (const route of CITY_ROUTES) {
    const lockedRegion = !unlocked.has(route.regionId);
    const track = state.tracks[route.trackId];
    const live = !lockedRegion && track?.unlocked;
    ctx.beginPath();
    for (let i = 0; i < route.tiles.length; i++) {
      const p = worldToScreen(route.tiles[i].x, route.tiles[i].y, camera, viewW, viewH);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = live ? '#4b5563' : 'rgba(75, 85, 99, 0.35)';
    ctx.lineWidth = Math.max(2, 4.2 * zoom);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = live ? '#d6d3d1' : 'rgba(214, 211, 209, 0.3)';
    ctx.lineWidth = Math.max(1, 1.6 * zoom);
    ctx.stroke();

    if (follow.trackId === route.trackId && live) {
      ctx.strokeStyle = '#f5b83d';
      ctx.lineWidth = Math.max(2, 3 * zoom);
      ctx.setLineDash([8 * zoom, 6 * zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const drawables: Array<{ depth: number; draw: () => void }> = [];

  for (const building of CITY_BUILDINGS) {
    const center = buildingCenter(building);
    const screen = worldToScreen(center.x, center.y, camera, viewW, viewH);
    if (screen.x < -80 || screen.x > viewW + 80 || screen.y < -80 || screen.y > viewH + 80) continue;
    const depth = center.x + center.y;
    drawables.push({
      depth,
      draw: () => drawBuilding(ctx, building, screen.x, screen.y, zoom, state, input.selectedBuildingId),
    });
  }

  if (!lowPower) {
    for (let i = 0; i < 16; i++) {
      const region = DISTRICTS[i % 4];
      if (!unlocked.has(region.id)) continue;
      const t = (worldClockSec * 0.08 + i * 0.17) % 1;
      const tx = region.originX + 4 + t * 10;
      const ty = region.originY + 8 + Math.sin(worldClockSec * 0.7 + i) * 1.4;
      const screen = worldToScreen(tx, ty, camera, viewW, viewH);
      drawables.push({
        depth: tx + ty + 0.2,
        draw: () => drawPerson(ctx, screen.x, screen.y, zoom, 20 + i * 18),
      });
    }
  }

  for (let i = 0; i < trains.length; i++) {
    const tr = trains[i];
    if (!tr.active) continue;
    const tile = trainTilePosition(tr.trackId, tr.progress);
    const screen = worldToScreen(tile.x, tile.y, camera, viewW, viewH);
    if (screen.x < -40 || screen.x > viewW + 40 || screen.y < -40 || screen.y > viewH + 40) continue;
    const facingRight = tr.direction === 1;
    drawables.push({
      depth: tile.x + tile.y + 0.4,
      draw: () => {
        drawTrain(ctx, screen.x, screen.y, zoom, tr.locoClass, facingRight);
        if (follow.trainIndex === i) {
          ctx.strokeStyle = '#f5b83d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(screen.x, screen.y + 2 * zoom, 18 * zoom, 8 * zoom, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      },
    });
  }

  drawables.sort((a, b) => a.depth - b.depth);
  for (const item of drawables) item.draw();
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  building: CityBuilding,
  sx: number,
  sy: number,
  zoom: number,
  state: SaveStateV1,
  selectedId: string | null,
): void {
  const regionUnlocked = state.unlockedRegions.includes(building.regionId);
  let locked = !regionUnlocked;
  if (building.kind === 'station' && building.trackId) {
    locked = locked || !state.tracks[building.trackId]?.unlocked;
  }
  if (building.kind === 'factory' && building.factoryId) {
    locked = locked || !state.factories[building.factoryId]?.unlocked;
  }

  ctx.save();
  if (locked) ctx.globalAlpha = 0.55;
  drawIsoBox(
    ctx,
    sx,
    sy,
    zoom,
    building.w,
    building.d,
    building.h,
    building.wall,
    building.wallDark,
    building.roof,
  );

  if (building.kind === 'station') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(sx - 10 * zoom, sy - (building.h + 8) * zoom, 20 * zoom, 6 * zoom);
  }

  if (selectedId === building.id) {
    ctx.strokeStyle = '#f5b83d';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(sx - 22 * zoom, sy - (building.h + 18) * zoom, 44 * zoom, (building.h + 24) * zoom);
  }

  ctx.fillStyle = locked ? '#e2e8f0' : '#0f172a';
  ctx.font = `700 ${Math.max(9, 11 * zoom)}px sans-serif`;
  ctx.textAlign = 'center';
  const label = locked ? 'Locked' : building.name.split(' ')[0];
  ctx.fillText(label, sx, sy - (building.h + 12) * zoom);
  ctx.restore();
}

export function screenOfTrain(
  trackId: string,
  progress: number,
  camera: CameraState,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  const tile = trainTilePosition(trackId, progress);
  return worldToScreen(tile.x, tile.y, camera, viewW, viewH);
}

export function screenOfBuilding(
  building: CityBuilding,
  camera: CameraState,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  const c = buildingCenter(building);
  return worldToScreen(c.x, c.y, camera, viewW, viewH);
}

export function routeWorldPoints(trackId: string): readonly { x: number; y: number }[] {
  return getRoute(trackId)?.world ?? [];
}

export function regionAccent(regionId: RegionId): string {
  return REGION_MAP[regionId].palette.accent;
}

export { isoProject };
