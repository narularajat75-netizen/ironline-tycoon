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
    ground: '#7dbe62',
    groundAlt: '#6aaa52',
    road: '#8b9098',
    accent: '#c9842a',
  },
  {
    id: 'redrock',
    name: 'Redrock Canyon',
    originX: 24,
    originY: 24,
    ground: '#d08a4c',
    groundAlt: '#c0783c',
    road: '#9a7a62',
    accent: '#0f766e',
  },
  {
    id: 'alpine',
    name: 'Alpine Express',
    originX: 3,
    originY: 3,
    ground: '#d7e6ef',
    groundAlt: '#c5d7e4',
    road: '#8ea0ae',
    accent: '#2563eb',
  },
  {
    id: 'neotokyo',
    name: 'Neo-Tokyo',
    originX: 24,
    originY: 3,
    ground: '#3b3a62',
    groundAlt: '#2f2e52',
    road: '#4c4a78',
    accent: '#e879f9',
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
    if (kind === 'factory') return { roof: '#b45309', wall: '#f3e0c2', wallDark: '#d2b48c' };
    return { roof: '#b91c1c', wall: '#f6ead2', wallDark: '#d9c4a0' };
  }
  if (regionId === 'redrock') {
    if (kind === 'factory') return { roof: '#0f766e', wall: '#f0d2b0', wallDark: '#c9a27a' };
    return { roof: '#c2410c', wall: '#f4dcc0', wallDark: '#d2ae86' };
  }
  if (regionId === 'alpine') {
    if (kind === 'factory') return { roof: '#1d4ed8', wall: '#eef6fb', wallDark: '#c5d7e6' };
    return { roof: '#1e3a8a', wall: '#f4f8fb', wallDark: '#cfdcea' };
  }
  if (kind === 'factory') return { roof: '#a21caf', wall: '#ddd6fe', wallDark: '#a5b4fc' };
  return { roof: '#6d28d9', wall: '#ede9fe', wallDark: '#c4b5fd' };
}

function buildCity(): { buildings: CityBuilding[]; routes: CityRoute[] } {
  const buildings: CityBuilding[] = [];
  const routes: CityRoute[] = [];

  for (const region of REGIONS) {
    const d = DISTRICT_MAP[region.id];
    const colors = roofFor(region.id, 'depot');
    buildings.push({
      id: `${region.id}_depot`,
      kind: 'depot',
      regionId: region.id,
      name: `${region.name} Yard`,
      tileX: d.originX + 2,
      tileY: d.originY + 14,
      w: 3,
      d: 2,
      h: 28,
      ...colors,
    });
    buildings.push({
      id: `${region.id}_gate`,
      kind: 'gate',
      regionId: region.id,
      name: region.name,
      tileX: d.originX + 9,
      tileY: d.originY + 9,
      w: 2,
      d: 2,
      h: 18,
      roof: d.accent,
      wall: '#f8fafc',
      wallDark: '#cbd5e1',
    });

    region.tracks.forEach((track, i) => {
      const stationColors = roofFor(region.id, 'station');
      const tileX = d.originX + 4 + (i % 2) * 8;
      const tileY = d.originY + 3 + Math.floor(i / 2) * 7;
      buildings.push({
        id: track.id,
        kind: 'station',
        regionId: region.id,
        trackId: track.id,
        name: track.name,
        tileX,
        tileY,
        w: 3,
        d: 2,
        h: 34 + i * 2,
        ...stationColors,
      });

      const yard = { x: d.originX + 3.2, y: d.originY + 14.4 };
      const mid = { x: d.originX + 6 + (i % 2) * 3, y: d.originY + 10 - i };
      const end = { x: tileX + 1.4, y: tileY + 1.6 };
      const tiles = [yard, mid, end];
      routes.push({
        trackId: track.id,
        regionId: region.id,
        locoClass: track.locoClass,
        tiles,
        world: tiles.map((p) => isoProject(p.x, p.y)),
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
        tileX: d.originX + 13,
        tileY: d.originY + 3 + i * 5,
        w: 3,
        d: 3,
        h: 30 + i * 3,
        ...factoryColors,
      });
    });
  }

  return { buildings, routes };
}

const CITY = buildCity();

export const CITY_BUILDINGS: readonly CityBuilding[] = CITY.buildings;
export const CITY_ROUTES: readonly CityRoute[] = CITY.routes;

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
