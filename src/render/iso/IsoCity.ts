import type { LocoClass, RegionId } from '../../core/types.ts';
import { REGIONS } from '../../data/gameData.ts';
import { isoProject, pointOnPolyline, type ScreenPoint } from './IsoMath.ts';

export type BuildingKind = 'station' | 'factory' | 'depot' | 'gate';

export interface CityBuilding {
  id: string;
  kind: BuildingKind;
  regionId: RegionId;
  trackId?: string;
  factoryId?: string;
  name: string;
  tileX: number;
  tileY: number;
  w: number;
  d: number;
  h: number;
  roof: string;
  wall: string;
  wallDark: string;
}

export interface CityRoute {
  trackId: string;
  regionId: RegionId;
  locoClass: LocoClass;
  tiles: ScreenPoint[];
  world: ScreenPoint[];
}

export interface DistrictDef {
  id: RegionId;
  name: string;
  originX: number;
  originY: number;
  ground: string;
  groundAlt: string;
  road: string;
  accent: string;
}

export const MAP_W = 46;
export const MAP_H = 46;

export const DISTRICTS: readonly DistrictDef[] = [
  {
    id: 'oakridge',
    name: 'Oakridge Valley',
    originX: 3,
    originY: 24,
    ground: '#7DB356',
    groundAlt: '#6AA046',
    road: '#8b9098',
    accent: '#c9842a',
  },
  {
    id: 'redrock',
    name: 'Redrock Canyon',
    originX: 24,
    originY: 24,
    ground: '#E2B36B',
    groundAlt: '#B9A85A',
    road: '#5E6470',
    accent: '#C2703F',
  },
  {
    id: 'alpine',
    name: 'Alpine Express',
    originX: 3,
    originY: 3,
    ground: '#EEF3F7',
    groundAlt: '#C9D8E6',
    road: '#5E6470',
    accent: '#2F6B45',
  },
  {
    id: 'neotokyo',
    name: 'Neo-Tokyo',
    originX: 24,
    originY: 3,
    ground: '#8E95A6',
    groundAlt: '#4A4F5C',
    road: '#4A4F5C',
    accent: '#2F8C86',
  },
];

const DISTRICT_MAP: Record<RegionId, DistrictDef> = {
  oakridge: DISTRICTS[0],
  redrock: DISTRICTS[1],
  alpine: DISTRICTS[2],
  neotokyo: DISTRICTS[3],
};

function roofFor(regionId: RegionId, kind: BuildingKind): { roof: string; wall: string; wallDark: string } {
  if (regionId === 'oakridge') {
    if (kind === 'factory') return { roof: '#4E5A6B', wall: '#C8643F', wallDark: '#8E3B24' };
    return { roof: '#2F8C86', wall: '#B5502F', wallDark: '#8E3B24' };
  }
  if (regionId === 'redrock') {
    if (kind === 'factory') return { roof: '#4E5A6B', wall: '#C2703F', wallDark: '#8E3B24' };
    return { roof: '#D8743F', wall: '#C8643F', wallDark: '#8E3B24' };
  }
  if (regionId === 'alpine') {
    if (kind === 'factory') return { roof: '#4E5A6B', wall: '#F3E2C0', wallDark: '#C9D8E6' };
    return { roof: '#2F8C86', wall: '#F3E2C0', wallDark: '#C9D8E6' };
  }
  if (kind === 'factory') return { roof: '#4E5A6B', wall: '#8E95A6', wallDark: '#4A4F5C' };
  return { roof: '#2F8C86', wall: '#F3E2C0', wallDark: '#4A4F5C' };
}

function arc(
  cx: number,
  cy: number,
  radius: number,
  a0: number,
  a1: number,
  steps: number,
): ScreenPoint[] {
  const pts: ScreenPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    pts.push({ x: cx + Math.cos(t) * radius, y: cy + Math.sin(t) * radius });
  }
  return pts;
}

export interface TrackRibbon {
  regionId: RegionId;
  tiles: ScreenPoint[];
}

function buildCity(): { buildings: CityBuilding[]; routes: CityRoute[]; ribbons: TrackRibbon[] } {
  const buildings: CityBuilding[] = [];
  const routes: CityRoute[] = [];
  const ribbons: TrackRibbon[] = [];

  for (const region of REGIONS) {
    const d = DISTRICT_MAP[region.id];
    const colors = roofFor(region.id, 'depot');
    const cx = d.originX + 9;
    const cy = d.originY + 9;
    const yard = { x: d.originX + 3.2, y: d.originY + 15.2 };
    buildings.push({
      id: `${region.id}_depot`,
      kind: 'depot',
      regionId: region.id,
      name: `${region.name} Yard`,
      tileX: d.originX + 2,
      tileY: d.originY + 14,
      w: 3,
      d: 2,
      h: 18,
      ...colors,
    });
    buildings.push({
      id: `${region.id}_gate`,
      kind: 'gate',
      regionId: region.id,
      name: region.name,
      tileX: d.originX + 14,
      tileY: d.originY + 3,
      w: 2,
      d: 2,
      h: 12,
      roof: d.accent,
      wall: '#F3E2C0',
      wallDark: '#C9B79A',
    });

    const loopR = region.id === 'oakridge' ? 5.6 : 4.2;
    const loop = arc(cx, cy, loopR, 0, Math.PI * 2, 36);
    ribbons.push({ regionId: region.id, tiles: loop });
    ribbons.push({
      regionId: region.id,
      tiles: [yard, { x: cx - 3.2, y: cy + 3.4 }, { x: cx - 1.2, y: cy + 4.0 }],
    });

    const stationSlots = [
      { x: cx - 2.2, y: cy - 1.8, w: region.id === 'oakridge' ? 4.4 : 3, d: region.id === 'oakridge' ? 3.4 : 2 },
      { x: d.originX + 4, y: d.originY + 4, w: 2, d: 2 },
      { x: d.originX + 13, y: d.originY + 5, w: 2, d: 2 },
      { x: d.originX + 12, y: d.originY + 13, w: 2, d: 2 },
    ];

    region.tracks.forEach((track, i) => {
      const stationColors = roofFor(region.id, 'station');
      const slot = stationSlots[i] ?? stationSlots[0];
      buildings.push({
        id: track.id,
        kind: 'station',
        regionId: region.id,
        trackId: track.id,
        name: i === 0 && region.id === 'oakridge' ? 'Ironline Central' : track.name,
        tileX: slot.x,
        tileY: slot.y,
        w: slot.w,
        d: slot.d,
        h: i === 0 ? 28 : 16,
        ...stationColors,
      });

      const station = { x: slot.x + slot.w * 0.5, y: slot.y + slot.d + 0.8 };
      const angle = Math.atan2(station.y - cy, station.x - cx);
      const join = { x: cx + Math.cos(angle) * loopR, y: cy + Math.sin(angle) * loopR };
      const tiles = [
        yard,
        { x: cx - 2.8, y: cy + loopR * 0.72 },
        ...arc(cx, cy, loopR, Math.PI * 0.15, angle > Math.PI * 0.15 ? angle : angle + Math.PI * 2, 14),
        join,
        station,
      ];
      routes.push({
        trackId: track.id,
        regionId: region.id,
        locoClass: track.locoClass,
        tiles,
        world: tiles.map((p) => isoProject(p.x, p.y)),
      });
      ribbons.push({
        regionId: region.id,
        tiles: [join, { x: (join.x + station.x) * 0.5, y: (join.y + station.y) * 0.5 }, station],
      });
    });

    region.factories.forEach((factory, i) => {
      const factoryColors = roofFor(region.id, 'factory');
      buildings.push({
        id: factory.id,
        kind: 'factory',
        regionId: region.id,
        factoryId: factory.id,
        name: factory.name,
        tileX: d.originX + 14,
        tileY: d.originY + 8 + i * 3,
        w: 2,
        d: 2,
        h: 16,
        ...factoryColors,
      });
    });
  }

  return { buildings, routes, ribbons };
}

const CITY = buildCity();

export const CITY_BUILDINGS: readonly CityBuilding[] = CITY.buildings;
export const CITY_ROUTES: readonly CityRoute[] = CITY.routes;
export const CITY_TRACK_RIBBONS: readonly TrackRibbon[] = CITY.ribbons;

const ROUTE_BY_TRACK: Record<string, CityRoute> = {};
for (const route of CITY_ROUTES) {
  ROUTE_BY_TRACK[route.trackId] = route;
}

export function getDistrict(regionId: RegionId): DistrictDef {
  return DISTRICT_MAP[regionId];
}

export function getRoute(trackId: string): CityRoute | null {
  return ROUTE_BY_TRACK[trackId] ?? null;
}

export function trainTilePosition(trackId: string, progress: number): ScreenPoint {
  const route = ROUTE_BY_TRACK[trackId];
  if (!route) return { x: 8, y: 30 };
  return pointOnPolyline(route.tiles, progress);
}

export function trainWorldPosition(trackId: string, progress: number): ScreenPoint {
  const route = ROUTE_BY_TRACK[trackId];
  if (!route) return isoProject(8, 30);
  return pointOnPolyline(route.world, progress);
}

export function buildingCenter(building: CityBuilding): ScreenPoint {
  return {
    x: building.tileX + building.w * 0.5,
    y: building.tileY + building.d * 0.5,
  };
}

export function districtAt(tileX: number, tileY: number): DistrictDef | null {
  for (const d of DISTRICTS) {
    if (tileX >= d.originX && tileX < d.originX + 19 && tileY >= d.originY && tileY < d.originY + 19) {
      return d;
    }
  }
  return null;
}

export function defaultCameraTarget(): ScreenPoint {
  const oak = CITY_BUILDINGS.find((b) => b.id === 'oak_t0');
  const c = oak ? buildingCenter(oak) : { x: 10, y: 32 };
  return isoProject(c.x, c.y);
}
