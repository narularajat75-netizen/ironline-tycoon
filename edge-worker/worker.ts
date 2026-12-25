/**
 * Ironline Tycoon: Rail Empire — Stateless Edge-Sharded Sync Worker Prototype
 *
 * Runtime: Cloudflare Workers (ES2022 module syntax, zero external deps).
 * Endpoints:
 *   - GET  /v1/health            Liveness + shard topology metadata (zero DB access)
 *   - POST /v1/sync              Batched CRDT save sync with FNV-1a shard routing,
 *                                idempotency check, rate limiting, schema/revision check,
 *                                and anti-cheat delta verification.
 *   - POST /v1/validate-receipt  Stub verifier for StoreKit 2 JWS & Google Play Purchase Tokens.
 *   - GET  /v1/admob-ssv         Stub receiver for Google AdMob Rewarded Server-Side Verification
 *                                (KV replay guard, rate limiting, ECDSA P-256 prod checklist).
 *
 * Scaling note:
 *   - MVP (0-10M CCU): D1 + KV bindings.
 *   - Hyper-scale (50M-1B CCU): swap `SaveRepository` to cell-sharded DynamoDB
 *     keyed by `S#<shardId>#B#<subBucket>` / `P#<playerId>`.
 */

// ---------------------------------------------------------------------------
// Minimal Cloudflare Workers Runtime Types (self-contained prototype typing)
// ---------------------------------------------------------------------------

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface RateLimiterLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface Env {
  ENVIRONMENT?: string;
  SHARD_COUNT?: string;
  ALLOWED_ORIGINS?: string;
  SCHEMA_VERSION?: string;
  RATE_LIMIT_SYNC_PER_MIN?: string;
  RATE_LIMIT_RECEIPT_PER_MIN?: string;
  RATE_LIMIT_SSV_PER_MIN?: string;
  IDEMPOTENCY_TTL_SEC?: string;
  ANTICHEAT_MAX_CASH_DELTA_PER_SEC?: string;
  ANTICHEAT_MAX_GEMS_DELTA_PER_SYNC?: string;
  ANTICHEAT_MAX_DELIVERIES_PER_SEC?: string;
  SYNC_IDEMPOTENCY?: KVNamespaceLike;
  RATE_LIMIT_KV?: KVNamespaceLike;
  PLAYER_DB?: D1DatabaseLike;
  SYNC_RATE_LIMITER?: RateLimiterLike;
  RECEIPT_RATE_LIMITER?: RateLimiterLike;
}

// ---------------------------------------------------------------------------
// Wire Types (mirrored from ../src/core/types.ts to keep worker standalone)
// ---------------------------------------------------------------------------

type RegionId = 'oakridge' | 'redrock' | 'alpine' | 'neotokyo';

interface TrackState {
  level: number;
  unlocked: boolean;
  trainCount: number;
  dispatchCooldown: number;
  autoDispatch: boolean;
}

interface FactoryState {
  level: number;
  unlocked: boolean;
}

interface ContractProgress {
  id: string;
  progress: number;
  claimed: boolean;
}

interface SaveStateV1 {
  schemaVersion: 1;
  playerId: string;
  revision: number;
  lastSavedAt: number;
  lastMonotonicMark: number;
  cash: number;
  lifetimeCash: number;
  runCash: number;
  gems: number;
  prestigeShares: number;
  ipoCount: number;
  activeRegionId: RegionId;
  unlockedRegions: RegionId[];
  tracks: Record<string, TrackState>;
  factories: Record<string, FactoryState>;
  managers: Record<string, number>;
  contracts: ContractProgress[];
  dailyStreak: {
    currentDay: number;
    lastClaimDate: string;
    claimedDays: number[];
  };
  entitlements: {
    vipActive: boolean;
    noAds: boolean;
    starterPackOwned: boolean;
  };
  activeBoostSec: number;
  stats: {
    totalDeliveries: number;
    totalTaps: number;
    totalUpgrades: number;
    totalPlaySec: number;
    bestCashPerSec: number;
  };
  settings: {
    sfxEnabled: boolean;
    musicEnabled: boolean;
    hapticsEnabled: boolean;
    lowPowerMode: boolean;
  };
  checksum: string;
}

interface SyncEnvelope {
  playerId: string;
  shardId: number;
  revision: number;
  idempotencyKey: string;
  sentAt: number;
  payload: SaveStateV1;
}

interface ReceiptValidationRequest {
  playerId: string;
  platform: 'ios' | 'android';
  productId: string;
  idempotencyKey: string;
  /** StoreKit 2 signed transaction JWS (header.payload.signature). */
  signedTransactionInfo?: string;
  /** Google Play Billing purchase token. */
  purchaseToken?: string;
  packageName?: string;
}

// ---------------------------------------------------------------------------
// Constants & Deterministic Hashing
// ---------------------------------------------------------------------------

const DEFAULT_SHARD_COUNT = 1024;
const SUB_BUCKET_COUNT = 64;
const MAX_PAYLOAD_BYTES = 128 * 1024; // 128 KB safety ceiling per save envelope
const VALID_REGIONS: readonly RegionId[] = ['oakridge', 'redrock', 'alpine', 'neotokyo'];
const VALID_SSV_PLACEMENTS: readonly string[] = [
  'boost_2x_4h',
  'double_offline',
  'instant_surge',
  'free_gems_ad',
];
const textEncoder = new TextEncoder();

/**
 * FNV-1a 32-bit hash — matches EdgeSyncClient bit-for-bit across browser & edge.
 */
export function fnv1a32(input: string): number {
  const bytes = textEncoder.encode(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function computeShardId(playerId: string, shardCount = DEFAULT_SHARD_COUNT): number {
  const safeCount = Number.isInteger(shardCount) && shardCount > 0 ? shardCount : DEFAULT_SHARD_COUNT;
  return fnv1a32(playerId) % safeCount;
}

export function computeSubBucket(playerId: string): number {
  return (fnv1a32(playerId) >>> 10) & (SUB_BUCKET_COUNT - 1);
}

// ---------------------------------------------------------------------------
// CORS & JSON Response Helpers
// ---------------------------------------------------------------------------

function resolveAllowOrigin(request: Request, env: Env): string {
  const configured = (env.ALLOWED_ORIGINS ?? '*').trim();
  if (configured === '*') return '*';
  const origin = request.headers.get('Origin') ?? '';
  const allowList = configured.split(',').map((s) => s.trim()).filter(Boolean);
  return allowList.includes(origin) ? origin : allowList[0] ?? '*';
}

function buildCorsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  headers.set('Access-Control-Allow-Origin', resolveAllowOrigin(request, env));
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Idempotency-Key, X-Player-Id, X-Shard-Id',
  );
  headers.set('Access-Control-Expose-Headers', 'X-Shard-Id, X-Sync-Idempotency, Retry-After');
  headers.set('Access-Control-Max-Age', '86400');
  headers.set('Vary', 'Origin');
  return headers;
}

function jsonResponse(
  request: Request,
  env: Env,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = buildCorsHeaders(request, env);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

// ---------------------------------------------------------------------------
// Rate Limiting (Native CF Binding -> KV Fixed-Window Fallback)
// ---------------------------------------------------------------------------

async function checkRateLimit(
  env: Env,
  limiter: RateLimiterLike | undefined,
  key: string,
  maxPerMinute: number,
): Promise<boolean> {
  if (limiter) {
    const outcome = await limiter.limit({ key });
    return outcome.success;
  }

  if (env.RATE_LIMIT_KV) {
    const windowBucket = Math.floor(Date.now() / 60_000);
    const kvKey = `rl:${windowBucket}:${key}`;
    const currentRaw = await env.RATE_LIMIT_KV.get(kvKey);
    const current = currentRaw ? Number.parseInt(currentRaw, 10) : 0;
    if (Number.isFinite(current) && current >= maxPerMinute) {
      return false;
    }
    await env.RATE_LIMIT_KV.put(kvKey, String((Number.isFinite(current) ? current : 0) + 1), {
      expirationTtl: 120,
    });
    return true;
  }

  // Prototype mode without bindings: allow request so local dev tests work seamlessly.
  return true;
}

// ---------------------------------------------------------------------------
// Validation & Anti-Cheat Delta Checks
// ---------------------------------------------------------------------------

function isFiniteNonNeg(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function isNonEmptyString(v: unknown, maxLen = 128): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= maxLen;
}

function validateEnvelope(raw: unknown, expectedSchemaVersion: number): { ok: true; envelope: SyncEnvelope } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'INVALID_JSON_OBJECT' };
  }
  const envObj = raw as Partial<SyncEnvelope>;
  if (!isNonEmptyString(envObj.playerId, 128)) {
    return { ok: false, error: 'INVALID_PLAYER_ID' };
  }
  if (!isNonEmptyString(envObj.idempotencyKey, 128)) {
    return { ok: false, error: 'INVALID_IDEMPOTENCY_KEY' };
  }
  if (typeof envObj.shardId !== 'number' || !Number.isInteger(envObj.shardId) || envObj.shardId < 0) {
    return { ok: false, error: 'INVALID_SHARD_ID' };
  }
  if (typeof envObj.revision !== 'number' || !Number.isInteger(envObj.revision) || envObj.revision < 0) {
    return { ok: false, error: 'INVALID_REVISION' };
  }
  if (!isFiniteNonNeg(envObj.sentAt)) {
    return { ok: false, error: 'INVALID_SENT_AT' };
  }

  const save = envObj.payload as Partial<SaveStateV1> | undefined;
  if (!save || typeof save !== 'object') {
    return { ok: false, error: 'MISSING_PAYLOAD' };
  }
  if (save.schemaVersion !== expectedSchemaVersion) {
    return { ok: false, error: `UNSUPPORTED_SCHEMA_VERSION:${String(save.schemaVersion)}` };
  }
  if (save.playerId !== envObj.playerId) {
    return { ok: false, error: 'PLAYER_ID_MISMATCH' };
  }
  if (save.revision !== envObj.revision) {
    return { ok: false, error: 'REVISION_MISMATCH' };
  }
  if (
    !isFiniteNonNeg(save.cash) ||
    !isFiniteNonNeg(save.lifetimeCash) ||
    !isFiniteNonNeg(save.runCash) ||
    !isFiniteNonNeg(save.gems) ||
    !isFiniteNonNeg(save.prestigeShares) ||
    !isFiniteNonNeg(save.ipoCount) ||
    !isFiniteNonNeg(save.lastSavedAt) ||
    !isFiniteNonNeg(save.lastMonotonicMark)
  ) {
    return { ok: false, error: 'NEGATIVE_OR_NAN_ECONOMY_FIELD' };
  }
  if (save.lifetimeCash + 1e-6 < save.runCash) {
    return { ok: false, error: 'LIFETIME_LESS_THAN_RUN_CASH' };
  }
  if (!Array.isArray(save.unlockedRegions) || save.unlockedRegions.length === 0) {
    return { ok: false, error: 'INVALID_UNLOCKED_REGIONS' };
  }
  if (!VALID_REGIONS.includes(save.activeRegionId as RegionId)) {
    return { ok: false, error: 'INVALID_ACTIVE_REGION' };
  }
  if (!save.stats || !save.entitlements || !save.dailyStreak || !save.tracks || !save.factories || !save.managers || !save.settings || !Array.isArray(save.contracts)) {
    return { ok: false, error: 'MISSING_REQUIRED_SAVE_SECTIONS' };
  }
  if (!isFiniteNonNeg(save.activeBoostSec)) {
    return { ok: false, error: 'INVALID_ACTIVE_BOOST_SEC' };
  }
  if (
    !isFiniteNonNeg(save.stats.totalDeliveries) ||
    !isFiniteNonNeg(save.stats.totalTaps) ||
    !isFiniteNonNeg(save.stats.totalUpgrades) ||
    !isFiniteNonNeg(save.stats.totalPlaySec) ||
    !isFiniteNonNeg(save.stats.bestCashPerSec)
  ) {
    return { ok: false, error: 'INVALID_STATS_SECTION' };
  }

  return { ok: true, envelope: envObj as SyncEnvelope };
}

interface AntiCheatVerdict {
  ok: boolean;
  reason?: string;
}

function checkAntiCheatDeltas(
  incoming: SaveStateV1,
  existing: SaveStateV1 | null,
  nowMs: number,
  env: Env,
): AntiCheatVerdict {
  // Reject extreme future clock tampering (> 15 min ahead of edge clock).
  const maxFutureSkewMs = 15 * 60 * 1000;
  if (incoming.lastSavedAt > nowMs + maxFutureSkewMs) {
    return { ok: false, reason: 'CLOCK_FUTURE_SKEW' };
  }

  if (!existing) {
    // First sync ever: accept if baseline fields are sane and finite.
    return { ok: true };
  }

  // Monotonic watermark regression check (server tracks highest observed clock mark).
  if (incoming.lastMonotonicMark + maxFutureSkewMs < existing.lastMonotonicMark) {
    return { ok: false, reason: 'MONOTONIC_MARK_REGRESSION' };
  }

  const elapsedSec = Math.max(1, (nowMs - Math.min(existing.lastSavedAt, nowMs)) / 1000);
  const maxCashRate = Number(env.ANTICHEAT_MAX_CASH_DELTA_PER_SEC ?? 1e12);
  const maxGemsDelta = Number(env.ANTICHEAT_MAX_GEMS_DELTA_PER_SYNC ?? 50_000);
  const maxDeliveriesRate = Number(env.ANTICHEAT_MAX_DELIVERIES_PER_SEC ?? 2_500);

  // Accommodate offline earnings caps (up to 24h VIP) + active boosts + legitimate bursts.
  const effectiveWindowSec = Math.min(elapsedSec + 86_400, 7 * 86_400);
  const lifetimeDelta = Math.max(0, incoming.lifetimeCash - existing.lifetimeCash);
  const gemsDelta = Math.max(0, incoming.gems - existing.gems);
  const deliveriesDelta = Math.max(0, incoming.stats.totalDeliveries - existing.stats.totalDeliveries);

  if (Number.isFinite(maxCashRate) && lifetimeDelta > maxCashRate * effectiveWindowSec) {
    return { ok: false, reason: 'LIFETIME_CASH_DELTA_EXCEEDED' };
  }
  if (Number.isFinite(maxGemsDelta) && gemsDelta > maxGemsDelta) {
    return { ok: false, reason: 'GEMS_DELTA_EXCEEDED' };
  }
  if (Number.isFinite(maxDeliveriesRate) && deliveriesDelta > maxDeliveriesRate * effectiveWindowSec) {
    return { ok: false, reason: 'DELIVERIES_DELTA_EXCEEDED' };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Deterministic CRDT Save Merge (Server-side twin of EdgeSyncClient.ts)
// ---------------------------------------------------------------------------

function mergeSavesServerCRDT(remote: SaveStateV1, incoming: SaveStateV1): SaveStateV1 {
  const incomingIsNewer =
    incoming.revision !== remote.revision
      ? incoming.revision > remote.revision
      : incoming.lastMonotonicMark !== remote.lastMonotonicMark
        ? incoming.lastMonotonicMark > remote.lastMonotonicMark
        : incoming.lastSavedAt !== remote.lastSavedAt
          ? incoming.lastSavedAt > remote.lastSavedAt
          : incoming.checksum >= remote.checksum;

  const winner = incomingIsNewer ? incoming : remote;

  const unlockedSet = new Set<RegionId>([...remote.unlockedRegions, ...incoming.unlockedRegions]);
  const unlockedRegions = VALID_REGIONS.filter((r) => unlockedSet.has(r));

  const tracks: Record<string, TrackState> = {};
  for (const key of new Set([...Object.keys(remote.tracks), ...Object.keys(incoming.tracks)]).values()) {
    const a = remote.tracks[key];
    const b = incoming.tracks[key];
    if (a && b) {
      tracks[key] = {
        level: Math.max(a.level, b.level),
        unlocked: a.unlocked || b.unlocked,
        trainCount: Math.max(a.trainCount, b.trainCount),
        dispatchCooldown: Math.min(a.dispatchCooldown, b.dispatchCooldown),
        autoDispatch: a.autoDispatch || b.autoDispatch,
      };
    } else {
      const only = (a ?? b)!;
      tracks[key] = { ...only };
    }
  }

  const factories: Record<string, FactoryState> = {};
  for (const key of new Set([...Object.keys(remote.factories), ...Object.keys(incoming.factories)]).values()) {
    const a = remote.factories[key];
    const b = incoming.factories[key];
    factories[key] =
      a && b
        ? { level: Math.max(a.level, b.level), unlocked: a.unlocked || b.unlocked }
        : { ...(a ?? b)! };
  }

  const managers: Record<string, number> = {};
  for (const key of new Set([...Object.keys(remote.managers), ...Object.keys(incoming.managers)]).values()) {
    managers[key] = Math.max(remote.managers[key] ?? 0, incoming.managers[key] ?? 0);
  }

  const contractMap = new Map<string, ContractProgress>();
  for (const c of [...remote.contracts, ...incoming.contracts]) {
    const prev = contractMap.get(c.id);
    if (!prev) {
      contractMap.set(c.id, { ...c });
    } else {
      contractMap.set(c.id, {
        id: c.id,
        progress: Math.max(prev.progress, c.progress),
        claimed: prev.claimed || c.claimed,
      });
    }
  }
  const contracts = [...contractMap.values()].sort((a, b) => a.id.localeCompare(b.id));

  const claimedDays = [...new Set([...remote.dailyStreak.claimedDays, ...incoming.dailyStreak.claimedDays])].sort(
    (a, b) => a - b,
  );

  const runCash =
    remote.ipoCount === incoming.ipoCount
      ? Math.max(remote.runCash, incoming.runCash)
      : incoming.ipoCount > remote.ipoCount
        ? incoming.runCash
        : remote.runCash;

  const merged: SaveStateV1 = {
    schemaVersion: 1,
    playerId: winner.playerId,
    revision: Math.max(remote.revision, incoming.revision),
    lastSavedAt: Math.max(remote.lastSavedAt, incoming.lastSavedAt),
    lastMonotonicMark: Math.max(remote.lastMonotonicMark, incoming.lastMonotonicMark),
    cash: Math.max(remote.cash, incoming.cash),
    lifetimeCash: Math.max(remote.lifetimeCash, incoming.lifetimeCash),
    runCash,
    gems: Math.max(remote.gems, incoming.gems),
    prestigeShares: Math.max(remote.prestigeShares, incoming.prestigeShares),
    ipoCount: Math.max(remote.ipoCount, incoming.ipoCount),
    activeRegionId: winner.activeRegionId,
    unlockedRegions: unlockedRegions.length > 0 ? unlockedRegions : ['oakridge'],
    tracks,
    factories,
    managers,
    contracts,
    dailyStreak: {
      currentDay: Math.max(remote.dailyStreak.currentDay, incoming.dailyStreak.currentDay),
      lastClaimDate:
        remote.dailyStreak.lastClaimDate >= incoming.dailyStreak.lastClaimDate
          ? remote.dailyStreak.lastClaimDate
          : incoming.dailyStreak.lastClaimDate,
      claimedDays,
    },
    entitlements: {
      vipActive: remote.entitlements.vipActive || incoming.entitlements.vipActive,
      noAds: remote.entitlements.noAds || incoming.entitlements.noAds,
      starterPackOwned: remote.entitlements.starterPackOwned || incoming.entitlements.starterPackOwned,
    },
    activeBoostSec: Math.max(remote.activeBoostSec, incoming.activeBoostSec),
    stats: {
      totalDeliveries: Math.max(remote.stats.totalDeliveries, incoming.stats.totalDeliveries),
      totalTaps: Math.max(remote.stats.totalTaps, incoming.stats.totalTaps),
      totalUpgrades: Math.max(remote.stats.totalUpgrades, incoming.stats.totalUpgrades),
      totalPlaySec: Math.max(remote.stats.totalPlaySec, incoming.stats.totalPlaySec),
      bestCashPerSec: Math.max(remote.stats.bestCashPerSec, incoming.stats.bestCashPerSec),
    },
    settings: { ...winner.settings },
    checksum: '',
  };

  merged.checksum = computeSaveChecksum(merged);
  return merged;
}

export function computeSaveChecksum(save: SaveStateV1): string {
  const sortRec = <T>(rec: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const k of Object.keys(rec).sort()) out[k] = rec[k];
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
    ct: save.contracts
      .map((x) => [x.id, x.progress, x.claimed])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ds: save.dailyStreak,
    ab: save.activeBoostSec,
  });
  return fnv1a32(canonical).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------
// Storage Adapter (D1 prototype; swap to DynamoDB cell adapter at 50M-1B CCU)
// ---------------------------------------------------------------------------

async function loadExistingSave(env: Env, shardId: number, playerId: string): Promise<SaveStateV1 | null> {
  if (!env.PLAYER_DB) return null;
  const row = await env.PLAYER_DB.prepare(
    'SELECT payload_json FROM player_saves WHERE shard_id = ?1 AND player_id = ?2 LIMIT 1',
  )
    .bind(shardId, playerId)
    .first<{ payload_json: string }>();

  if (!row?.payload_json) return null;
  try {
    return JSON.parse(row.payload_json) as SaveStateV1;
  } catch {
    return null;
  }
}

async function persistMergedSave(
  env: Env,
  shardId: number,
  subBucket: number,
  save: SaveStateV1,
  nowMs: number,
): Promise<void> {
  if (!env.PLAYER_DB) return;
  await env.PLAYER_DB.prepare(
    `INSERT INTO player_saves (shard_id, sub_bucket, player_id, revision, payload_json, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(shard_id, player_id) DO UPDATE SET
       revision = excluded.revision,
       payload_json = excluded.payload_json,
       updated_at = excluded.updated_at
     WHERE excluded.revision >= player_saves.revision`,
  )
    .bind(shardId, subBucket, save.playerId, save.revision, JSON.stringify(save), nowMs)
    .run();
}

// ---------------------------------------------------------------------------
// Route Handlers
// ---------------------------------------------------------------------------

function handleHealth(request: Request, env: Env): Response {
  const shardCount = Number(env.SHARD_COUNT ?? DEFAULT_SHARD_COUNT);
  const cf = (request as Request & { cf?: { colo?: string } }).cf;
  return jsonResponse(request, env, {
    ok: true,
    service: 'ironline-edge-sync',
    environment: env.ENVIRONMENT ?? 'development',
    shardCount: Number.isInteger(shardCount) && shardCount > 0 ? shardCount : DEFAULT_SHARD_COUNT,
    subBucketsPerShard: SUB_BUCKET_COUNT,
    totalPartitions:
      (Number.isInteger(shardCount) && shardCount > 0 ? shardCount : DEFAULT_SHARD_COUNT) * SUB_BUCKET_COUNT,
    colo: cf?.colo ?? 'local',
    serverTime: Date.now(),
  });
}

async function handleSync(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (contentLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse(request, env, { ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
  }

  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return jsonResponse(request, env, { ok: false, error: 'BODY_READ_ERROR' }, 400);
  }
  if (bodyText.length > MAX_PAYLOAD_BYTES) {
    return jsonResponse(request, env, { ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_JSON' }, 400);
  }

  const expectedSchema = Number(env.SCHEMA_VERSION ?? '1');
  const validation = validateEnvelope(parsed, expectedSchema);
  if (!validation.ok) {
    return jsonResponse(request, env, { ok: false, error: validation.error }, 400);
  }

  const { envelope } = validation;
  const shardCount = Number(env.SHARD_COUNT ?? DEFAULT_SHARD_COUNT);
  const shardId = computeShardId(envelope.playerId, shardCount);
  const subBucket = computeSubBucket(envelope.playerId);
  const nowMs = Date.now();

  const headersOut: Record<string, string> = {
    'X-Shard-Id': String(shardId),
    'X-Sync-Idempotency': envelope.idempotencyKey,
  };

  // Rate limit per playerId & client IP
  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const maxPerMin = Number(env.RATE_LIMIT_SYNC_PER_MIN ?? '20');
  const playerAllowed = await checkRateLimit(env, env.SYNC_RATE_LIMITER, `sync:p:${envelope.playerId}`, maxPerMin);
  if (!playerAllowed) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: 'RATE_LIMITED', retryAfterSec: 30 },
      429,
      { ...headersOut, 'Retry-After': '30' },
    );
  }
  const ipAllowed = await checkRateLimit(env, env.SYNC_RATE_LIMITER, `sync:ip:${clientIp}`, maxPerMin * 6);
  if (!ipAllowed) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: 'RATE_LIMITED_IP', retryAfterSec: 30 },
      429,
      { ...headersOut, 'Retry-After': '30' },
    );
  }

  // Idempotency replay check (protects against flaky cellular double-sends)
  const idemKey = `idem:${shardId}:${envelope.idempotencyKey}`;
  if (env.SYNC_IDEMPOTENCY) {
    const cached = await env.SYNC_IDEMPOTENCY.get(idemKey);
    if (cached) {
      return jsonResponse(request, env, { ...JSON.parse(cached), deduplicated: true }, 200, headersOut);
    }
  }

  // Load existing authoritative save for this shard/player
  const existing = await loadExistingSave(env, shardId, envelope.playerId);

  // Anti-cheat delta guard
  const antiCheat = checkAntiCheatDeltas(envelope.payload, existing, nowMs, env);
  if (!antiCheat.ok) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        error: 'ANTICHEAT_REJECTED',
        reason: antiCheat.reason,
        shardId,
        serverTime: nowMs,
      },
      422,
      headersOut,
    );
  }

  // CRDT merge so offline progress from multiple devices never conflicts or drops
  const merged = existing ? mergeSavesServerCRDT(existing, envelope.payload) : envelope.payload;

  // Enforce monotonic server mark ceiling
  if (merged.lastMonotonicMark < envelope.payload.lastMonotonicMark) {
    merged.lastMonotonicMark = envelope.payload.lastMonotonicMark;
  }

  // Persist atomically when DB binding is present
  await persistMergedSave(env, shardId, subBucket, merged, nowMs);

  const responsePayload = {
    ok: true,
    accepted: true,
    deduplicated: false,
    shardId,
    subBucket,
    shardMismatchCorrected: envelope.shardId !== shardId,
    revision: merged.revision,
    serverTime: nowMs,
    merged,
  };

  // Record idempotency key asynchronously (doesn't add tail latency to client response)
  if (env.SYNC_IDEMPOTENCY) {
    const ttlSec = Math.max(60, Number(env.IDEMPOTENCY_TTL_SEC ?? '86400'));
    ctx.waitUntil(
      env.SYNC_IDEMPOTENCY.put(idemKey, JSON.stringify(responsePayload), { expirationTtl: ttlSec }),
    );
  }

  return jsonResponse(request, env, responsePayload, 200, headersOut);
}

async function handleValidateReceipt(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_JSON' }, 400);
  }

  if (!raw || typeof raw !== 'object') {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_JSON_OBJECT' }, 400);
  }

  const body = raw as Partial<ReceiptValidationRequest>;
  if (!isNonEmptyString(body.playerId, 128)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_PLAYER_ID' }, 400);
  }
  if (!isNonEmptyString(body.productId, 128)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_PRODUCT_ID' }, 400);
  }
  if (!isNonEmptyString(body.idempotencyKey, 128)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_IDEMPOTENCY_KEY' }, 400);
  }
  if (body.platform !== 'ios' && body.platform !== 'android') {
    return jsonResponse(request, env, { ok: false, error: 'UNSUPPORTED_PLATFORM' }, 400);
  }

  const shardCount = Number(env.SHARD_COUNT ?? DEFAULT_SHARD_COUNT);
  const shardId = computeShardId(body.playerId, shardCount);
  const headersOut: Record<string, string> = {
    'X-Shard-Id': String(shardId),
    'X-Sync-Idempotency': body.idempotencyKey,
  };

  const maxPerMin = Number(env.RATE_LIMIT_RECEIPT_PER_MIN ?? '10');
  const allowed = await checkRateLimit(env, env.RECEIPT_RATE_LIMITER, `rcpt:${body.playerId}`, maxPerMin);
  if (!allowed) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: 'RATE_LIMITED', retryAfterSec: 60 },
      429,
      { ...headersOut, 'Retry-After': '60' },
    );
  }

  // Idempotency replay protection (prevents double-granting consumable gem packs)
  const idemKey = `rcpt:${shardId}:${body.idempotencyKey}`;
  if (env.SYNC_IDEMPOTENCY) {
    const cached = await env.SYNC_IDEMPOTENCY.get(idemKey);
    if (cached) {
      return jsonResponse(request, env, { ...JSON.parse(cached), deduplicated: true }, 200, headersOut);
    }
  }

  const nowMs = Date.now();
  let stubTransactionRef = '';

  if (body.platform === 'ios') {
    // StoreKit 2 JWS structural stub (header.payload.signature)
    // TODO(production): Verify x5c certificate chain against Apple Root CA G3 and check
    // App Store Server API `/inApps/v1/transactions/{transactionId}` with ES256 JWT.
    if (!isNonEmptyString(body.signedTransactionInfo, 16_384)) {
      return jsonResponse(request, env, { ok: false, error: 'MISSING_JWS_TRANSACTION' }, 400, headersOut);
    }
    const parts = body.signedTransactionInfo.split('.');
    if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
      return jsonResponse(request, env, { ok: false, error: 'MALFORMED_STOREKIT2_JWS' }, 400, headersOut);
    }
    stubTransactionRef = `sk2_${fnv1a32(body.signedTransactionInfo).toString(16)}`;
  } else {
    // Google Play Billing v7 Purchase Token structural stub
    // TODO(production): Verify via Google Play Developer API `purchases.products.get` or
    // `purchases.subscriptionsv2.get` using OAuth2 service account stored in Worker Secrets.
    if (!isNonEmptyString(body.purchaseToken, 4_096) || body.purchaseToken.trim().length < 16) {
      return jsonResponse(request, env, { ok: false, error: 'INVALID_PLAY_PURCHASE_TOKEN' }, 400, headersOut);
    }
    stubTransactionRef = `gp_${fnv1a32(`${body.packageName ?? 'com.ironline.tycoon'}:${body.purchaseToken}`).toString(16)}`;
  }

  const responsePayload = {
    ok: true,
    verified: false, // Stub mode: flip to `true` only after live Apple/Google signature verification
    stub: true,
    deduplicated: false,
    platform: body.platform,
    playerId: body.playerId,
    productId: body.productId,
    shardId,
    transactionRef: stubTransactionRef,
    grantStatus: 'pending_store_verification',
    checkedAt: nowMs,
  };

  if (env.SYNC_IDEMPOTENCY) {
    const ttlSec = Math.max(60, Number(env.IDEMPOTENCY_TTL_SEC ?? '86400'));
    ctx.waitUntil(
      env.SYNC_IDEMPOTENCY.put(idemKey, JSON.stringify(responsePayload), { expirationTtl: ttlSec }),
    );
  }

  return jsonResponse(request, env, responsePayload, 200, headersOut);
}

async function handleAdMobSsv(
  request: Request,
  env: Env,
  ctx: ExecutionContextLike,
  url: URL,
): Promise<Response> {
  const params = url.searchParams;

  // Google AdMob Rewarded SSV query parameters
  const adNetwork = params.get('ad_network');
  const adUnit = params.get('ad_unit');
  const rewardAmountRaw = params.get('reward_amount');
  const rewardItem = params.get('reward_item');
  const timestampRaw = params.get('timestamp');
  const transactionId = params.get('transaction_id');
  const userId = params.get('user_id');
  const customDataRaw = params.get('custom_data');
  const signature = params.get('signature');
  const keyId = params.get('key_id');

  // Structural validation of required AdMob SSV callback fields
  if (!isNonEmptyString(adNetwork, 64)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_AD_NETWORK' }, 400);
  }
  if (!isNonEmptyString(adUnit, 128)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_AD_UNIT' }, 400);
  }
  if (!isNonEmptyString(rewardAmountRaw, 32)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_REWARD_AMOUNT' }, 400);
  }
  const rewardAmount = Number(rewardAmountRaw);
  if (!isFiniteNonNeg(rewardAmount)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_REWARD_AMOUNT' }, 400);
  }
  if (!isNonEmptyString(rewardItem, 128)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_REWARD_ITEM' }, 400);
  }
  if (!isNonEmptyString(timestampRaw, 32) || !/^\d+$/.test(timestampRaw)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_TIMESTAMP' }, 400);
  }
  const ssvTimestamp = Number(timestampRaw);
  if (!isFiniteNonNeg(ssvTimestamp)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_TIMESTAMP' }, 400);
  }
  if (!isNonEmptyString(transactionId, 256)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_TRANSACTION_ID' }, 400);
  }
  if (!isNonEmptyString(signature, 2_048)) {
    return jsonResponse(request, env, { ok: false, error: 'MISSING_SIGNATURE' }, 400);
  }
  if (!isNonEmptyString(keyId, 32) || !/^\d+$/.test(keyId)) {
    return jsonResponse(request, env, { ok: false, error: 'INVALID_KEY_ID' }, 400);
  }

  // `user_id` and `custom_data` are optional in AdMob console test pings
  let resolvedUserId: string | null = null;
  if (userId !== null && userId.length > 0) {
    if (!isNonEmptyString(userId, 128)) {
      return jsonResponse(request, env, { ok: false, error: 'INVALID_USER_ID' }, 400);
    }
    resolvedUserId = userId;
  }

  let parsedCustomData: { placementId?: string; ts?: number } | null = null;
  if (customDataRaw !== null && customDataRaw.length > 0) {
    if (customDataRaw.length > 1_024) {
      return jsonResponse(request, env, { ok: false, error: 'CUSTOM_DATA_TOO_LARGE' }, 400);
    }
    try {
      const candidate: unknown = JSON.parse(customDataRaw);
      if (candidate && typeof candidate === 'object') {
        const obj = candidate as { placementId?: unknown; ts?: unknown };
        if (typeof obj.placementId === 'string' && !VALID_SSV_PLACEMENTS.includes(obj.placementId)) {
          return jsonResponse(request, env, { ok: false, error: 'INVALID_PLACEMENT_ID' }, 400);
        }
        parsedCustomData = {
          placementId: typeof obj.placementId === 'string' ? obj.placementId : undefined,
          ts: typeof obj.ts === 'number' && Number.isFinite(obj.ts) ? obj.ts : undefined,
        };
      }
    } catch {
      // Allow opaque/non-JSON custom_data strings from AdMob dashboard verification pings
      parsedCustomData = null;
    }
  }

  const shardCount = Number(env.SHARD_COUNT ?? DEFAULT_SHARD_COUNT);
  const shardId = resolvedUserId ? computeShardId(resolvedUserId, shardCount) : 0;
  const headersOut: Record<string, string> = {
    'X-Shard-Id': String(shardId),
    'X-Sync-Idempotency': transactionId,
  };

  // Rate limit per user_id (when present) and per source IP
  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const maxPerMin = Number(env.RATE_LIMIT_SSV_PER_MIN ?? '20');
  const rateLimitKey = resolvedUserId ? `ssv:u:${resolvedUserId}` : `ssv:ip:${clientIp}`;
  const allowed = await checkRateLimit(env, env.RECEIPT_RATE_LIMITER, rateLimitKey, maxPerMin);
  if (!allowed) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: 'RATE_LIMITED', retryAfterSec: 60 },
      429,
      { ...headersOut, 'Retry-After': '60' },
    );
  }
  const ipAllowed = await checkRateLimit(env, env.RECEIPT_RATE_LIMITER, `ssv:ip:${clientIp}`, maxPerMin * 6);
  if (!ipAllowed) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: 'RATE_LIMITED_IP', retryAfterSec: 60 },
      429,
      { ...headersOut, 'Retry-After': '60' },
    );
  }

  // KV replay idempotency guard (`ssv:${transaction_id}`)
  const ssvKey = `ssv:${transactionId}`;
  if (env.SYNC_IDEMPOTENCY) {
    const cached = await env.SYNC_IDEMPOTENCY.get(ssvKey);
    if (cached) {
      try {
        return jsonResponse(request, env, { ...JSON.parse(cached), deduplicated: true }, 200, headersOut);
      } catch {
        return jsonResponse(
          request,
          env,
          { ok: true, deduplicated: true, transactionId, shardId },
          200,
          headersOut,
        );
      }
    }
  }

  // Extract raw query segment prior to `&signature=` (must not re-encode before verification)
  const rawQuery = url.search.startsWith('?') ? url.search.slice(1) : url.search;
  const sigMarkerIndex = rawQuery.lastIndexOf('&signature=');
  const signedQueryPresent = sigMarkerIndex > 0;
  if (!signedQueryPresent) {
    return jsonResponse(request, env, { ok: false, error: 'MALFORMED_SIGNED_QUERY' }, 400, headersOut);
  }

  // TODO(prod): Implement live Google AdMob SSV ECDSA P-256 verification before crediting rewards:
  //   1. Fetch Google's public verifier keys JSON:
  //      `https://gstatic.com/admob/reward/verifier-keys.json`
  //   2. Cache the parsed `{ keys: Array<{ keyId: number; pem: string; base64: string }> }` in
  //      `env.SYNC_IDEMPOTENCY` (key: `admob:verifier-keys:v1`) and/or isolate memory for <= 24h
  //      (Google rotates keys with overlap; respect Cache-Control max-age capped at 86400s).
  //   3. Match `key.keyId === Number(keyId)`; return HTTP 403 immediately if not found (or refetch once
  //      on cache miss in case of a fresh key rotation).
  //   4. Import the matched SPKI DER bytes (`base64`) via Web Crypto:
  //      `crypto.subtle.importKey('spki', spkiBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])`.
  //   5. Slice the exact unmodified UTF-8 query string strictly before `&signature=`
  //      (`textEncoder.encode(rawQuery.slice(0, sigMarkerIndex))`).
  //   6. Base64url-decode `signature` (`-` -> `+`, `_` -> `/`, pad to multiple of 4).
  //      NOTE: Google AdMob signs with ASN.1 DER-encoded ECDSA (SEQUENCE { INTEGER r, INTEGER s }).
  //      Convert DER `(r, s)` to fixed 64-byte IEEE P1363 `(r || s)` before calling Web Crypto!
  //   7. Call `crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, p1363Sig, signedBytes)`
  //      and reject HTTP 403 on `false` (never credit unverified callbacks).
  //   8. Enforce timestamp freshness window, allow-list production iOS/Android `ad_unit` IDs,
  //      and verify UTC daily cap per `(user_id, placementId)` in `PLAYER_DB` (D1) before granting
  //      hard-currency rewards (e.g., `free_gems_ad` max 5/day).
  //   9. Flip response fields to `verified: true`, `stub: false`, `grantStatus: 'verified'`.

  const nowMs = Date.now();
  const responsePayload = {
    ok: true,
    verified: false, // Stub mode: flip to `true` only after live ECDSA P-256 verification
    stub: true,
    deduplicated: false,
    transactionId,
    adNetwork,
    adUnit,
    rewardAmount,
    rewardItem,
    ssvTimestamp,
    userId: resolvedUserId,
    shardId,
    placementId: parsedCustomData?.placementId ?? null,
    keyId,
    grantStatus: 'pending_ecdsa_verification',
    checkedAt: nowMs,
  };

  if (env.SYNC_IDEMPOTENCY) {
    const ttlSec = Math.max(60, Number(env.IDEMPOTENCY_TTL_SEC ?? '86400'));
    ctx.waitUntil(
      env.SYNC_IDEMPOTENCY.put(ssvKey, JSON.stringify(responsePayload), { expirationTtl: ttlSec }),
    );
  }

  return jsonResponse(request, env, responsePayload, 200, headersOut);
}

// ---------------------------------------------------------------------------
// Worker Entrypoint
// ---------------------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const { pathname } = url;

    try {
      if (request.method === 'GET' && pathname === '/v1/health') {
        return handleHealth(request, env);
      }
      if (request.method === 'POST' && pathname === '/v1/sync') {
        return await handleSync(request, env, ctx);
      }
      if (request.method === 'POST' && pathname === '/v1/validate-receipt') {
        return await handleValidateReceipt(request, env, ctx);
      }
      if (request.method === 'GET' && pathname === '/v1/admob-ssv') {
        return await handleAdMobSsv(request, env, ctx, url);
      }

      return jsonResponse(request, env, { ok: false, error: 'NOT_FOUND', path: pathname }, 404);
    } catch {
      return jsonResponse(request, env, { ok: false, error: 'INTERNAL_EDGE_ERROR' }, 500);
    }
  },
};
