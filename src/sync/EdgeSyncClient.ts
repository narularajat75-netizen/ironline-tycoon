/**
 * EdgeSyncClient — Local-First Batched Sync & CRDT Save Merge Adapter
 *
 * Designed for 1B CCU readiness:
 *  - Deterministic FNV-1a player_id -> shard (0..1023) hashing matching edge-worker/worker.ts
 *  - Silent no-op fallback when no endpoint is configured (local play NEVER blocks or errors)
 *  - Offline-safe queue with optional localStorage persistence
 *  - 90s auto-batch sync (+ phase jitter) + milestone flush (region unlock, IPO, IAP, hide)
 *  - Exponential backoff with full jitter (honors HTTP 429 Retry-After)
 *  - Pure deterministic `mergeSavesCRDT(local, remote)` join-semilattice (zero progress loss)
 */

import type { ContractProgress, FactoryState, RegionId, SaveStateV1, SyncEnvelope, TrackState } from '../core/types.ts';

export const DEFAULT_SHARD_COUNT = 1024;
export const DEFAULT_SYNC_INTERVAL_MS = 90_000; // 90s default (within 60-120s target band)
export const DEFAULT_JITTER_RATIO = 0.1; // ±10% phase jitter prevents global thundering herd
export const DEFAULT_BASE_BACKOFF_MS = 2_000;
export const DEFAULT_MAX_BACKOFF_MS = 300_000; // 5 min cap
export const DEFAULT_MILESTONE_DEBOUNCE_MS = 15_000;

const QUEUE_STORAGE_KEY = 'ironline_sync_queue_v1';
const MAX_QUEUE_ENTRIES = 16;
const CANONICAL_REGIONS: readonly RegionId[] = ['oakridge', 'redrock', 'alpine', 'neotokyo'];

const textEncoder = new TextEncoder();

export type SyncMilestoneReason =
  | 'region_unlock'
  | 'ipo_prestige'
  | 'purchase'
  | 'visibility_hidden'
  | 'pagehide'
  | 'manual';

export interface EdgeSyncClientOptions {
  /** Base URL of the edge worker (e.g. "https://sync.ironlinetycoon.app"). Empty/undefined = silent no-op. */
  endpoint?: string;
  /** Logical shard count (must match edge worker). Default: 1024. */
  shardCount?: number;
  /** Auto-batch interval in ms (recommended 60_000..120_000). Default: 90_000. */
  syncIntervalMs?: number;
  /** Minimum gap between non-purchase milestone flushes. Default: 15_000. */
  milestoneDebounceMs?: number;
  /** Base retry delay for exponential backoff. Default: 2_000. */
  baseBackoffMs?: number;
  /** Maximum retry delay cap. Default: 300_000. */
  maxBackoffMs?: number;
  /** Max queued envelopes kept offline. Default: 16. */
  maxQueueSize?: number;
  /** Returns the latest in-memory save snapshot on demand. */
  getSaveSnapshot?: () => SaveStateV1;
  /** Called silently when a sync returns a merged save with newer/richer remote progress. */
  onMergedSave?: (merged: SaveStateV1) => void;
  /** Custom fetch override for tests/native Capacitor bridges. */
  fetchFn?: typeof fetch;
  /** Custom RNG returning [0, 1) for deterministic tests. */
  rng?: () => number;
  /** Custom clock returning epoch ms for deterministic tests. */
  now?: () => number;
  /** Disable automatic localStorage queue persistence. Default: true (when available). */
  persistQueue?: boolean;
}

export interface SyncFlushResult {
  status: 'noop' | 'synced' | 'queued' | 'skipped' | 'backed_off' | 'error';
  merged?: SaveStateV1;
  shardId?: number;
  retryInMs?: number;
}

interface WorkerSyncResponse {
  ok?: boolean;
  accepted?: boolean;
  merged?: SaveStateV1;
  revision?: number;
  serverTime?: number;
}

// ---------------------------------------------------------------------------
// Deterministic Hashing & Checksum (matches edge-worker/worker.ts)
// ---------------------------------------------------------------------------

export function fnv1a32(input: string): number {
  const bytes = textEncoder.encode(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeShardId(playerId: string, shardCount: number = DEFAULT_SHARD_COUNT): number {
  const safeCount = Number.isInteger(shardCount) && shardCount > 0 ? shardCount : DEFAULT_SHARD_COUNT;
  return fnv1a32(playerId) % safeCount;
}

export function computeSaveChecksum(save: SaveStateV1): string {
  const sortRec = <T>(rec: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {};
    if (rec && typeof rec === 'object') {
      for (const k of Object.keys(rec).sort()) out[k] = rec[k];
    }
    return out;
  };
  const canonical = JSON.stringify({
    v: save.schemaVersion,
    p: save.playerId,
    r: save.revision,
    ls: save.lastSavedAt,
    m: save.lastMonotonicMark,
    c: save.cash,
    lc: save.lifetimeCash,
    rc: save.runCash,
    g: save.gems,
    ps: save.prestigeShares,
    ipo: save.ipoCount,
    ar: save.activeRegionId,
    ur: save.unlockedRegions,
    e: save.entitlements,
    s: save.stats,
    t: sortRec(save.tracks),
    f: sortRec(save.factories),
    mg: sortRec(save.managers),
    ct: Array.isArray(save.contracts)
      ? save.contracts
          .map((x) => [x.id, x.progress, x.claimed])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
      : [],
    ds: save.dailyStreak,
    ab: save.activeBoostSec,
  });
  return fnv1a32(canonical).toString(16).padStart(8, '0');
}

/**
 * AWS-style Full Jitter exponential backoff:
 *   delay = random(0, min(maxMs, baseMs * 2^attempt))
 */
export function computeBackoffDelayMs(
  attempt: number,
  baseMs: number = DEFAULT_BASE_BACKOFF_MS,
  maxMs: number = DEFAULT_MAX_BACKOFF_MS,
  rng: () => number = Math.random,
): number {
  const clampedAttempt = Math.max(0, Math.min(16, Math.floor(attempt)));
  const expCeiling = Math.min(maxMs, baseMs * 2 ** clampedAttempt);
  return Math.max(0, Math.floor(expCeiling * rng()));
}

// ---------------------------------------------------------------------------
// Pure Deterministic CRDT Merge (Join-Semilattice)
// ---------------------------------------------------------------------------

function isRightWinnerLWW(local: SaveStateV1, remote: SaveStateV1): boolean {
  if (remote.revision !== local.revision) return remote.revision > local.revision;
  if (remote.lastMonotonicMark !== local.lastMonotonicMark) {
    return remote.lastMonotonicMark > local.lastMonotonicMark;
  }
  if (remote.lastSavedAt !== local.lastSavedAt) return remote.lastSavedAt > local.lastSavedAt;
  return remote.checksum > local.checksum;
}

function mergeTracks(
  localTracks: Record<string, TrackState>,
  remoteTracks: Record<string, TrackState>,
): Record<string, TrackState> {
  const out: Record<string, TrackState> = {};
  const keys = [...new Set([...Object.keys(localTracks), ...Object.keys(remoteTracks)])].sort();
  for (const key of keys) {
    const a = localTracks[key];
    const b = remoteTracks[key];
    if (a && b) {
      out[key] = {
        level: Math.max(a.level, b.level),
        unlocked: a.unlocked || b.unlocked,
        trainCount: Math.max(a.trainCount, b.trainCount),
        dispatchCooldown: Math.min(a.dispatchCooldown, b.dispatchCooldown),
        autoDispatch: a.autoDispatch || b.autoDispatch,
      };
    } else {
      const only = a ?? b;
      out[key] = { ...only };
    }
  }
  return out;
}

function mergeFactories(
  localFactories: Record<string, FactoryState>,
  remoteFactories: Record<string, FactoryState>,
): Record<string, FactoryState> {
  const out: Record<string, FactoryState> = {};
  const keys = [...new Set([...Object.keys(localFactories), ...Object.keys(remoteFactories)])].sort();
  for (const key of keys) {
    const a = localFactories[key];
    const b = remoteFactories[key];
    if (a && b) {
      out[key] = {
        level: Math.max(a.level, b.level),
        unlocked: a.unlocked || b.unlocked,
      };
    } else {
      const only = a ?? b;
      out[key] = { ...only };
    }
  }
  return out;
}

function mergeManagers(
  localManagers: Record<string, number>,
  remoteManagers: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  const keys = [...new Set([...Object.keys(localManagers), ...Object.keys(remoteManagers)])].sort();
  for (const key of keys) {
    out[key] = Math.max(localManagers[key] ?? 0, remoteManagers[key] ?? 0);
  }
  return out;
}

function mergeContracts(
  localContracts: ContractProgress[],
  remoteContracts: ContractProgress[],
): ContractProgress[] {
  const map = new Map<string, ContractProgress>();
  for (const contract of [...localContracts, ...remoteContracts]) {
    const existing = map.get(contract.id);
    if (!existing) {
      map.set(contract.id, { ...contract });
    } else {
      map.set(contract.id, {
        id: contract.id,
        progress: Math.max(existing.progress, contract.progress),
        claimed: existing.claimed || contract.claimed,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function mergeUnlockedRegions(localRegions: RegionId[], remoteRegions: RegionId[]): RegionId[] {
  const set = new Set<RegionId>([...localRegions, ...remoteRegions]);
  const ordered: RegionId[] = CANONICAL_REGIONS.filter((region) => set.has(region));
  // Preserve any forward-compatible future region IDs deterministically.
  const extras = [...set].filter((region) => !CANONICAL_REGIONS.includes(region)).sort();
  const merged = [...ordered, ...extras];
  return merged.length > 0 ? merged : ['oakridge'];
}

/**
 * Pure, deterministic CRDT merge (commutative, associative, idempotent).
 * Never mutates either input save and never loses earned progress or entitlements.
 */
export function mergeSavesCRDT(local: SaveStateV1, remote: SaveStateV1): SaveStateV1 {
  const winner = isRightWinnerLWW(local, remote) ? remote : local;

  // Lexicographic max for prestige-scoped runCash so an IPO reset isn't undone by an older device.
  const runCash =
    local.ipoCount === remote.ipoCount
      ? Math.max(local.runCash, remote.runCash)
      : remote.ipoCount > local.ipoCount
        ? remote.runCash
        : local.runCash;

  const claimedDays = [...new Set([...local.dailyStreak.claimedDays, ...remote.dailyStreak.claimedDays])].sort(
    (a, b) => a - b,
  );

  const lastClaimDate =
    local.dailyStreak.lastClaimDate >= remote.dailyStreak.lastClaimDate
      ? local.dailyStreak.lastClaimDate
      : remote.dailyStreak.lastClaimDate;

  const merged: SaveStateV1 = {
    schemaVersion: 1,
    playerId: winner.playerId,
    revision: Math.max(local.revision, remote.revision),
    lastSavedAt: Math.max(local.lastSavedAt, remote.lastSavedAt),
    lastMonotonicMark: Math.max(local.lastMonotonicMark, remote.lastMonotonicMark),
    cash: Math.max(local.cash, remote.cash),
    lifetimeCash: Math.max(local.lifetimeCash, remote.lifetimeCash),
    runCash,
    gems: Math.max(local.gems, remote.gems),
    prestigeShares: Math.max(local.prestigeShares, remote.prestigeShares),
    ipoCount: Math.max(local.ipoCount, remote.ipoCount),
    activeRegionId: winner.activeRegionId,
    unlockedRegions: mergeUnlockedRegions(local.unlockedRegions, remote.unlockedRegions),
    tracks: mergeTracks(local.tracks, remote.tracks),
    factories: mergeFactories(local.factories, remote.factories),
    managers: mergeManagers(local.managers, remote.managers),
    contracts: mergeContracts(local.contracts, remote.contracts),
    dailyStreak: {
      currentDay: Math.max(local.dailyStreak.currentDay, remote.dailyStreak.currentDay),
      lastClaimDate,
      claimedDays,
    },
    entitlements: {
      vipActive: local.entitlements.vipActive || remote.entitlements.vipActive,
      noAds: local.entitlements.noAds || remote.entitlements.noAds,
      starterPackOwned: local.entitlements.starterPackOwned || remote.entitlements.starterPackOwned,
    },
    activeBoostSec: Math.max(local.activeBoostSec, remote.activeBoostSec),
    stats: {
      totalDeliveries: Math.max(local.stats.totalDeliveries, remote.stats.totalDeliveries),
      totalTaps: Math.max(local.stats.totalTaps, remote.stats.totalTaps),
      totalUpgrades: Math.max(local.stats.totalUpgrades, remote.stats.totalUpgrades),
      totalPlaySec: Math.max(local.stats.totalPlaySec, remote.stats.totalPlaySec),
      bestCashPerSec: Math.max(local.stats.bestCashPerSec, remote.stats.bestCashPerSec),
    },
    settings: { ...winner.settings },
    checksum: '',
  };

  merged.checksum = computeSaveChecksum(merged);
  return merged;
}

// ---------------------------------------------------------------------------
// EdgeSyncClient Class
// ---------------------------------------------------------------------------

export class EdgeSyncClient {
  private readonly endpoint: string;
  private readonly shardCount: number;
  private readonly syncIntervalMs: number;
  private readonly milestoneDebounceMs: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly maxQueueSize: number;
  private readonly getSaveSnapshot?: () => SaveStateV1;
  private readonly onMergedSave?: (merged: SaveStateV1) => void;
  private readonly fetchFn?: typeof fetch;
  private readonly rng: () => number;
  private readonly now: () => number;
  private readonly persistQueue: boolean;

  private queue: SyncEnvelope[] = [];
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private retryTimerId: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private started = false;
  private backoffAttempt = 0;
  private nextAllowedSyncAt = 0;
  private lastSyncedRevision = -1;
  private lastMilestoneAt = 0;

  private readonly boundOnVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      void this.flushMilestone(undefined, 'visibility_hidden');
    }
  };
  private readonly boundOnPageHide = (): void => {
    void this.flushMilestone(undefined, 'pagehide');
  };
  private readonly boundOnOnline = (): void => {
    this.backoffAttempt = 0;
    this.nextAllowedSyncAt = 0;
    this.scheduleRetry(500 + Math.floor(this.rng() * 1_500));
  };

  constructor(options: EdgeSyncClientOptions = {}) {
    this.endpoint = (options.endpoint ?? '').trim().replace(/\/+$/, '');
    this.shardCount = options.shardCount ?? DEFAULT_SHARD_COUNT;
    this.syncIntervalMs = options.syncIntervalMs ?? DEFAULT_SYNC_INTERVAL_MS;
    this.milestoneDebounceMs = options.milestoneDebounceMs ?? DEFAULT_MILESTONE_DEBOUNCE_MS;
    this.baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    this.maxQueueSize = options.maxQueueSize ?? MAX_QUEUE_ENTRIES;
    this.getSaveSnapshot = options.getSaveSnapshot;
    this.onMergedSave = options.onMergedSave;
    this.fetchFn = options.fetchFn ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined);
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? Date.now;
    this.persistQueue = options.persistQueue ?? true;

    if (this.persistQueue) {
      this.loadQueueFromStorage();
    }
  }

  /** True when a remote endpoint is configured; false triggers silent local-only no-op mode. */
  public get isConfigured(): boolean {
    return this.endpoint.length > 0;
  }

  public get queueLength(): number {
    return this.queue.length;
  }

  public get currentBackoffAttempt(): number {
    return this.backoffAttempt;
  }

  public getShardId(playerId: string): number {
    return computeShardId(playerId, this.shardCount);
  }

  /** Starts the 90s jittered auto-batch loop and browser lifecycle hooks. Safe to call offline. */
  public start(): void {
    if (this.started) return;
    this.started = true;

    if (!this.isConfigured) return; // Silent no-op when no endpoint is configured

    this.scheduleNextBatch();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundOnVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.boundOnPageHide);
      window.addEventListener('online', this.boundOnOnline);
    }
  }

  /** Stops all timers and removes lifecycle listeners. */
  public destroy(): void {
    this.started = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.retryTimerId !== null) {
      clearTimeout(this.retryTimerId);
      this.retryTimerId = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundOnVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.boundOnPageHide);
      window.removeEventListener('online', this.boundOnOnline);
    }
  }

  /** Builds a deterministic SyncEnvelope with shard hash and unique idempotency key. */
  public createEnvelope(save: SaveStateV1, sentAt: number = this.now()): SyncEnvelope {
    const shardId = computeShardId(save.playerId, this.shardCount);
    const idempotencyKey = `${save.playerId}:${save.revision}:${sentAt}:${fnv1a32(
      `${save.checksum}:${this.rng()}`,
    ).toString(16)}`;
    return {
      playerId: save.playerId,
      shardId,
      revision: save.revision,
      idempotencyKey,
      sentAt,
      payload: save,
    };
  }

  /** Enqueues a save snapshot into the offline-safe queue, compacting duplicates by CRDT merge. */
  public enqueue(save: SaveStateV1): SyncEnvelope {
    const existingIdx = this.queue.findIndex((item) => item.playerId === save.playerId);
    if (existingIdx >= 0) {
      const existing = this.queue[existingIdx];
      const merged = mergeSavesCRDT(existing.payload, save);
      const compacted = this.createEnvelope(merged, this.now());
      this.queue[existingIdx] = compacted;
      this.saveQueueToStorage();
      return compacted;
    }

    const envelope = this.createEnvelope(save, this.now());
    this.queue.push(envelope);
    if (this.queue.length > this.maxQueueSize) {
      this.queue.splice(0, this.queue.length - this.maxQueueSize);
    }
    this.saveQueueToStorage();
    return envelope;
  }

  /** Triggers an immediate batch sync (used on region unlock, IPO prestige, IAP, or app hide). */
  public async flushMilestone(
    save?: SaveStateV1,
    reason: SyncMilestoneReason = 'manual',
  ): Promise<SyncFlushResult> {
    if (!this.isConfigured) {
      return { status: 'noop' };
    }

    const nowMs = this.now();
    const isUrgent = reason === 'purchase' || reason === 'ipo_prestige' || reason === 'pagehide';
    if (!isUrgent && nowMs - this.lastMilestoneAt < this.milestoneDebounceMs) {
      const snapshot = save ?? this.getSaveSnapshot?.();
      if (snapshot) this.enqueue(snapshot);
      return { status: 'skipped' };
    }

    this.lastMilestoneAt = nowMs;
    return this.flush(save, isUrgent);
  }

  /** Flushes queued/latest state to POST /v1/sync with silent offline fallback & backoff. */
  public async flush(save?: SaveStateV1, bypassDebounce = false): Promise<SyncFlushResult> {
    if (!this.isConfigured) {
      return { status: 'noop' };
    }

    const snapshot = save ?? this.getSaveSnapshot?.();
    if (snapshot && snapshot.revision !== this.lastSyncedRevision) {
      this.enqueue(snapshot);
    }

    if (this.queue.length === 0) {
      return { status: 'skipped' };
    }

    const nowMs = this.now();
    if (!bypassDebounce && nowMs < this.nextAllowedSyncAt) {
      return { status: 'backed_off', retryInMs: this.nextAllowedSyncAt - nowMs };
    }

    if (this.inFlight || !this.fetchFn) {
      return { status: 'queued' };
    }

    // Respect offline hint without triggering noisy browser network errors
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'queued' };
    }

    const envelope = this.queue[0];
    this.inFlight = true;

    try {
      const response = await this.fetchFn(`${this.endpoint}/v1/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': envelope.idempotencyKey,
          'X-Player-Id': envelope.playerId,
          'X-Shard-Id': String(envelope.shardId),
        },
        body: JSON.stringify(envelope),
        keepalive: envelope.payload.revision >= 0 && JSON.stringify(envelope).length < 60_000,
      });

      if (response.status === 429 || response.status >= 500) {
        const retryAfterHeader = response.headers.get('Retry-After');
        const retryAfterMs = retryAfterHeader ? Math.max(0, Number(retryAfterHeader) * 1000) : 0;
        const delayMs = Math.max(
          Number.isFinite(retryAfterMs) ? retryAfterMs : 0,
          computeBackoffDelayMs(this.backoffAttempt, this.baseBackoffMs, this.maxBackoffMs, this.rng),
        );
        this.backoffAttempt += 1;
        this.nextAllowedSyncAt = this.now() + delayMs;
        this.scheduleRetry(delayMs);
        return { status: 'backed_off', shardId: envelope.shardId, retryInMs: delayMs };
      }

      if (!response.ok) {
        // Non-retryable 4xx (e.g., schema or anti-cheat): drop current bad envelope silently
        // and back off briefly without interrupting local gameplay.
        this.queue.shift();
        this.saveQueueToStorage();
        const delayMs = computeBackoffDelayMs(this.backoffAttempt, this.baseBackoffMs, this.maxBackoffMs, this.rng);
        this.backoffAttempt += 1;
        this.nextAllowedSyncAt = this.now() + delayMs;
        return { status: 'error', shardId: envelope.shardId, retryInMs: delayMs };
      }

      let data: WorkerSyncResponse | null = null;
      try {
        data = (await response.json()) as WorkerSyncResponse;
      } catch {
        data = null;
      }

      this.queue.shift();
      this.saveQueueToStorage();
      this.backoffAttempt = 0;
      this.nextAllowedSyncAt = 0;

      const latestLocal = this.getSaveSnapshot?.() ?? envelope.payload;
      const merged = data?.merged ? mergeSavesCRDT(latestLocal, data.merged) : latestLocal;
      this.lastSyncedRevision = Math.max(this.lastSyncedRevision, envelope.revision, merged.revision);

      if (data?.merged && this.onMergedSave) {
        this.onMergedSave(merged);
      }

      return { status: 'synced', merged, shardId: envelope.shardId };
    } catch {
      // Network/offline error: NEVER throw or interrupt gameplay.
      const delayMs = computeBackoffDelayMs(this.backoffAttempt, this.baseBackoffMs, this.maxBackoffMs, this.rng);
      this.backoffAttempt += 1;
      this.nextAllowedSyncAt = this.now() + delayMs;
      this.scheduleRetry(delayMs);
      return { status: 'queued', shardId: envelope.shardId, retryInMs: delayMs };
    } finally {
      this.inFlight = false;
    }
  }

  private scheduleNextBatch(): void {
    if (!this.started || !this.isConfigured) return;
    if (this.timerId !== null) clearTimeout(this.timerId);

    const jitter = (this.rng() * 2 - 1) * DEFAULT_JITTER_RATIO;
    const delayMs = Math.max(15_000, Math.floor(this.syncIntervalMs * (1 + jitter)));
    this.timerId = setTimeout(() => {
      void this.flush().finally(() => {
        this.scheduleNextBatch();
      });
    }, delayMs);
  }

  private scheduleRetry(delayMs: number): void {
    if (!this.started || !this.isConfigured) return;
    if (this.retryTimerId !== null) clearTimeout(this.retryTimerId);
    this.retryTimerId = setTimeout(() => {
      this.retryTimerId = null;
      void this.flush();
    }, Math.max(250, delayMs));
  }

  private loadQueueFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        this.queue = parsed.slice(-this.maxQueueSize) as SyncEnvelope[];
      }
    } catch {
      // Ignore storage access/parse errors (private browsing, sandboxed WebView).
      this.queue = [];
    }
  }

  private saveQueueToStorage(): void {
    if (!this.persistQueue) return;
    try {
      if (typeof localStorage === 'undefined') return;
      if (this.queue.length === 0) {
        localStorage.removeItem(QUEUE_STORAGE_KEY);
      } else {
        localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(this.queue));
      }
    } catch {
      // Ignore quota/private-mode errors; in-memory queue stays intact.
    }
  }
}
