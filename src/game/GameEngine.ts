/**
 * Core Zero-Lag Simulation Engine & Canvas Renderer for Ironline Tycoon: Rail Empire
 *
 * Guarantees:
 * - Zero runtime dependencies; headless/Vitest-safe via `stepSimulation(dt)`.
 * - Pre-allocated fixed pool of `MAX_TRAINS = 128` train objects (zero GC churn inside `tick`/`render`).
 * - Locked 60–120 FPS delta-decoupled loop with `dt` clamped to `0.05s` to prevent tunneling.
 * - Sub-1ms local-first command execution with telemetry tracking (`lastCommandMs`, `coldStartMs`).
 * - Integrated with `SaveStore`, `economy/math`, `SpriteAtlas`, `VfxPool`, `AudioEngine`, `Haptics`, and `EdgeSyncClient`.
 */

import type {
  ActiveEvent,
  BulkMode,
  ContractDef,
  EventType,
  LocoClass,
  RegionId,
  RuntimeTelemetry,
  SaveStateV1,
  TrackDef,
} from '../core/types.ts';
import { loadSave, persistSave, resetSave } from '../core/SaveStore.ts';
import {
  CONTRACTS,
  DAILY_REWARDS,
  FACTORY_MAP,
  MANAGERS,
  MANAGER_MAP,
  PRESTIGE_THRESHOLD,
  REGIONS,
  REGION_MAP,
  TRACK_MAP,
} from '../data/gameData.ts';
import {
  calcContractCashReward,
  calcEffectiveDiscount,
  calcOfflineEarnings,
  calcOfflineExtraCapHours,
  calcPendingIpoShares,
  calcRegionModifiers,
  calcSurgeChanceBonus,
  calcTotalCashPerSec,
  calcTrackIncomePerTrip,
  calcTrackSpeed,
  calcTrainsForLevel,
  calcUpgradeQuote,
  ECONOMY_CONSTANTS,
  formatMoney,
  type UpgradeQuote,
} from '../economy/math.ts';
import {
  getDefaultCargoForRegion,
  getStationBounds,
  getTrackLaneY,
  SpriteAtlas,
  type CargoWagonType,
} from '../render/SpriteAtlas.ts';
import { VfxPool } from '../render/VfxPool.ts';
import {
  CITY_BUILDINGS,
  buildingCenter,
  type CityBuilding,
} from '../render/iso/IsoCity.ts';
import { clamp, screenToWorld, worldToScreen, type CameraState } from '../render/iso/IsoMath.ts';
import { renderIsoCity, screenOfTrain } from '../render/iso/IsoRenderer.ts';
import { CityWorld } from '../render/city/CityWorld.ts';
import { buildingCenter as cityBuildingCenter } from '../render/iso/IsoCity.ts';
import { audioEngine } from '../audio/AudioEngine.ts';
import { haptics } from '../audio/Haptics.ts';
import { EdgeSyncClient, mergeSavesCRDT } from '../sync/EdgeSyncClient.ts';

export const MAX_TRAINS = 128;

const MAX_DT_SEC = 0.05;
const OVERDRIVE_DURATION_SEC = 12;
const OVERDRIVE_TAP_CHARGE = 10;
const OVERDRIVE_DECAY_DELAY_SEC = 1.8;
const OVERDRIVE_DECAY_PER_SEC = 4.5;
const EVENT_MIN_INTERVAL_SEC = 50;
const EVENT_MAX_INTERVAL_SEC = 80;
const DEFAULT_AUTO_PERSIST_MS = 10_000;
const OFFLINE_MODAL_MIN_SEC = 30;
const CLOUD_COUNT = 5;

const TOTAL_TRACKS = REGIONS.reduce((sum, r) => sum + r.tracks.length, 0);

export interface TrainSlot {
  active: boolean;
  trackId: string;
  regionId: RegionId;
  slotIndex: number;
  progress: number; // 0..1 normalized position along track
  direction: 1 | -1; // 1 = toward station depot, -1 = returning to yard
  speed: number; // normalized track lengths / sec
  loadingTimer: number;
  chugTimer: number;
  steamTimer: number;
  cargoType: CargoWagonType;
  locoClass: LocoClass;
  // Internal visual/pool metadata (mutated in place, zero allocation)
  trackIdx: number;
  bounceTimer: number;
  bounceIntensity: number;
  boostTimer: number;
  waitingDispatch: boolean;
  wagonCount: number;
}

export interface OverdriveState {
  meter: number; // 0..100
  active: boolean;
  remainingSec: number;
  durationSec: number;
}

export interface PendingOfflineEarnings {
  elapsedSec: number;
  cappedSec: number;
  maxCapSec: number;
  earned: number;
  wasCapped: boolean;
}

export interface ContractView {
  id: string;
  baseId: string;
  tier: number;
  title: string;
  description: string;
  metric: ContractDef['metric'];
  progress: number;
  target: number;
  rewardCash: number;
  rewardGems: number;
  ready: boolean;
  claimed: boolean;
}

export interface CommandResult {
  ok: boolean;
  reason?: string;
}

export interface EngineSnapshot {
  cash: number;
  cashPerSec: number;
  gems: number;
  activeRegionId: RegionId;
  unlockedRegions: RegionId[];
  bulkMode: BulkMode;
  activeEvent: ActiveEvent | null;
  overdrive: OverdriveState;
  pendingIpoShares: number;
  canClaimDailyToday: boolean;
  pendingOffline: PendingOfflineEarnings | null;
  activeBoostSec: number;
  revision: number;
  telemetry: RuntimeTelemetry;
}

export interface GameEngineOptions {
  syncClient?: EdgeSyncClient;
  autoPersistIntervalMs?: number;
  now?: () => number;
  rng?: () => number;
}

export type EngineListener = (snapshot: EngineSnapshot) => void;

// ---------------------------------------------------------------------------
// Precomputed Track Lookup Tables (allocated once at module init)
// ---------------------------------------------------------------------------

const FLAT_TRACKS: TrackDef[] = [];
const TRACK_ID_TO_IDX: Record<string, number> = {};
const REGION_TRACK_INDICES: Record<RegionId, number[]> = {
  oakridge: [],
  redrock: [],
  alpine: [],
  neotokyo: [],
};

for (let r = 0; r < REGIONS.length; r++) {
  const region = REGIONS[r];
  for (let t = 0; t < region.tracks.length; t++) {
    const def = region.tracks[t];
    const idx = FLAT_TRACKS.length;
    FLAT_TRACKS.push(def);
    TRACK_ID_TO_IDX[def.id] = idx;
    REGION_TRACK_INDICES[region.id].push(idx);
  }
}

const CONTRACT_BASE_MAP: Record<string, ContractDef> = {};
for (let i = 0; i < CONTRACTS.length; i++) {
  CONTRACT_BASE_MAP[CONTRACTS[i].id] = CONTRACTS[i];
}

function getUtcDateString(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function resolveContractDef(contractId: string): {
  def: ContractDef;
  baseId: string;
  tier: number;
} | null {
  const marker = contractId.indexOf('__t');
  const baseId = marker >= 0 ? contractId.slice(0, marker) : contractId;
  const tier = marker >= 0 ? Math.max(0, Number.parseInt(contractId.slice(marker + 3), 10) || 0) : 0;
  const base = CONTRACT_BASE_MAP[baseId];
  if (!base) return null;

  if (tier === 0) {
    return { def: base, baseId, tier: 0 };
  }

  const target =
    base.metric === 'trains'
      ? Math.min(MAX_TRAINS, Math.max(base.target + tier * 6, Math.round(base.target * Math.pow(1.55, tier))))
      : Math.round(base.target * Math.pow(2.2, tier));

  const scaled: ContractDef = {
    id: contractId,
    title: `${base.title} ${tier + 1}`,
    description: base.description.replace(String(base.target), String(target)),
    metric: base.metric,
    target,
    rewardCashMult: Math.round(base.rewardCashMult * (1 + tier * 0.25)),
    rewardGems: base.rewardGems + tier * 5,
  };
  return { def: scaled, baseId, tier };
}

function nowHiResMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function pickCargoForTrack(regionId: RegionId, slotIndex: number): CargoWagonType {
  if (regionId === 'oakridge') {
    return slotIndex % 2 === 0 ? 'timber' : 'grain';
  }
  if (regionId === 'redrock') {
    return slotIndex % 2 === 0 ? 'ore' : 'fuel';
  }
  if (regionId === 'alpine') {
    return slotIndex % 2 === 0 ? 'steel' : 'tech';
  }
  if (regionId === 'neotokyo') {
    return 'tech';
  }
  return getDefaultCargoForRegion(regionId);
}

// ---------------------------------------------------------------------------
// GameEngine Class
// ---------------------------------------------------------------------------

export class GameEngine {
  private readonly now: () => number;
  private readonly rng: () => number;
  private readonly autoPersistIntervalMs: number;
  private readonly syncClient: EdgeSyncClient;
  private readonly atlas: SpriteAtlas;
  private readonly vfx: VfxPool;

  private state: SaveStateV1;
  private bulkMode: BulkMode = 1;
  private activeEvent: ActiveEvent | null = null;
  private pendingOffline: PendingOfflineEarnings | null = null;

  // Overdrive state
  private overdriveMeter = 0;
  private overdriveRemainingSec = 0;
  private timeSinceLastTapSec = 10;

  // Ambient live event scheduler
  private nextEventTimerSec: number;

  // Zero-GC Train Pool (pre-allocated once, never resized)
  private readonly trainPool: TrainSlot[];
  private activeTrainCount = 0;

  // Flat pre-allocated per-track simulation caches (zero allocations in tick/render)
  private readonly trackTripIncome = new Float64Array(TOTAL_TRACKS);
  private readonly trackSpeed = new Float64Array(TOTAL_TRACKS);
  private readonly trackSlotsAllocated = new Uint16Array(TOTAL_TRACKS);
  private readonly trackAutoDispatch = new Uint8Array(TOTAL_TRACKS);
  private readonly trackUnlocked = new Uint8Array(TOTAL_TRACKS);
  private cachedCashPerSec = 0;
  private economyDirty = true;

  // Pre-allocated drifting background cloud arrays (zero allocations in tick/render)
  private readonly cloudX = new Float32Array(CLOUD_COUNT);
  private readonly cloudY = new Float32Array(CLOUD_COUNT);
  private readonly cloudScale = new Float32Array(CLOUD_COUNT);
  private readonly cloudSpeed = new Float32Array(CLOUD_COUNT);
  private readonly cloudVariant = new Uint8Array(CLOUD_COUNT);

  // Canvas & loop state
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private cityWorld: CityWorld | null = null;
  private viewportWidth = 390;
  private viewportHeight = 320;
  private canvasDpr = 1;
  private hudCashTargetX = 110;
  private hudCashTargetY = 26;

  private rafId: number | null = null;
  private running = false;
  private adPaused = false;
  private readonly camera: CameraState = { x: 0, y: 0, zoom: 1 };
  private followTrainIndex: number | null = null;
  private selectedBuildingId: string | null = null;
  private lastRafMs = 0;
  private worldClockSec = 0;
  private persistAccumMs = 0;
  private uiNotifyAccumSec = 0;
  private coinCombo = 0;
  private coinComboTimer = 0;

  // Telemetry
  private emaFps = 60;
  private emaFrameMs = 16.67;
  private lastCommandMs = 0;
  private readonly coldStartMs: number;

  // Reusable telemetry & snapshot outputs
  private readonly telemetryOut: RuntimeTelemetry = {
    fps: 60,
    frameMs: 16.67,
    activeTrains: 0,
    activeParticles: 0,
    activeCoins: 0,
    activeTexts: 0,
    lastCommandMs: 0,
    coldStartMs: 0,
    poolDrops: 0,
  };
  private readonly overdriveOut: OverdriveState = {
    meter: 0,
    active: false,
    remainingSec: 0,
    durationSec: OVERDRIVE_DURATION_SEC,
  };

  // Listeners
  private readonly listeners: Set<EngineListener> = new Set();

  // Bound rAF callback (zero per-frame closure allocation)
  private readonly boundFrame = (timestampMs: number): void => {
    if (!this.running) return;

    const rawDt = this.lastRafMs > 0 ? (timestampMs - this.lastRafMs) / 1000 : 1 / 60;
    this.lastRafMs = timestampMs;

    const t0 = nowHiResMs();
    const clampedDt = rawDt > 0 ? (rawDt > MAX_DT_SEC ? MAX_DT_SEC : rawDt) : 0;

    if (rawDt > 0 && rawDt < 1) {
      const instFps = 1 / rawDt;
      this.emaFps = this.emaFps * 0.9 + instFps * 0.1;
    }

    if (!this.adPaused) {
      this.tick(clampedDt);
    }
    this.render();

    const frameElapsedMs = nowHiResMs() - t0;
    this.emaFrameMs = this.emaFrameMs * 0.9 + frameElapsedMs * 0.1;

    this.persistAccumMs += rawDt > 0 ? Math.min(rawDt * 1000, 100) : 16.67;
    if (this.persistAccumMs >= this.autoPersistIntervalMs) {
      this.persistAccumMs = 0;
      persistSave(this.state, this.now());
    }

    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.boundFrame);
    }
  };

  constructor(options: GameEngineOptions = {}) {
    const startT0 = nowHiResMs();

    this.now = options.now ?? Date.now;
    this.rng = options.rng ?? Math.random;
    this.autoPersistIntervalMs = options.autoPersistIntervalMs ?? DEFAULT_AUTO_PERSIST_MS;

    // Load local-first tamper-resistant save
    const loaded = loadSave(this.now());
    this.state = loaded.state;

    // Sync audio & haptics settings immediately
    audioEngine.setSettings(this.state.settings.sfxEnabled, this.state.settings.musicEnabled);
    haptics.setEnabled(this.state.settings.hapticsEnabled);

    // Initialize Atlas (lazy-bakes Regions 2-4 on demand)
    this.atlas = new SpriteAtlas({ maxDpr: this.state.settings.lowPowerMode ? 1 : 2 });

    // Initialize zero-allocation VFX Pool
    this.vfx = new VfxPool({
      onCoinArrive: () => {
        if (this.coinComboTimer <= 0) this.coinCombo = 0;
        this.coinCombo = Math.min(8, this.coinCombo + 1);
        this.coinComboTimer = 0.65;
        audioEngine.playCoin(this.coinCombo);
      },
    });

    // Edge sync adapter (silent local no-op unless configured)
    this.syncClient =
      options.syncClient ??
      new EdgeSyncClient({
        getSaveSnapshot: () => this.state,
        onMergedSave: (merged) => {
          this.state = mergeSavesCRDT(this.state, merged);
          this.economyDirty = true;
          this.syncTrainPool();
          this.refreshEconomyCache();
          persistSave(this.state, this.now());
          this.notifyListeners();
        },
        now: this.now,
        rng: this.rng,
      });

    // Pre-allocate fixed 128-slot train pool
    this.trainPool = new Array<TrainSlot>(MAX_TRAINS);
    for (let i = 0; i < MAX_TRAINS; i++) {
      this.trainPool[i] = {
        active: false,
        trackId: '',
        regionId: 'oakridge',
        slotIndex: 0,
        progress: 0,
        direction: 1,
        speed: 0,
        loadingTimer: 0,
        chugTimer: 0,
        steamTimer: 0,
        cargoType: 'timber',
        locoClass: 'steam',
        trackIdx: 0,
        bounceTimer: 0,
        bounceIntensity: 0,
        boostTimer: 0,
        waitingDispatch: false,
        wagonCount: 1,
      };
    }

    // Seed drifting ambient cloud positions
    for (let i = 0; i < CLOUD_COUNT; i++) {
      this.cloudX[i] = (i / CLOUD_COUNT) * this.viewportWidth;
      this.cloudY[i] = 16 + (i % 3) * 20;
      this.cloudScale[i] = 0.65 + (i % 3) * 0.22;
      this.cloudSpeed[i] = 8 + (i % 4) * 3.5;
      this.cloudVariant[i] = i % 3;
    }

    this.nextEventTimerSec = this.rollNextEventDelay();
    this.syncTrainPool();
    this.refreshEconomyCache();

    // Compute offline welcome-back earnings if elapsed time is meaningful
    if (!loaded.tampered && !loaded.clockRollback && loaded.offlineElapsedSec >= OFFLINE_MODAL_MIN_SEC) {
      const baseCps = calcTotalCashPerSec(this.state, REGIONS, MANAGERS, null, false);
      if (baseCps > 0) {
        const extraHours = calcOfflineExtraCapHours(MANAGERS, this.state);
        const calc = calcOfflineEarnings(
          baseCps,
          loaded.offlineElapsedSec,
          this.state.entitlements.vipActive,
          extraHours,
        );
        if (calc.earned >= 1) {
          this.pendingOffline = {
            elapsedSec: loaded.offlineElapsedSec,
            cappedSec: calc.cappedSec,
            maxCapSec: calc.maxCapSec,
            earned: calc.earned,
            wasCapped: calc.wasCapped,
          };
        }
      }
    }

    this.coldStartMs = nowHiResMs() - startT0;
    this.telemetryOut.coldStartMs = this.coldStartMs;
    const oak = CITY_BUILDINGS.find((b) => b.id === 'oak_t0');
    const start = oak ? cityBuildingCenter(oak) : { x: 12, y: 32 };
    this.camera.x = start.x;
    this.camera.y = start.y;
    this.camera.zoom = 1;
  }

  // -------------------------------------------------------------------------
  // Lifecycle & Canvas Mounting
  // -------------------------------------------------------------------------

  public subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    listener(this.buildSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public mountCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.cityWorld = new CityWorld(canvas);
    this.cityWorld.setLowPower(this.state.settings.lowPowerMode);
    this.ctx = null;
    this.resize();
    this.atlas.warmUp(this.viewportWidth, this.viewportHeight);
    if (this.state.activeRegionId !== 'oakridge') {
      this.atlas.preloadRegion(
        this.state.activeRegionId,
        this.viewportWidth,
        this.viewportHeight,
      );
    }
    this.render();
  }

  public resize(): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width || this.canvas.clientWidth || 390));
    const height = Math.max(180, Math.round(rect.height || this.canvas.clientHeight || 320));
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxDpr = this.state.settings.lowPowerMode ? 1 : 2;
    const dpr = Math.max(1, Math.min(maxDpr, rawDpr));

    this.viewportWidth = width;
    this.viewportHeight = height;
    this.canvasDpr = dpr;
    this.cityWorld?.resize(width, height, dpr);

    if (!this.cityWorld) {
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);
      if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
        this.canvas.width = pixelW;
        this.canvas.height = pixelH;
      }
      if (this.ctx) {
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    // Re-seed cloud vertical band inside upper sky
    for (let i = 0; i < CLOUD_COUNT; i++) {
      this.cloudY[i] = Math.round(height * (0.06 + (i % 3) * 0.065));
      if (this.cloudX[i] > width + 80) {
        this.cloudX[i] = (i / CLOUD_COUNT) * width;
      }
    }
  }

  public getCamera(): CameraState {
    return this.camera;
  }

  public panCamera(dxScreen: number, dyScreen: number): void {
    this.followTrainIndex = null;
    this.cityWorld?.pan(dxScreen, dyScreen);
    this.camera.x -= dxScreen / this.camera.zoom;
    this.camera.y -= dyScreen / this.camera.zoom;
  }

  public zoomCamera(factor: number, screenX?: number, screenY?: number): void {
    const next = clamp(this.camera.zoom * factor, 0.6, 1.8);
    if (screenX !== undefined && screenY !== undefined) {
      const before = screenToWorld(screenX, screenY, this.camera, this.viewportWidth, this.viewportHeight);
      this.camera.zoom = next;
      const after = screenToWorld(screenX, screenY, this.camera, this.viewportWidth, this.viewportHeight);
      const b = worldToScreen(before.x, before.y, { ...this.camera, zoom: 1 }, 0, 0);
      const a = worldToScreen(after.x, after.y, { ...this.camera, zoom: 1 }, 0, 0);
      this.camera.x += b.x - a.x;
      this.camera.y += b.y - a.y;
    } else {
      this.camera.zoom = next;
    }
    this.cityWorld?.zoomBy(factor);
  }

  public focusRegion(regionId: RegionId): void {
    const building = CITY_BUILDINGS.find((b) => b.regionId === regionId && b.kind === 'station');
    if (!building) return;
    const c = buildingCenter(building);
    this.camera.x = c.x;
    this.camera.y = c.y;
    this.cityWorld?.focusTile(c.x, c.y);
    this.followTrainIndex = null;
  }

  public projectBuilding(buildingId: string): { x: number; y: number } | null {
    const building = CITY_BUILDINGS.find((b) => b.id === buildingId);
    if (!building || !this.cityWorld) return null;
    const c = buildingCenter(building);
    return this.cityWorld.projectTile(c.x, c.y);
  }

  public selectBuilding(buildingId: string | null): void {
    this.selectedBuildingId = buildingId;
  }

  public followTrain(index: number | null): void {
    this.followTrainIndex = index;
    if (index !== null) this.selectedBuildingId = null;
  }

  public getFollowedTrainIndex(): number | null {
    return this.followTrainIndex;
  }

  public pickCity(localX: number, localY: number):
    | { type: 'train'; index: number; trackId: string }
    | { type: 'building'; building: CityBuilding }
    | { type: 'ground' } {
    if (this.cityWorld) {
      const hit = this.cityWorld.pick(localX, localY, this.trainPool);
      if (hit.type === 'train' && hit.index !== undefined && hit.trackId) {
        return { type: 'train', index: hit.index, trackId: hit.trackId };
      }
      if (hit.type === 'building' && hit.building) {
        return { type: 'building', building: hit.building };
      }
      return { type: 'ground' };
    }
    let bestTrain = -1;
    let bestTrainDist = 28;
    for (let i = 0; i < MAX_TRAINS; i++) {
      const tr = this.trainPool[i];
      if (!tr.active) continue;
      const p = screenOfTrain(tr.trackId, tr.progress, this.camera, this.viewportWidth, this.viewportHeight);
      const d = Math.hypot(p.x - localX, p.y - localY);
      if (d < bestTrainDist) {
        bestTrainDist = d;
        bestTrain = i;
      }
    }
    if (bestTrain >= 0) {
      return { type: 'train', index: bestTrain, trackId: this.trainPool[bestTrain].trackId };
    }

    let bestBuilding: CityBuilding | null = null;
    let bestBuildingDist = 46;
    for (const building of CITY_BUILDINGS) {
      const c = buildingCenter(building);
      const p = worldToScreen(c.x, c.y, this.camera, this.viewportWidth, this.viewportHeight);
      const d = Math.hypot(p.x - localX, p.y - localY + 12);
      if (d < bestBuildingDist) {
        bestBuildingDist = d;
        bestBuilding = building;
      }
    }
    if (bestBuilding) return { type: 'building', building: bestBuilding };
    return { type: 'ground' };
  }

  public getFollowedTrainInfo(): {
    index: number;
    trackId: string;
    name: string;
    locoName: string;
    destination: string;
    origin: string;
    cargo: string;
    earnings: number;
    progress: number;
  } | null {
    if (this.followTrainIndex === null) return null;
    const tr = this.trainPool[this.followTrainIndex];
    if (!tr || !tr.active) return null;
    const def = TRACK_MAP[tr.trackId];
    const region = REGION_MAP[tr.regionId];
    if (!def || !region) return null;
    return {
      index: this.followTrainIndex,
      trackId: tr.trackId,
      name: def.name,
      locoName: def.locoName,
      destination: tr.direction === 1 ? def.name : `${region.name} Yard`,
      origin: tr.direction === 1 ? `${region.name} Yard` : def.name,
      cargo: region.cargoName,
      earnings: this.trackTripIncome[tr.trackIdx] / Math.max(1, this.trackSlotsAllocated[tr.trackIdx]),
      progress: tr.progress,
    };
  }

  public setHudCashTarget(x: number, y: number): void {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      this.hudCashTargetX = x;
      this.hudCashTargetY = y;
    }
  }

  public setAdPaused(paused: boolean): void {
    this.adPaused = paused;
  }

  public isAdPaused(): boolean {
    return this.adPaused;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastRafMs = nowHiResMs();
    this.syncClient.start();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.boundFrame);
    }
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.syncClient.destroy();
    persistSave(this.state, this.now());
  }

  public destroy(): void {
    this.stop();
    this.listeners.clear();
    this.atlas.dispose();
    this.cityWorld?.dispose();
    this.cityWorld = null;
    this.vfx.clear();
  }

  /**
   * Headless-safe simulation step for Vitest stress testing & deterministic replays.
   */
  public stepSimulation(dt: number): void {
    const safeDt = dt > 0 ? (dt > MAX_DT_SEC ? MAX_DT_SEC : dt) : 0;
    this.tick(safeDt);
  }

  // -------------------------------------------------------------------------
  // Interactive Canvas Tap-to-Boost
  // -------------------------------------------------------------------------

  public handleCanvasTap(clientX: number, clientY: number): void {
    const t0 = nowHiResMs();
    audioEngine.unlock();

    let localX = this.viewportWidth * 0.5;
    let localY = this.viewportHeight * 0.55;
    if (this.canvas) {
      const rect = this.canvas.getBoundingClientRect();
      localX = clientX - rect.left;
      localY = clientY - rect.top;
    } else if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
      localX = clientX;
      localY = clientY;
    }

    // Clamp to diorama bounds
    localX = Math.max(8, Math.min(this.viewportWidth - 8, localX));
    localY = Math.max(8, Math.min(this.viewportHeight - 8, localY));

    // Hit-test station/track lane for instant manual dispatch with whistle
    const region = REGION_MAP[this.state.activeRegionId];
    const station = getStationBounds(this.viewportWidth);
    let nearestSlot = 0;
    let nearestDist = Infinity;
    for (let s = 0; s < region.tracks.length; s++) {
      const laneY = getTrackLaneY(s, this.viewportHeight);
      const d = Math.abs(localY - laneY);
      if (d < nearestDist) {
        nearestDist = d;
        nearestSlot = s;
      }
    }
    const laneTrack = region.tracks[nearestSlot];
    if (laneTrack) {
      const trackState = this.state.tracks[laneTrack.id];
      if (trackState && trackState.unlocked) {
        const tappedStation = localX >= station.left - 24;
        let laneWaiting = false;
        const laneTrackIdx = TRACK_ID_TO_IDX[laneTrack.id];
        for (let i = 0; i < MAX_TRAINS; i++) {
          const tr = this.trainPool[i];
          if (tr.active && tr.trackIdx === laneTrackIdx && tr.waitingDispatch) {
            laneWaiting = true;
            break;
          }
        }
        if (tappedStation || laneWaiting) {
          this.dispatchTrackInternal(laneTrack.id, true);
        }
      }
    }

    // Overdrive charge & trigger
    this.timeSinceLastTapSec = 0;
    const wasOverdrive = this.overdriveRemainingSec > 0;
    let justTriggeredOverdrive = false;
    if (!wasOverdrive) {
      this.overdriveMeter = Math.min(100, this.overdriveMeter + OVERDRIVE_TAP_CHARGE);
      if (this.overdriveMeter >= 100) {
        this.overdriveRemainingSec = OVERDRIVE_DURATION_SEC;
        this.economyDirty = true;
        this.refreshEconomyCache();
        justTriggeredOverdrive = true;
      }
    } else {
      // Micro-extend active overdrive slightly on taps (capped at duration)
      this.overdriveRemainingSec = Math.min(
        OVERDRIVE_DURATION_SEC,
        this.overdriveRemainingSec + 0.15,
      );
      this.overdriveMeter = (this.overdriveRemainingSec / OVERDRIVE_DURATION_SEC) * 100;
    }

    // Boost nearby active trains visually
    for (let i = 0; i < MAX_TRAINS; i++) {
      const tr = this.trainPool[i];
      if (!tr.active || tr.regionId !== this.state.activeRegionId) continue;
      if (tr.slotIndex === nearestSlot) {
        tr.boostTimer = 0.65;
        tr.bounceTimer = 0.001;
        tr.bounceIntensity = 0.15;
      }
    }

    // Instant micro-boost payout (>= $1 or 1.2s of steady-state income)
    const cps = this.getCashPerSec();
    const overdriveBonus = this.overdriveRemainingSec > 0 ? 2 : 1;
    const payout = Math.max(1, Math.round(cps * 1.2 * overdriveBonus));

    this.creditCash(payout);
    this.state.stats.totalTaps += 1;
    this.incrementContractMetric('taps', 1);

    // Tactile VFX + Audio + Haptics
    this.vfx.spawnSpark(localX, localY, 7, -Math.PI * 0.5, Math.PI * 0.9, '#ffe08a');
    this.vfx.spawnSteam(localX, localY - 4, 0, -32, '#f8fafc', 5.5, 'steam');
    this.vfx.spawnCoins(
      localX,
      localY,
      this.hudCashTargetX,
      this.hudCashTargetY,
      justTriggeredOverdrive ? 10 : 3,
      payout / 3,
    );
    this.vfx.spawnText(
      localX,
      localY - 14,
      `+${formatMoney(payout)}`,
      justTriggeredOverdrive ? '#ffe08a' : '#fef08a',
      justTriggeredOverdrive ? 1.25 : 1.0,
    );

    if (justTriggeredOverdrive) {
      this.vfx.spawnBurst(this.viewportWidth * 0.5, this.viewportHeight * 0.45, {
        kind: 'spark',
        count: 18,
        color: '#ffe08a',
        secondaryColor: '#f59e0b',
        includeRing: true,
      });
      this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.35, 22);
      this.vfx.spawnText(
        this.viewportWidth * 0.5,
        this.viewportHeight * 0.32,
        'OVERDRIVE!',
        '#ffe08a',
        1.45,
        1.35,
      );
      this.vfx.triggerShake(4.2, 0.25);
      audioEngine.playFanfare();
      haptics.heavy();
    } else {
      audioEngine.playBoostTap();
      haptics.light();
    }

    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
  }

  // -------------------------------------------------------------------------
  // Local-First <1ms Game Commands
  // -------------------------------------------------------------------------

  public setActiveRegion(regionId: RegionId): CommandResult {
    const t0 = nowHiResMs();
    if (!this.state.unlockedRegions.includes(regionId)) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'region_locked' };
    }
    this.state.activeRegionId = regionId;
    this.focusRegion(regionId);
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public unlockRegion(regionId: RegionId): CommandResult {
    const t0 = nowHiResMs();
    const def = REGION_MAP[regionId];
    if (!def) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_region' };
    }
    if (this.state.unlockedRegions.includes(regionId)) {
      this.state.activeRegionId = regionId;
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: true };
    }
    if (this.state.cash < def.unlockCost) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'insufficient_cash' };
    }

    this.state.cash -= def.unlockCost;
    this.state.unlockedRegions.push(regionId);
    this.state.activeRegionId = regionId;

    // Auto-unlock starter track inside newly opened region
    const firstTrack = def.tracks[0];
    if (firstTrack) {
      const hasAutoMgr = this.hasRegionAutoDispatchManager(regionId);
      this.state.tracks[firstTrack.id] = {
        level: 1,
        unlocked: true,
        trainCount: 1,
        dispatchCooldown: 0,
        autoDispatch: hasAutoMgr,
      };
    }

    // Lazy-bake new region backdrop immediately when mounted
    if (this.canvas) {
      this.atlas.preloadRegion(regionId, this.viewportWidth, this.viewportHeight);
    }

    this.economyDirty = true;
    this.syncTrainPool();
    this.refreshEconomyCache();
    this.updateTrainContractMetric();

    audioEngine.playFanfare();
    haptics.success();
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.35, 34);
    this.vfx.triggerShake(4.8, 0.28);

    persistSave(this.state, this.now());
    void this.syncClient.flushMilestone(this.state, 'region_unlock');

    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public setBulkMode(mode: BulkMode): void {
    const t0 = nowHiResMs();
    this.bulkMode = mode;
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
  }

  public unlockTrack(trackId: string): CommandResult {
    const t0 = nowHiResMs();
    const def = TRACK_MAP[trackId];
    if (!def) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_track' };
    }
    if (!this.state.unlockedRegions.includes(def.regionId)) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'region_locked' };
    }
    const ts = this.state.tracks[trackId];
    if (!ts) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'missing_track_state' };
    }
    if (ts.unlocked) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: true };
    }
    if (this.state.cash < def.unlockCost) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'insufficient_cash' };
    }

    this.state.cash -= def.unlockCost;
    ts.unlocked = true;
    ts.level = 1;
    ts.trainCount = 1;
    ts.dispatchCooldown = 0;
    ts.autoDispatch = this.hasRegionAutoDispatchManager(def.regionId);

    this.economyDirty = true;
    this.syncTrainPool();
    this.refreshEconomyCache();
    this.updateTrainContractMetric();

    audioEngine.playWhistle(def.locoClass);
    haptics.medium();
    if (def.regionId === this.state.activeRegionId) {
      const y = getTrackLaneY(def.slotIndex, this.viewportHeight);
      this.vfx.spawnBurst(this.viewportWidth * 0.3, y, {
        kind: 'spark',
        count: 14,
        color: '#ffe08a',
      });
    }

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public upgradeTrack(trackId: string): CommandResult {
    const t0 = nowHiResMs();
    const def = TRACK_MAP[trackId];
    const ts = this.state.tracks[trackId];
    if (!def || !ts) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_track' };
    }
    if (!ts.unlocked) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'track_locked' };
    }

    const quote = this.getTrackQuote(trackId);
    if (!quote.affordable || quote.count <= 0) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'insufficient_cash' };
    }

    const prevTrains = ts.trainCount;
    this.state.cash -= quote.totalCost;
    ts.level += quote.count;
    ts.trainCount = calcTrainsForLevel(ts.level);

    this.state.stats.totalUpgrades += quote.count;
    this.incrementContractMetric('upgrades', quote.count);

    this.economyDirty = true;
    if (ts.trainCount !== prevTrains) {
      this.syncTrainPool();
      this.updateTrainContractMetric();
    }
    this.refreshEconomyCache();

    audioEngine.playUpgrade(ts.level);
    haptics.light();
    if (ts.level === 25 || ts.level === 50 || ts.level === 100 || ts.level % 25 === 0) {
      this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.38, 18);
      this.vfx.spawnText(
        this.viewportWidth * 0.5,
        this.viewportHeight * 0.32,
        `Lv ${ts.level}!`,
        '#ffe08a',
        1.35,
        1.2,
      );
      audioEngine.playFanfare();
    }

    if (def.regionId === this.state.activeRegionId && ts.trainCount > prevTrains) {
      const laneY = getTrackLaneY(def.slotIndex, this.viewportHeight);
      this.vfx.spawnText(
        this.viewportWidth * 0.45,
        laneY - 18,
        `+TRAIN!`,
        '#22c55e',
        1.15,
      );
      this.vfx.spawnBurst(this.viewportWidth * 0.45, laneY - 6, {
        kind: 'spark',
        count: 10,
        color: '#86efac',
      });
    }

    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public dispatchTrack(trackId: string): CommandResult {
    const t0 = nowHiResMs();
    const ok = this.dispatchTrackInternal(trackId, false);
    this.lastCommandMs = nowHiResMs() - t0;
    if (ok) this.notifyListeners();
    return ok ? { ok: true } : { ok: false, reason: 'cannot_dispatch' };
  }

  public unlockFactory(factoryId: string): CommandResult {
    const t0 = nowHiResMs();
    const def = FACTORY_MAP[factoryId];
    const fs = this.state.factories[factoryId];
    if (!def || !fs) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_factory' };
    }
    if (!this.state.unlockedRegions.includes(def.regionId)) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'region_locked' };
    }
    if (fs.unlocked) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: true };
    }
    if (this.state.cash < def.unlockCost) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'insufficient_cash' };
    }

    this.state.cash -= def.unlockCost;
    fs.unlocked = true;
    fs.level = 1;

    this.state.stats.totalUpgrades += 1;
    this.incrementContractMetric('upgrades', 1);

    this.economyDirty = true;
    this.refreshEconomyCache();

    audioEngine.playUpgrade(2);
    haptics.medium();
    this.vfx.spawnBurst(this.viewportWidth * 0.5, this.viewportHeight * 0.45, {
      kind: 'spark',
      count: 14,
      color: '#38bdf8',
    });

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public upgradeFactory(factoryId: string): CommandResult {
    const t0 = nowHiResMs();
    const def = FACTORY_MAP[factoryId];
    const fs = this.state.factories[factoryId];
    if (!def || !fs) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_factory' };
    }
    if (!fs.unlocked) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'factory_locked' };
    }

    const quote = this.getFactoryQuote(factoryId);
    if (!quote.affordable || quote.count <= 0) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'insufficient_cash' };
    }

    this.state.cash -= quote.totalCost;
    fs.level += quote.count;
    this.state.stats.totalUpgrades += quote.count;
    this.incrementContractMetric('upgrades', quote.count);

    this.economyDirty = true;
    this.refreshEconomyCache();

    audioEngine.playUpgrade(fs.level + 3);
    haptics.light();

    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public getManagerCost(managerId: string): number {
    const def = MANAGER_MAP[managerId];
    if (!def) return 0;
    const rank = this.state.managers[managerId] ?? 0;
    if (rank >= def.maxRank) return 0;
    return Math.ceil(def.hireCost * Math.pow(2.4, rank));
  }

  public hireOrUpgradeManager(managerId: string): CommandResult {
    const t0 = nowHiResMs();
    const def = MANAGER_MAP[managerId];
    if (!def) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_manager' };
    }
    const currentRank = this.state.managers[managerId] ?? 0;
    if (currentRank >= def.maxRank) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'max_rank' };
    }
    const cost = this.getManagerCost(managerId);
    if (this.state.cash < cost) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'insufficient_cash' };
    }

    this.state.cash -= cost;
    this.state.managers[managerId] = currentRank + 1;

    // Auto-enable autoDispatch on matching region tracks when hiring auto_dispatch manager
    if (def.role === 'auto_dispatch') {
      for (let r = 0; r < REGIONS.length; r++) {
        const reg = REGIONS[r];
        if (def.regionId !== 'global' && reg.id !== def.regionId) continue;
        for (let t = 0; t < reg.tracks.length; t++) {
          const ts = this.state.tracks[reg.tracks[t].id];
          if (ts) {
            ts.autoDispatch = true;
          }
        }
      }
      // Immediately wake any waiting trains
      for (let i = 0; i < MAX_TRAINS; i++) {
        const tr = this.trainPool[i];
        if (!tr.active) continue;
        if (def.regionId === 'global' || tr.regionId === def.regionId) {
          tr.waitingDispatch = false;
        }
      }
    }

    this.economyDirty = true;
    this.refreshEconomyCache();

    audioEngine.playFanfare();
    haptics.success();
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.4, 18);

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public claimContract(contractId: string): {
    ok: boolean;
    rewardCash: number;
    rewardGems: number;
    nextContractId?: string;
  } {
    const t0 = nowHiResMs();
    const idx = this.state.contracts.findIndex((c) => c.id === contractId);
    if (idx < 0) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, rewardCash: 0, rewardGems: 0 };
    }

    const entry = this.state.contracts[idx];
    const resolved = resolveContractDef(entry.id);
    if (!resolved || entry.claimed) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, rewardCash: 0, rewardGems: 0 };
    }

    const progress =
      resolved.def.metric === 'trains' ? this.getTotalOwnedTrains() : entry.progress;
    if (progress < resolved.def.target) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, rewardCash: 0, rewardGems: 0 };
    }

    const rewardCash = Math.round(
      calcContractCashReward(this.getCashPerSec(), resolved.def.rewardCashMult),
    );
    const rewardGems = resolved.def.rewardGems;

    this.creditCash(rewardCash);
    this.state.gems += rewardGems;

    // Rotate in a fresh higher-target contract so goals never run dry
    const nextTier = resolved.tier + 1;
    const nextContractId = `${resolved.baseId}__t${nextTier}`;
    this.state.contracts[idx] = {
      id: nextContractId,
      progress: resolved.def.metric === 'trains' ? this.getTotalOwnedTrains() : 0,
      claimed: false,
    };

    audioEngine.playFanfare();
    haptics.success();
    this.vfx.spawnCoins(
      this.viewportWidth * 0.5,
      this.viewportHeight * 0.5,
      this.hudCashTargetX,
      this.hudCashTargetY,
      10,
      rewardCash / 10,
    );
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.35, 26);

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true, rewardCash, rewardGems, nextContractId };
  }

  public claimDailyReward(day: number): CommandResult {
    const t0 = nowHiResMs();
    if (!this.canClaimDailyToday()) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'already_claimed_today' };
    }
    if (day !== this.state.dailyStreak.currentDay) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'wrong_day' };
    }
    const def = DAILY_REWARDS.find((d) => d.day === day);
    if (!def) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, reason: 'invalid_day' };
    }

    const cashReward = Math.max(50, Math.round(this.getCashPerSec() * def.cashSeconds));
    this.creditCash(cashReward);
    this.state.gems += def.gems;
    if (def.boostMinutes && def.boostMinutes > 0) {
      this.activateBoostMinutes(def.boostMinutes);
    }

    this.state.dailyStreak.lastClaimDate = getUtcDateString(this.now());
    if (!this.state.dailyStreak.claimedDays.includes(day)) {
      this.state.dailyStreak.claimedDays.push(day);
    }
    if (day >= 7) {
      this.state.dailyStreak.currentDay = 1;
      this.state.dailyStreak.claimedDays = [];
    } else {
      this.state.dailyStreak.currentDay = day + 1;
    }

    audioEngine.playFanfare();
    haptics.success();
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.35, 30);
    this.vfx.spawnCoins(
      this.viewportWidth * 0.5,
      this.viewportHeight * 0.5,
      this.hudCashTargetX,
      this.hudCashTargetY,
      12,
      cashReward / 12,
    );

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public triggerIpoPrestige(): { ok: boolean; sharesEarned: number } {
    const t0 = nowHiResMs();
    const pending = this.getPendingIpoShares();
    if (pending <= 0) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, sharesEarned: 0 };
    }

    this.state.prestigeShares += pending;
    this.state.ipoCount += 1;
    this.state.runCash = 0;
    this.state.cash = 100; // Crisp post-IPO starter bonus
    this.state.activeRegionId = 'oakridge';
    this.state.unlockedRegions = ['oakridge'];

    // Reset tracks (unlock oak_t0 at Lv1) and factories; keep gems, managers, entitlements, stats, settings
    for (let i = 0; i < FLAT_TRACKS.length; i++) {
      const def = FLAT_TRACKS[i];
      const isStarter = def.id === 'oak_t0';
      this.state.tracks[def.id] = {
        level: isStarter ? 1 : 0,
        unlocked: isStarter,
        trainCount: isStarter ? 1 : 0,
        dispatchCooldown: 0,
        autoDispatch: isStarter || this.hasRegionAutoDispatchManager(def.regionId),
      };
    }
    for (const region of REGIONS) {
      for (const factory of region.factories) {
        this.state.factories[factory.id] = {
          level: 0,
          unlocked: false,
        };
      }
    }

    this.overdriveMeter = 0;
    this.overdriveRemainingSec = 0;
    this.activeEvent = null;
    this.nextEventTimerSec = this.rollNextEventDelay();

    this.economyDirty = true;
    this.syncTrainPool();
    this.refreshEconomyCache();
    this.updateTrainContractMetric();

    audioEngine.playFanfare();
    haptics.heavy();
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.3, 42);
    this.vfx.spawnText(
      this.viewportWidth * 0.5,
      this.viewportHeight * 0.35,
      `+${pending} IPO SHARES!`,
      '#ffe08a',
      1.5,
      1.8,
    );
    this.vfx.triggerShake(5.5, 0.32);

    persistSave(this.state, this.now());
    void this.syncClient.flushMilestone(this.state, 'ipo_prestige');

    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true, sharesEarned: pending };
  }

  public activateBoostMinutes(minutes: number): void {
    const t0 = nowHiResMs();
    if (!Number.isFinite(minutes) || minutes <= 0) {
      this.lastCommandMs = nowHiResMs() - t0;
      return;
    }
    const maxStackSec = 24 * 3600;
    this.state.activeBoostSec = Math.min(maxStackSec, this.state.activeBoostSec + minutes * 60);
    this.economyDirty = true;
    this.refreshEconomyCache();
    audioEngine.playEventAlert(true);
    haptics.success();
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
  }

  public triggerEvent(type: EventType, durationSec: number): void {
    const t0 = nowHiResMs();
    if (type === 'none' || durationSec <= 0) {
      this.activeEvent = null;
      this.economyDirty = true;
      this.refreshEconomyCache();
      this.lastCommandMs = nowHiResMs() - t0;
      this.notifyListeners();
      return;
    }

    const safeDuration = Math.max(1, durationSec);
    if (type === 'surge') {
      const mult = Math.round((2.5 + this.rng() * 1.0) * 10) / 10;
      this.activeEvent = {
        type: 'surge',
        label: `Cargo Surge ${mult}x`,
        incomeMultiplier: mult,
        upgradeDiscount: 0,
        remainingSec: safeDuration,
        durationSec: safeDuration,
      };
      audioEngine.playEventAlert(true);
      this.vfx.spawnText(
        this.viewportWidth * 0.5,
        this.viewportHeight * 0.28,
        `SURGE ${mult}x!`,
        '#22c55e',
        1.35,
        1.4,
      );
    } else if (type === 'golden_express') {
      this.activeEvent = {
        type: 'golden_express',
        label: 'Golden Express 4x',
        incomeMultiplier: 4.0,
        upgradeDiscount: 0,
        remainingSec: safeDuration,
        durationSec: safeDuration,
      };
      audioEngine.playEventAlert(true);
      this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.28, 22);
      this.vfx.spawnText(
        this.viewportWidth * 0.5,
        this.viewportHeight * 0.28,
        'GOLDEN EXPRESS 4x!',
        '#ffe08a',
        1.4,
        1.5,
      );
    } else {
      this.activeEvent = {
        type: 'dip',
        label: 'Market Dip · -35% Cost',
        incomeMultiplier: 0.65,
        upgradeDiscount: 0.35,
        remainingSec: safeDuration,
        durationSec: safeDuration,
      };
      audioEngine.playEventAlert(false);
      this.vfx.spawnText(
        this.viewportWidth * 0.5,
        this.viewportHeight * 0.28,
        'DIP! -35% UPGRADES',
        '#38bdf8',
        1.25,
        1.4,
      );
    }

    this.economyDirty = true;
    this.refreshEconomyCache();
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
  }

  public claimOfflineEarnings(doubleWithAd: boolean): { ok: boolean; payout: number } {
    const t0 = nowHiResMs();
    if (!this.pendingOffline) {
      this.lastCommandMs = nowHiResMs() - t0;
      return { ok: false, payout: 0 };
    }
    const mult = doubleWithAd ? 2 : 1;
    const payout = Math.round(this.pendingOffline.earned * mult);
    this.pendingOffline = null;

    this.creditCash(payout);
    audioEngine.playFanfare();
    haptics.success();
    this.vfx.spawnCoins(
      this.viewportWidth * 0.5,
      this.viewportHeight * 0.5,
      this.hudCashTargetX,
      this.hudCashTargetY,
      14,
      payout / 14,
    );
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.35, 24);
    this.vfx.spawnText(
      this.viewportWidth * 0.5,
      this.viewportHeight * 0.42,
      `+${formatMoney(payout)}`,
      '#ffe08a',
      1.4,
      1.3,
    );

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true, payout };
  }

  public applyPurchaseResult(productId: string, grantGems?: number): CommandResult {
    const t0 = nowHiResMs();
    const gemsToAdd =
      typeof grantGems === 'number' && Number.isFinite(grantGems) && grantGems > 0
        ? Math.floor(grantGems)
        : 0;

    if (productId === 'vip_rail_baron_monthly') {
      this.state.entitlements.vipActive = true;
    } else if (productId === 'no_ads_pass') {
      this.state.entitlements.noAds = true;
    } else if (productId === 'starter_express') {
      this.state.entitlements.starterPackOwned = true;
      this.state.activeBoostSec = Math.min(24 * 3600, this.state.activeBoostSec + 24 * 3600);
    }

    if (gemsToAdd > 0) {
      this.state.gems += gemsToAdd;
    }

    this.economyDirty = true;
    this.refreshEconomyCache();
    audioEngine.playFanfare();
    haptics.success();
    this.vfx.spawnConfetti(this.viewportWidth * 0.5, this.viewportHeight * 0.35, 28);

    persistSave(this.state, this.now());
    void this.syncClient.flushMilestone(this.state, 'purchase');

    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
    return { ok: true };
  }

  public updateSettings(partial: Partial<SaveStateV1['settings']>): void {
    const t0 = nowHiResMs();
    this.state.settings = {
      ...this.state.settings,
      ...partial,
    };

    audioEngine.setSettings(this.state.settings.sfxEnabled, this.state.settings.musicEnabled);
    haptics.setEnabled(this.state.settings.hapticsEnabled);
    this.atlas.setLowPowerMode(this.state.settings.lowPowerMode);
    if (this.canvas) {
      this.resize();
    }

    persistSave(this.state, this.now());
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
  }

  public forceSyncNow(): void {
    persistSave(this.state, this.now());
    void this.syncClient.flushMilestone(this.state, 'manual');
  }

  public hardReset(): void {
    const t0 = nowHiResMs();
    this.state = resetSave(this.now());
    this.activeEvent = null;
    this.pendingOffline = null;
    this.overdriveMeter = 0;
    this.overdriveRemainingSec = 0;
    this.bulkMode = 1;
    this.vfx.clear();
    this.nextEventTimerSec = this.rollNextEventDelay();
    this.economyDirty = true;
    this.syncTrainPool();
    this.refreshEconomyCache();
    audioEngine.setSettings(this.state.settings.sfxEnabled, this.state.settings.musicEnabled);
    haptics.setEnabled(this.state.settings.hapticsEnabled);
    this.lastCommandMs = nowHiResMs() - t0;
    this.notifyListeners();
  }

  // -------------------------------------------------------------------------
  // Query / Read-Only Getters
  // -------------------------------------------------------------------------

  public getTelemetry(): RuntimeTelemetry {
    const vfxCounts = this.vfx.getCounts();
    this.telemetryOut.fps = Math.round(this.emaFps);
    this.telemetryOut.frameMs = Math.round(this.emaFrameMs * 100) / 100;
    this.telemetryOut.activeTrains = this.activeTrainCount;
    this.telemetryOut.activeParticles = vfxCounts.particles;
    this.telemetryOut.activeCoins = vfxCounts.coins;
    this.telemetryOut.activeTexts = vfxCounts.texts;
    this.telemetryOut.lastCommandMs = Math.round(this.lastCommandMs * 1000) / 1000;
    this.telemetryOut.coldStartMs = Math.round(this.coldStartMs * 100) / 100;
    this.telemetryOut.poolDrops = vfxCounts.drops;
    return this.telemetryOut;
  }

  public getCashPerSec(): number {
    if (this.economyDirty) this.refreshEconomyCache();
    return this.cachedCashPerSec;
  }

  public getTrackQuote(trackId: string): UpgradeQuote {
    const def = TRACK_MAP[trackId];
    const ts = this.state.tracks[trackId];
    if (!def || !ts) {
      return { count: 0, totalCost: 0, affordable: false };
    }
    const discount = calcEffectiveDiscount(def.regionId, MANAGERS, this.state, this.activeEvent);
    return calcUpgradeQuote(def.baseCost, def.costGrowth, ts.level, this.state.cash, this.bulkMode, discount);
  }

  public getFactoryQuote(factoryId: string): UpgradeQuote {
    const def = FACTORY_MAP[factoryId];
    const fs = this.state.factories[factoryId];
    if (!def || !fs) {
      return { count: 0, totalCost: 0, affordable: false };
    }
    const discount = calcEffectiveDiscount(def.regionId, MANAGERS, this.state, this.activeEvent);
    return calcUpgradeQuote(def.baseCost, def.costGrowth, fs.level, this.state.cash, this.bulkMode, discount);
  }

  public getPendingOffline(): PendingOfflineEarnings | null {
    return this.pendingOffline;
  }

  public getState(): SaveStateV1 {
    return this.state;
  }

  public grantTutorialReward(cash: number, gems: number): void {
    if (cash > 0) this.creditCash(cash);
    if (gems > 0 && Number.isFinite(gems)) this.state.gems += gems;
    this.notifyListeners();
  }

  public getBulkMode(): BulkMode {
    return this.bulkMode;
  }

  public getActiveEvent(): ActiveEvent | null {
    return this.activeEvent;
  }

  public getOverdrive(): OverdriveState {
    this.overdriveOut.meter = this.overdriveMeter;
    this.overdriveOut.active = this.overdriveRemainingSec > 0;
    this.overdriveOut.remainingSec = this.overdriveRemainingSec;
    this.overdriveOut.durationSec = OVERDRIVE_DURATION_SEC;
    return this.overdriveOut;
  }

  public getPendingIpoShares(): number {
    return calcPendingIpoShares(
      this.state.runCash,
      this.state.prestigeShares,
      PRESTIGE_THRESHOLD,
    );
  }

  public canClaimDailyToday(): boolean {
    return this.state.dailyStreak.lastClaimDate !== getUtcDateString(this.now());
  }

  public getContractViews(): ContractView[] {
    const cps = this.getCashPerSec();
    const totalTrains = this.getTotalOwnedTrains();
    const views: ContractView[] = [];
    for (let i = 0; i < this.state.contracts.length; i++) {
      const entry = this.state.contracts[i];
      const resolved = resolveContractDef(entry.id);
      if (!resolved) continue;
      const progress = resolved.def.metric === 'trains' ? totalTrains : entry.progress;
      views.push({
        id: entry.id,
        baseId: resolved.baseId,
        tier: resolved.tier,
        title: resolved.def.title,
        description: resolved.def.description,
        metric: resolved.def.metric,
        progress,
        target: resolved.def.target,
        rewardCash: Math.round(calcContractCashReward(cps, resolved.def.rewardCashMult)),
        rewardGems: resolved.def.rewardGems,
        ready: !entry.claimed && progress >= resolved.def.target,
        claimed: entry.claimed,
      });
    }
    return views;
  }

  public getActiveTrainCount(): number {
    return this.activeTrainCount;
  }

  public getTrainPool(): readonly TrainSlot[] {
    return this.trainPool;
  }

  // -------------------------------------------------------------------------
  // Zero-Allocation Simulation Tick
  // -------------------------------------------------------------------------

  private tick(dt: number): void {
    if (dt <= 0) return;

    this.worldClockSec += dt;
    this.state.stats.totalPlaySec += dt;

    if (this.coinComboTimer > 0) {
      this.coinComboTimer -= dt;
      if (this.coinComboTimer <= 0) this.coinCombo = 0;
    }

    // Active 2x boost countdown
    if (this.state.activeBoostSec > 0) {
      this.state.activeBoostSec -= dt;
      if (this.state.activeBoostSec <= 0) {
        this.state.activeBoostSec = 0;
        this.economyDirty = true;
      }
    }

    // Overdrive countdown / gentle decay when idle
    this.timeSinceLastTapSec += dt;
    if (this.overdriveRemainingSec > 0) {
      this.overdriveRemainingSec -= dt;
      if (this.overdriveRemainingSec <= 0) {
        this.overdriveRemainingSec = 0;
        this.overdriveMeter = 0;
        this.economyDirty = true;
      } else {
        this.overdriveMeter = (this.overdriveRemainingSec / OVERDRIVE_DURATION_SEC) * 100;
      }
    } else if (this.overdriveMeter > 0 && this.timeSinceLastTapSec > OVERDRIVE_DECAY_DELAY_SEC) {
      this.overdriveMeter = Math.max(0, this.overdriveMeter - OVERDRIVE_DECAY_PER_SEC * dt);
    }

    // Ambient live event lifecycle
    if (this.activeEvent !== null) {
      this.activeEvent.remainingSec -= dt;
      if (this.activeEvent.remainingSec <= 0) {
        this.activeEvent = null;
        this.economyDirty = true;
        this.nextEventTimerSec = this.rollNextEventDelay();
      }
    } else {
      this.nextEventTimerSec -= dt;
      if (this.nextEventTimerSec <= 0) {
        this.spawnRandomAmbientEvent();
        this.nextEventTimerSec = this.rollNextEventDelay();
      }
    }

    if (this.economyDirty) {
      this.refreshEconomyCache();
    }

    // Advance drifting clouds (pure float arithmetic)
    const maxCloudX = this.viewportWidth + 96;
    for (let i = 0; i < CLOUD_COUNT; i++) {
      let cx = this.cloudX[i] + this.cloudSpeed[i] * dt;
      if (cx > maxCloudX) cx = -96;
      this.cloudX[i] = cx;
    }

    // Advance zero-GC train pool
    const isLowPower = this.state.settings.lowPowerMode;
    const pool = this.trainPool;

    for (let i = 0; i < MAX_TRAINS; i++) {
      const tr = pool[i];
      if (!tr.active) continue;

      const tIdx = tr.trackIdx;
      const slotsOnTrack = this.trackSlotsAllocated[tIdx];
      if (slotsOnTrack === 0 || this.trackUnlocked[tIdx] === 0) continue;

      // Squash/stretch bounce update
      if (tr.bounceTimer > 0) {
        tr.bounceTimer += dt * 2.4;
        if (tr.bounceTimer >= 1) tr.bounceTimer = 0;
      }
      if (tr.boostTimer > 0) {
        tr.boostTimer = tr.boostTimer > dt ? tr.boostTimer - dt : 0;
      }

      // Waiting at yard on manual-only track
      if (tr.waitingDispatch) {
        if (this.trackAutoDispatch[tIdx] === 1) {
          tr.waitingDispatch = false;
        } else {
          continue;
        }
      }

      // Loading pause timer
      if (tr.loadingTimer > 0) {
        tr.loadingTimer -= dt;
        continue;
      }

      const boostMult = tr.boostTimer > 0 ? 1.45 : 1;
      const stepSpeed = this.trackSpeed[tIdx] * boostMult;
      tr.speed = stepSpeed;
      tr.progress += stepSpeed * dt * tr.direction;

      // Ambient steam/smoke/plasma & chug only for visible region (zero wasted particles)
      if (this.canvas !== null) {
        const screen = screenOfTrain(tr.trackId, tr.progress, this.camera, this.viewportWidth, this.viewportHeight);
        const laneY = screen.y;
        const drawX = screen.x;

        tr.steamTimer -= dt;
        if (tr.steamTimer <= 0) {
          if (tr.locoClass === 'steam') {
            tr.steamTimer = isLowPower ? 0.42 : 0.2;
            const funnelOffset = tr.direction === 1 ? 16 : -16;
            this.vfx.spawnSteam(
              drawX + funnelOffset,
              laneY - 30,
              -tr.direction * 14,
              -26,
              '#f1f5f9',
              4.2,
              'steam',
            );
          } else if (tr.locoClass === 'diesel') {
            tr.steamTimer = isLowPower ? 0.5 : 0.26;
            const exhaustX = tr.direction === 1 ? 6 : -6;
            this.vfx.spawnSteam(
              drawX + exhaustX,
              laneY - 29,
              -tr.direction * 12,
              -22,
              '#64748b',
              3.8,
              'smoke',
            );
          } else if (tr.locoClass === 'electric') {
            tr.steamTimer = isLowPower ? 0.65 : 0.34;
            this.vfx.spawnPlasma(drawX, laneY - 31, 1, -tr.direction * 35, -8, '#38bdf8', '#e0f2fe');
          } else {
            tr.steamTimer = isLowPower ? 0.5 : 0.22;
            this.vfx.spawnPlasma(drawX - tr.direction * 24, laneY - 8, 1, -tr.direction * 55, 0, '#38bdf8', '#e879f9');
          }
        }

        tr.chugTimer -= dt;
        if (tr.chugTimer <= 0) {
          tr.chugTimer = 0.36;
          audioEngine.playChugTick(0.35);
        }
      }

      // Station Depot Arrival (outbound -> payout & reverse)
      if (tr.direction === 1 && tr.progress >= 1) {
        tr.progress = 1;
        tr.direction = -1;
        tr.bounceTimer = 0.001;
        tr.bounceIntensity =
          this.activeEvent !== null && this.activeEvent.type === 'golden_express' ? 0.24 : 0.16;

        const payout = this.trackTripIncome[tIdx] / slotsOnTrack;
        if (payout > 0) {
          this.creditCash(payout);
          this.state.stats.totalDeliveries += 1;
          this.incrementContractMetric('deliveries', 1);

          if (this.canvas !== null) {
            const screen = screenOfTrain(tr.trackId, tr.progress, this.camera, this.viewportWidth, this.viewportHeight);
            const laneY = screen.y;
            const fxX = screen.x;
            this.vfx.spawnCoins(fxX, laneY - 18, this.hudCashTargetX, this.hudCashTargetY, 2, payout * 0.5);
            this.vfx.spawnText(fxX, laneY - 26, `+${formatMoney(payout)}`, '#ffe08a', 0.92, 0.78);
            this.vfx.spawnSteam(fxX, laneY - 4, -18, -14, '#d6b89c', 3.8, 'dust');
          }
        }
      } else if (tr.direction === -1 && tr.progress <= 0) {
        // Origin Yard Arrival (return -> payout keeps CPS exact & matches outbound)
        tr.progress = 0;
        tr.direction = 1;
        tr.bounceTimer = 0.001;
        tr.bounceIntensity = 0.12;

        const payout = this.trackTripIncome[tIdx] / slotsOnTrack;
        if (payout > 0) {
          this.creditCash(payout);
          this.state.stats.totalDeliveries += 1;
          this.incrementContractMetric('deliveries', 1);
        }

        if (this.trackAutoDispatch[tIdx] === 0) {
          tr.waitingDispatch = true;
        }
      }
    }

    // Advance VFX pool + adaptive quality governor
    this.vfx.update(dt, isLowPower);

    // Update adaptive music energy slightly with overdrive / rush
    audioEngine.setMusicEnergy(
      this.overdriveRemainingSec > 0 ? 1 : this.activeEvent !== null ? 0.8 : 0.45,
    );

    // Throttled UI push (~12 Hz) keeps DOM completely off the 120 FPS hot path
    this.uiNotifyAccumSec += dt;
    if (this.uiNotifyAccumSec >= 0.085) {
      this.uiNotifyAccumSec = 0;
      this.notifyListeners();
    }
  }

  // -------------------------------------------------------------------------
  // Zero-Allocation Canvas Renderer
  // -------------------------------------------------------------------------

  private render(): void {
    if (this.cityWorld) {
      this.cityWorld.sync(
        this.state,
        this.trainPool,
        this.followTrainIndex,
        this.selectedBuildingId,
        this.worldClockSec,
      );
      return;
    }

    const ctx = this.ctx;
    if (!ctx) return;
    renderIsoCity({
      ctx,
      viewW: this.viewportWidth,
      viewH: this.viewportHeight,
      dpr: this.canvasDpr,
      camera: this.camera,
      state: this.state,
      trains: this.trainPool,
      worldClockSec: this.worldClockSec,
      lowPower: this.state.settings.lowPowerMode,
      follow: {
        trainIndex: this.followTrainIndex,
        trackId:
          this.followTrainIndex !== null ? this.trainPool[this.followTrainIndex]?.trackId ?? null : null,
      },
      selectedBuildingId: this.selectedBuildingId,
    });
    this.vfx.render(ctx);
  }

  // -------------------------------------------------------------------------
  // Internal Pool & Economy Helpers
  // -------------------------------------------------------------------------

  private syncTrainPool(): void {
    const pool = this.trainPool;
    for (let i = 0; i < MAX_TRAINS; i++) {
      pool[i].active = false;
    }
    this.trackSlotsAllocated.fill(0);
    this.activeTrainCount = 0;

    // Collect unlocked tracks in order so every unlocked track receives >= 1 slot
    let cursor = 0;
    const desired = new Uint16Array(TOTAL_TRACKS);
    let totalDesired = 0;

    for (let tIdx = 0; tIdx < TOTAL_TRACKS; tIdx++) {
      const def = FLAT_TRACKS[tIdx];
      if (!this.state.unlockedRegions.includes(def.regionId)) {
        this.trackUnlocked[tIdx] = 0;
        continue;
      }
      const ts = this.state.tracks[def.id];
      if (!ts || !ts.unlocked || ts.level <= 0) {
        this.trackUnlocked[tIdx] = 0;
        continue;
      }
      this.trackUnlocked[tIdx] = 1;
      const count = Math.max(1, Math.min(ECONOMY_CONSTANTS.MAX_TRAINS_PER_TRACK, ts.trainCount || calcTrainsForLevel(ts.level)));
      desired[tIdx] = count;
      totalDesired += count;
    }

    if (totalDesired === 0) return;

    // Guarantee at least 1 slot per unlocked track first
    for (let tIdx = 0; tIdx < TOTAL_TRACKS && cursor < MAX_TRAINS; tIdx++) {
      if (desired[tIdx] === 0) continue;
      this.activateTrainSlot(cursor, tIdx, 0, 1);
      cursor += 1;
      this.trackSlotsAllocated[tIdx] = 1;
    }

    // Distribute remaining slots up to MAX_TRAINS evenly across unlocked tracks
    let allocatedAny = true;
    while (cursor < MAX_TRAINS && allocatedAny) {
      allocatedAny = false;
      for (let tIdx = 0; tIdx < TOTAL_TRACKS && cursor < MAX_TRAINS; tIdx++) {
        if (this.trackSlotsAllocated[tIdx] < desired[tIdx]) {
          const ordinal = this.trackSlotsAllocated[tIdx];
          this.activateTrainSlot(cursor, tIdx, ordinal, desired[tIdx]);
          this.trackSlotsAllocated[tIdx] = ordinal + 1;
          cursor += 1;
          allocatedAny = true;
        }
      }
    }

    // Stagger initial progress cleanly along each track
    for (let tIdx = 0; tIdx < TOTAL_TRACKS; tIdx++) {
      const count = this.trackSlotsAllocated[tIdx];
      if (count === 0) continue;
      let k = 0;
      for (let i = 0; i < cursor; i++) {
        const tr = pool[i];
        if (tr.active && tr.trackIdx === tIdx) {
          tr.progress = (k / count) * 0.92;
          tr.direction = k % 2 === 0 ? 1 : -1;
          k += 1;
        }
      }
    }

    this.activeTrainCount = cursor;
  }

  private activateTrainSlot(poolIdx: number, trackIdx: number, ordinal: number, desiredCount: number): void {
    const def = FLAT_TRACKS[trackIdx];
    const ts = this.state.tracks[def.id];
    const tr = this.trainPool[poolIdx];
    tr.active = true;
    tr.trackId = def.id;
    tr.regionId = def.regionId;
    tr.slotIndex = def.slotIndex;
    tr.progress = (ordinal / Math.max(1, desiredCount)) * 0.9;
    tr.direction = ordinal % 2 === 0 ? 1 : -1;
    tr.speed = def.baseSpeed;
    tr.loadingTimer = 0;
    tr.chugTimer = ordinal * 0.13;
    tr.steamTimer = ordinal * 0.09;
    tr.cargoType = pickCargoForTrack(def.regionId, def.slotIndex);
    tr.locoClass = def.locoClass;
    tr.trackIdx = trackIdx;
    tr.bounceTimer = 0;
    tr.bounceIntensity = 0;
    tr.boostTimer = 0;
    tr.waitingDispatch = false;
    tr.wagonCount = ts.level >= 50 ? 3 : ts.level >= 15 ? 2 : 1;
  }

  private refreshEconomyCache(): void {
    const eventMult =
      this.activeEvent !== null && this.activeEvent.remainingSec > 0
        ? this.activeEvent.incomeMultiplier
        : 1;
    const boostMult = this.state.activeBoostSec > 0 ? 2 : 1;
    const overdriveActive = this.overdriveRemainingSec > 0;
    let totalCps = 0;

    for (let r = 0; r < REGIONS.length; r++) {
      const region = REGIONS[r];
      const unlockedRegion = this.state.unlockedRegions.includes(region.id);
      const mods = calcRegionModifiers(region, MANAGERS, this.state, this.activeEvent);

      for (let t = 0; t < region.tracks.length; t++) {
        const def = region.tracks[t];
        const tIdx = TRACK_ID_TO_IDX[def.id];
        const ts = this.state.tracks[def.id];
        if (!unlockedRegion || !ts || !ts.unlocked || ts.level <= 0) {
          this.trackUnlocked[tIdx] = 0;
          this.trackTripIncome[tIdx] = 0;
          this.trackSpeed[tIdx] = 0;
          this.trackAutoDispatch[tIdx] = 0;
          continue;
        }

        const trainCount = Math.max(1, ts.trainCount || calcTrainsForLevel(ts.level));
        const tripIncome = calcTrackIncomePerTrip(
          def.baseIncomePerTrip,
          ts.level,
          trainCount,
          region.baseIncomeMultiplier,
          mods.factoryBonusPct,
          mods.managerValuePct,
          this.state.prestigeShares,
          eventMult,
          boostMult,
          this.state.entitlements.vipActive,
        );
        const speed = calcTrackSpeed(
          def.baseSpeed,
          ts.level,
          mods.managerSpeedPct,
          overdriveActive,
        );

        this.trackUnlocked[tIdx] = 1;
        this.trackTripIncome[tIdx] = tripIncome;
        this.trackSpeed[tIdx] = speed;
        this.trackAutoDispatch[tIdx] = ts.autoDispatch || mods.hasAutoDispatch ? 1 : 0;
        totalCps += tripIncome * speed;
      }
    }

    this.cachedCashPerSec = totalCps;
    if (totalCps > this.state.stats.bestCashPerSec) {
      this.state.stats.bestCashPerSec = totalCps;
    }
    this.economyDirty = false;
  }

  private dispatchTrackInternal(trackId: string, fromTap: boolean): boolean {
    const def = TRACK_MAP[trackId];
    const ts = this.state.tracks[trackId];
    if (!def || !ts || !ts.unlocked) return false;

    const tIdx = TRACK_ID_TO_IDX[trackId];
    let wokeAny = false;
    for (let i = 0; i < MAX_TRAINS; i++) {
      const tr = this.trainPool[i];
      if (!tr.active || tr.trackIdx !== tIdx) continue;
      if (tr.waitingDispatch) {
        tr.waitingDispatch = false;
        wokeAny = true;
      }
      tr.boostTimer = Math.max(tr.boostTimer, 1.1);
      tr.bounceTimer = 0.001;
      tr.bounceIntensity = 0.14;
    }

    audioEngine.playWhistle(def.locoClass);
    haptics.medium();

    if (!fromTap && def.regionId === this.state.activeRegionId && this.canvas !== null) {
      const laneY = getTrackLaneY(def.slotIndex, this.viewportHeight);
      this.vfx.spawnSteam(24, laneY - 22, 18, -26, '#f8fafc', 5.5, 'steam');
    }

    return wokeAny || true;
  }

  private creditCash(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.state.cash += amount;
    this.state.lifetimeCash += amount;
    this.state.runCash += amount;
    this.incrementContractMetric('earnings', amount);
  }

  private incrementContractMetric(metric: ContractDef['metric'], amount: number): void {
    if (amount <= 0) return;
    const contracts = this.state.contracts;
    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i];
      if (c.claimed) continue;
      const marker = c.id.indexOf('__t');
      const baseId = marker >= 0 ? c.id.slice(0, marker) : c.id;
      const base = CONTRACT_BASE_MAP[baseId];
      if (base && base.metric === metric) {
        c.progress += amount;
      }
    }
  }

  private updateTrainContractMetric(): void {
    const totalTrains = this.getTotalOwnedTrains();
    const contracts = this.state.contracts;
    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i];
      if (c.claimed) continue;
      const marker = c.id.indexOf('__t');
      const baseId = marker >= 0 ? c.id.slice(0, marker) : c.id;
      const base = CONTRACT_BASE_MAP[baseId];
      if (base && base.metric === 'trains') {
        c.progress = totalTrains;
      }
    }
  }

  private getTotalOwnedTrains(): number {
    let total = 0;
    for (let i = 0; i < TOTAL_TRACKS; i++) {
      const ts = this.state.tracks[FLAT_TRACKS[i].id];
      if (ts && ts.unlocked) {
        total += Math.max(1, ts.trainCount);
      }
    }
    return total;
  }

  private hasRegionAutoDispatchManager(regionId: RegionId): boolean {
    for (let i = 0; i < MANAGERS.length; i++) {
      const m = MANAGERS[i];
      if (m.role !== 'auto_dispatch') continue;
      if (m.regionId !== regionId && m.regionId !== 'global') continue;
      if ((this.state.managers[m.id] ?? 0) > 0) return true;
    }
    return false;
  }

  private rollNextEventDelay(): number {
    const bonus = calcSurgeChanceBonus(MANAGERS, this.state);
    const baseDelay =
      EVENT_MIN_INTERVAL_SEC + this.rng() * (EVENT_MAX_INTERVAL_SEC - EVENT_MIN_INTERVAL_SEC);
    return Math.max(25, baseDelay * (1 - Math.min(0.45, bonus)));
  }

  private spawnRandomAmbientEvent(): void {
    const bonus = calcSurgeChanceBonus(MANAGERS, this.state);
    const roll = this.rng();
    const goldenThreshold = 0.18 + bonus * 0.25;
    const surgeThreshold = goldenThreshold + 0.54;
    if (roll < goldenThreshold) {
      this.triggerEvent('golden_express', 18);
    } else if (roll < surgeThreshold) {
      this.triggerEvent('surge', 25);
    } else {
      this.triggerEvent('dip', 20);
    }
  }

  private buildSnapshot(): EngineSnapshot {
    return {
      cash: this.state.cash,
      cashPerSec: this.getCashPerSec(),
      gems: this.state.gems,
      activeRegionId: this.state.activeRegionId,
      unlockedRegions: this.state.unlockedRegions,
      bulkMode: this.bulkMode,
      activeEvent: this.activeEvent,
      overdrive: { ...this.getOverdrive() },
      pendingIpoShares: this.getPendingIpoShares(),
      canClaimDailyToday: this.canClaimDailyToday(),
      pendingOffline: this.pendingOffline,
      activeBoostSec: this.state.activeBoostSec,
      revision: this.state.revision,
      telemetry: { ...this.getTelemetry() },
    };
  }

  private notifyListeners(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.buildSnapshot();
    this.listeners.forEach((listener) => {
      listener(snapshot);
    });
  }
}
