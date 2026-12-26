/**
 * Ironline Tycoon: Rail Empire — Unified Billing & Rewarded Ads Service
 *
 * Platform-clean abstraction providing:
 * 1. Mock browser sandbox adapter (clearly labeled SANDBOX) for local web testing.
 * 2. Apple StoreKit 2 native bridge contract (Capacitor plugin interface).
 * 3. Google Play Billing Library 8+ (latest: 9.2.1, Dec 2026) native bridge contract
 *    (symbol retains legacy `PlayBillingV7*` name for backwards compatibility; v7 deprecated Aug 31, 2026 / ext Nov 1, 2026).
 * 4. AdMob Rewarded Ads bridge contract with SSV customData hook.
 * 5. Receipt validation payload builder matching Cloudflare Worker `/v1/validate-receipt`.
 * 6. Full Restore Purchases workflow + Rewarded Ad cooldown/daily-cap enforcement.
 */

import type { SaveStateV1 } from '../core/types.ts';
import {
  BUNDLE_ID,
  FREE_OFFLINE_CAP_HOURS,
  PRODUCT_CATALOG,
  REWARDED_AD_MAP,
  VIP_OFFLINE_CAP_HOURS,
  VIP_PERMANENT_REVENUE_MULT,
  getProduct,
  getStoreSku,
  resolveProductIdFromStoreSku,
  type ProductDef,
  type ProductId,
  type RewardedAdPlacementId,
  type RewardedAdReward,
  type StorePlatform,
} from './catalog.ts';
import { createAdProvider } from './ads/createAdProvider.ts';
import type { AdPortalId, AdProvider } from './ads/types.ts';

// ---------------------------------------------------------------------------
// Core Billing & Receipt Types
// ---------------------------------------------------------------------------

export type BillingEnvironment = 'sandbox' | 'production' | 'xcode_storekit_test';

export type PurchaseStatus =
  | 'purchased'
  | 'pending'
  | 'cancelled'
  | 'already_owned'
  | 'failed';

export type RewardedAdStatus =
  | 'rewarded'
  | 'bypassed_no_ads'
  | 'dismissed_early'
  | 'cooldown'
  | 'daily_cap_reached'
  | 'no_fill'
  | 'failed';

export interface LocalizedProduct {
  id: ProductId;
  storeSku: string;
  displayName: string;
  description: string;
  formattedPrice: string;
  priceAmountMicros: number;
  currencyCode: string;
  isSandbox: boolean;
  /** Google Play Billing (8+ / 9.2.1) subscription offer token (required when launching sub billing flow). */
  androidOfferToken?: string;
}

/** Normalized entitlement snapshot matching SaveStateV1['entitlements'] + VIP metadata. */
export interface EntitlementSnapshot {
  vipActive: boolean;
  noAds: boolean;
  starterPackOwned: boolean;
  offlineCapHours: number;
  permanentRevenueMult: number;
  vipExpiresAtMs: number | null;
  lastSyncedAtMs: number;
  source: StorePlatform;
  isSandbox: boolean;
}

/** Receipt payload sent from native bridge to BillingService before server validation. */
export interface RawPurchaseProof {
  platform: StorePlatform;
  environment: BillingEnvironment;
  productId: ProductId;
  storeSku: string;
  transactionId: string;
  originalTransactionId?: string;
  purchasedAtMs: number;
  expiresAtMs?: number | null;
  /** Apple StoreKit 2 compact JWS (`Transaction.jwsRepresentation`). */
  jwsRepresentation?: string;
  /** Google Play Billing (8+ / 9.2.1) purchase token (`purchase.getPurchaseToken()`). */
  purchaseToken?: string;
  /** Android package name for Play Developer API lookup. */
  packageName?: string;
  /** Google Play purchase order ID (`GPA.xxxx-...`). */
  orderId?: string;
  /** Whether the store requires acknowledgement (Play Billing non-consumables/subs). */
  needsAcknowledge?: boolean;
  /** Whether the store requires consumption (Play Billing consumables). */
  needsConsume?: boolean;
  /** Raw sandbox metadata when running in mock browser adapter. */
  sandboxNote?: string;
}

export interface PurchaseResult {
  status: PurchaseStatus;
  productId: ProductId;
  isSandbox: boolean;
  statusLabel: string;
  message: string;
  proof?: RawPurchaseProof;
  validationPayload?: ReceiptValidationPayload;
  validationResponse?: ReceiptValidationResponse;
}

export interface RestorePurchasesResult {
  ok: boolean;
  platform: StorePlatform;
  isSandbox: boolean;
  statusLabel: string;
  restoredProductIds: ProductId[];
  proofs: RawPurchaseProof[];
  validationPayloads: ReceiptValidationPayload[];
  entitlements: EntitlementSnapshot;
  message: string;
}

export interface RewardedAdResult {
  status: RewardedAdStatus;
  placementId: RewardedAdPlacementId;
  isSandbox: boolean;
  statusLabel: string;
  message: string;
  reward?: RewardedAdReward;
  remainingDailyViews: number | null;
  cooldownRemainingSec: number;
  ssvVerificationId?: string;
}

// ---------------------------------------------------------------------------
// Cloudflare Worker `/v1/validate-receipt` Contract
// ---------------------------------------------------------------------------

export interface ReceiptValidationPayload {
  schemaVersion: 1;
  endpoint: '/v1/validate-receipt';
  idempotencyKey: string;
  playerId: string;
  appId: string;
  appVersion: string;
  platform: StorePlatform;
  environment: BillingEnvironment;
  productId: ProductId;
  productType: ProductDef['type'];
  storeSku: string;
  transactionId: string;
  originalTransactionId?: string;
  clientTimestampMs: number;
  /** Populated on iOS via StoreKit 2 `Transaction.jwsRepresentation`. */
  apple?: {
    jwsRepresentation: string;
    bundleId: string;
    appAccountToken?: string;
  };
  /** Populated on Android via Play Billing (8+ / 9.2.1) `Purchase.purchaseToken`. */
  google?: {
    packageName: string;
    productId: string;
    purchaseToken: string;
    orderId?: string;
    subscriptionBasePlanId?: string;
  };
  /** Populated ONLY in local browser sandbox mode (rejected by production Worker). */
  sandbox?: {
    simulated: true;
    sandboxToken: string;
    note: string;
  };
}

export interface ReceiptValidationResponse {
  valid: boolean;
  environment: BillingEnvironment;
  productId: ProductId;
  transactionId: string;
  alreadyGranted: boolean;
  revoked: boolean;
  expiresAtMs: number | null;
  entitlements: {
    vipActive: boolean;
    noAds: boolean;
    starterPackOwned: boolean;
  };
  grantedGems: number;
  grantedBoostSeconds: number;
  verifiedAtMs: number;
  serverMessage?: string;
}

/**
 * Builds the exact JSON payload expected by the Ironline Cloudflare Worker
 * `POST /v1/validate-receipt` endpoint.
 */
export function buildReceiptValidationPayload(params: {
  proof: RawPurchaseProof;
  playerId: string;
  appVersion?: string;
  appAccountToken?: string;
  idempotencyKey?: string;
  nowMs?: number;
}): ReceiptValidationPayload {
  const { proof, playerId } = params;
  const product = getProduct(proof.productId);
  const nowMs = params.nowMs ?? Date.now();
  const idempotencyKey =
    params.idempotencyKey ??
    `rcpt_${proof.platform}_${proof.transactionId}_${playerId.slice(0, 12)}`;

  const payload: ReceiptValidationPayload = {
    schemaVersion: 1,
    endpoint: '/v1/validate-receipt',
    idempotencyKey,
    playerId,
    appId: BUNDLE_ID,
    appVersion: params.appVersion ?? '1.0.0',
    platform: proof.platform,
    environment: proof.environment,
    productId: proof.productId,
    productType: product.type,
    storeSku: proof.storeSku,
    transactionId: proof.transactionId,
    originalTransactionId: proof.originalTransactionId,
    clientTimestampMs: nowMs,
  };

  if (proof.platform === 'ios' && proof.jwsRepresentation) {
    payload.apple = {
      jwsRepresentation: proof.jwsRepresentation,
      bundleId: BUNDLE_ID,
      appAccountToken: params.appAccountToken,
    };
  } else if (proof.platform === 'android' && proof.purchaseToken) {
    payload.google = {
      packageName: proof.packageName ?? BUNDLE_ID,
      productId: proof.storeSku,
      purchaseToken: proof.purchaseToken,
      orderId: proof.orderId,
      subscriptionBasePlanId: product.androidBasePlanId,
    };
  } else {
    payload.sandbox = {
      simulated: true,
      sandboxToken: proof.jwsRepresentation ?? proof.purchaseToken ?? `sbx_${proof.transactionId}`,
      note:
        proof.sandboxNote ??
        'SANDBOX_MOCK_RECEIPT — Valid for local testing only; rejected in production Worker.',
    };
  }

  return payload;
}

/**
 * Posts a validation payload to the Cloudflare Worker `/v1/validate-receipt` endpoint.
 * Includes timeout abort protection so mobile connections never hang the UI.
 */
export async function validateReceiptWithEdgeWorker(
  payload: ReceiptValidationPayload,
  options: {
    baseUrl: string;
    authToken?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<ReceiptValidationResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  const fetchFn = options.fetchImpl ?? fetch;

  try {
    const url = `${options.baseUrl.replace(/\/$/, '')}${payload.endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': payload.idempotencyKey,
    };
    if (options.authToken) {
      headers.Authorization = `Bearer ${options.authToken}`;
    }

    const res = await fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => '');
      throw new Error(`Receipt validation HTTP ${res.status}: ${errorText || res.statusText}`);
    }

    return (await res.json()) as ReceiptValidationResponse;
  } finally {
    clearTimeout(timeoutId);
  }
}

// ---------------------------------------------------------------------------
// Native Bridge Contracts (Apple StoreKit 2 & Google Play Billing 8+ / 9.2.1)
// ---------------------------------------------------------------------------

/**
 * Native Swift Capacitor plugin contract wrapping **Apple StoreKit 2** (`import StoreKit`).
 * Implement this plugin in `ios/App/App/Plugins/StoreKit2BillingPlugin.swift`.
 */
export interface StoreKit2TransactionDTO {
  /** StoreKit 2 `Transaction.id` encoded as string (64-bit safe). */
  transactionId: string;
  /** StoreKit 2 `Transaction.originalID` encoded as string. */
  originalTransactionId: string;
  /** App Store Connect product ID (`com.ironlinestudio.railempire.*`). */
  productId: string;
  /** Compact signed JWS from `verificationResult.jwsRepresentation`. */
  jwsRepresentation: string;
  /** Epoch milliseconds of `transaction.purchaseDate`. */
  purchaseDateMs: number;
  /** Epoch milliseconds of `transaction.expirationDate` for auto-renewable subscriptions. */
  expirationDateMs: number | null;
  /** True if `transaction.revocationDate != nil`. */
  isRevoked: boolean;
  /** True if StoreKit returned `.unverified(...)`. */
  jwsVerifiedLocally: boolean;
  /** StoreKit 2 `environment` (`sandbox` | `production` | `xcode`). */
  environment: 'sandbox' | 'production' | 'xcode';
}

export interface StoreKit2ProductDTO {
  productId: string;
  displayName: string;
  description: string;
  displayPrice: string;
  priceDecimal: number;
  currencyCode: string;
}

export interface StoreKit2BridgeContract {
  /** Maps to `try await Product.products(for: productIds)`. */
  fetchProducts(options: { productIds: string[] }): Promise<{ products: StoreKit2ProductDTO[] }>;
  /**
   * Maps to `try await product.purchase(options: [.appAccountToken(uuid)])`.
   * Must NOT call `transaction.finish()` until JS confirms server validation via `finishTransaction`.
   */
  purchase(options: {
    productId: string;
    appAccountToken?: string;
  }): Promise<{
    status: 'success' | 'pending' | 'userCancelled' | 'failed';
    transaction?: StoreKit2TransactionDTO;
    errorMessage?: string;
  }>;
  /** Maps to iterating `Transaction.currentEntitlements`. */
  currentEntitlements(): Promise<{ transactions: StoreKit2TransactionDTO[] }>;
  /** Maps to `try await AppStore.sync()` followed by `Transaction.currentEntitlements`. */
  syncAndRestore(): Promise<{ transactions: StoreKit2TransactionDTO[] }>;
  /** Maps to `await transaction.finish()` — invoke ONLY after `/v1/validate-receipt` succeeds. */
  finishTransaction(options: { transactionId: string }): Promise<{ finished: boolean }>;
  /** Optional helper for opening native Apple subscription management sheet. */
  showManageSubscriptions(): Promise<void>;
}

/**
 * Native Kotlin Capacitor plugin contract wrapping **Google Play Billing Library 8+**
 * (target **`com.android.billingclient:billing-ktx:9.2.1`**, Dec 2026).
 *
 * Deprecation note: Play Billing Library 7 hit its cutoff on Aug 31, 2026 (extension
 * deadline Nov 1, 2026). Implement the Kotlin plugin against **8+ / 9.2.1** using
 * `enableAutoServiceReconnection()` and `QueryProductDetailsResult.unfetchedProductList`.
 * The TS symbol keeps the `PlayBillingV7*` name solely for backwards compatibility.
 *
 * See `docs/MONETIZATION_AND_BILLING.md` §6 for the v7 → v8 → v9 migration path.
 */
export interface PlayBillingV7PurchaseDTO {
  orderId?: string;
  packageName: string;
  /** First element of `purchase.products`. */
  productId: string;
  /** Opaque token from `purchase.purchaseToken` for server verification & ack/consume. */
  purchaseToken: string;
  purchaseTimeMs: number;
  /** Play Billing `Purchase.PurchaseState`: 1 = PURCHASED, 2 = PENDING, 0 = UNSPECIFIED. */
  purchaseState: 'PURCHASED' | 'PENDING' | 'UNSPECIFIED';
  isAcknowledged: boolean;
  isAutoRenewing: boolean;
  obfuscatedAccountId?: string;
}

export interface PlayBillingV7ProductDTO {
  productId: string;
  productType: 'inapp' | 'subs';
  title: string;
  description: string;
  formattedPrice: string;
  priceAmountMicros: number;
  priceCurrencyCode: string;
  /** Base plan / offer token required by `BillingFlowParams.ProductDetailsParams.setOfferToken()`. */
  offerToken?: string;
}

export interface PlayBillingV7BridgeContract {
  /** Ensures `BillingClient.startConnection()` is ready. */
  connect(): Promise<{ connected: boolean; billingResultCode: number }>;
  /** Maps to `BillingClient.queryProductDetailsAsync()` for `INAPP` and `SUBS`. */
  queryProducts(options: {
    inAppProductIds: string[];
    subscriptionProductIds: string[];
  }): Promise<{ products: PlayBillingV7ProductDTO[] }>;
  /** Maps to `BillingClient.launchBillingFlow()` using `obfuscatedAccountId`. */
  launchBillingFlow(options: {
    productId: string;
    productType: 'inapp' | 'subs';
    offerToken?: string;
    obfuscatedAccountId?: string;
  }): Promise<{
    billingResultCode: number;
    status: 'purchased' | 'pending' | 'cancelled' | 'already_owned' | 'failed';
    purchase?: PlayBillingV7PurchaseDTO;
    debugMessage?: string;
  }>;
  /** Maps to `BillingClient.queryPurchasesAsync()` across both `INAPP` and `SUBS`. */
  queryPurchases(): Promise<{ purchases: PlayBillingV7PurchaseDTO[] }>;
  /**
   * Maps to `BillingClient.acknowledgePurchase()` — Google refunds unacknowledged
   * non-consumables & subscriptions automatically after 3 days!
   */
  acknowledgePurchase(options: { purchaseToken: string }): Promise<{ acknowledged: boolean; billingResultCode: number }>;
  /** Maps to `BillingClient.consumeAsync()` for consumable gem packs. */
  consumePurchase(options: { purchaseToken: string }): Promise<{ consumed: boolean; billingResultCode: number }>;
}

/**
 * Native Capacitor plugin contract wrapping Google AdMob Rewarded Ads + UMP Consent.
 */
export interface AdMobRewardedBridgeContract {
  initialize(options: { requestConsent: boolean }): Promise<{ initialized: boolean; canRequestAds: boolean }>;
  isRewardedReady(options: { adUnitId: string }): Promise<{ ready: boolean }>;
  preloadRewarded(options: { adUnitId: string }): Promise<{ loaded: boolean }>;
  showRewarded(options: {
    adUnitId: string;
    placementId: RewardedAdPlacementId;
    /** Forwarded to AdMob Server-Side Verification (SSV) callback. */
    serverSideVerificationUserId?: string;
    serverSideVerificationCustomData?: string;
  }): Promise<{
    status: 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';
    ssvVerificationId?: string;
    errorMessage?: string;
  }>;
}

/** Optional Capacitor global bridge declaration (zero runtime coupling when absent). */
interface CapacitorGlobal {
  getPlatform?: () => 'ios' | 'android' | 'web';
  Plugins?: {
    StoreKit2Billing?: StoreKit2BridgeContract;
    PlayBillingV7?: PlayBillingV7BridgeContract;
    AdMobRewarded?: AdMobRewardedBridgeContract;
  };
}

// ---------------------------------------------------------------------------
// Adapter Interfaces
// ---------------------------------------------------------------------------

export interface BillingAdapter {
  readonly platform: StorePlatform;
  readonly isSandbox: boolean;
  readonly environment: BillingEnvironment;
  initialize(): Promise<void>;
  loadCatalog(): Promise<LocalizedProduct[]>;
  purchase(productId: ProductId, playerId: string, appAccountToken?: string): Promise<PurchaseResult>;
  restorePurchases(playerId: string): Promise<{
    proofs: RawPurchaseProof[];
    entitlements: EntitlementSnapshot;
  }>;
  finalizePurchase(proof: RawPurchaseProof): Promise<void>;
}

export interface RewardedAdAdapter {
  readonly platform: StorePlatform;
  readonly isSandbox: boolean;
  initialize(): Promise<void>;
  isReady(placementId: RewardedAdPlacementId): Promise<boolean>;
  show(
    placementId: RewardedAdPlacementId,
    playerId: string,
    onProgress?: (pct: number) => void,
  ): Promise<{
    status: 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';
    ssvVerificationId?: string;
    message: string;
  }>;
}

// ---------------------------------------------------------------------------
// Safe Storage Helper (Works in Browser, Private Mode, and Node/Vitest)
// ---------------------------------------------------------------------------

function safeGetItem(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private-mode errors in sandbox helper
  }
}

// ---------------------------------------------------------------------------
// 1. Mock Browser Sandbox Billing & Ad Adapters
// ---------------------------------------------------------------------------

const SANDBOX_STORAGE_KEY = 'ironline_sandbox_billing_v1';

interface SandboxPersistedState {
  ownedNonConsumables: ProductId[];
  vipExpiresAtMs: number | null;
  purchaseCounter: number;
}

export interface MockSandboxOptions {
  /** Artificial checkout latency in ms (default 350ms for realistic UI testing). */
  checkoutDelayMs?: number;
  /** Artificial rewarded video duration in ms (default 1200ms in browser sandbox). */
  adDurationMs?: number;
  /** Optional hook to confirm sandbox dialog in custom UI instead of auto-approving. */
  confirmSandboxPurchase?: (product: ProductDef) => Promise<'approve' | 'cancel'>;
  /** Optional flag to simulate ad no-fill or dismissal for QA testing. */
  simulateAdOutcome?: 'rewarded' | 'dismissed_early' | 'no_fill';
}

export class MockSandboxBillingAdapter implements BillingAdapter {
  readonly platform: StorePlatform = 'sandbox';
  readonly isSandbox = true;
  readonly environment: BillingEnvironment = 'sandbox';

  private state: SandboxPersistedState;
  private readonly options: MockSandboxOptions;

  constructor(options: MockSandboxOptions = {}) {
    this.options = options;
    this.state = this.loadState();
  }

  private loadState(): SandboxPersistedState {
    const raw = safeGetItem(SANDBOX_STORAGE_KEY);
    if (!raw) {
      return { ownedNonConsumables: [], vipExpiresAtMs: null, purchaseCounter: 0 };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<SandboxPersistedState>;
      return {
        ownedNonConsumables: Array.isArray(parsed.ownedNonConsumables)
          ? (parsed.ownedNonConsumables as ProductId[])
          : [],
        vipExpiresAtMs: typeof parsed.vipExpiresAtMs === 'number' ? parsed.vipExpiresAtMs : null,
        purchaseCounter: typeof parsed.purchaseCounter === 'number' ? parsed.purchaseCounter : 0,
      };
    } catch {
      return { ownedNonConsumables: [], vipExpiresAtMs: null, purchaseCounter: 0 };
    }
  }

  private saveState(): void {
    safeSetItem(SANDBOX_STORAGE_KEY, JSON.stringify(this.state));
  }

  async initialize(): Promise<void> {
    // Nothing async needed for browser sandbox.
  }

  async loadCatalog(): Promise<LocalizedProduct[]> {
    return PRODUCT_CATALOG.map((p) => ({
      id: p.id,
      storeSku: p.id,
      displayName: p.displayName,
      description: p.description,
      formattedPrice: `${p.fallbackFormattedPrice} (SANDBOX)`,
      priceAmountMicros: Math.round(p.referencePriceUsd * 1_000_000),
      currencyCode: 'USD',
      isSandbox: true,
    }));
  }

  async purchase(productId: ProductId, playerId: string): Promise<PurchaseResult> {
    const product = getProduct(productId);

    if (
      product.oneTimeOnly &&
      this.state.ownedNonConsumables.includes(productId)
    ) {
      return {
        status: 'already_owned',
        productId,
        isSandbox: true,
        statusLabel: 'SANDBOX • ALREADY OWNED',
        message: `[SANDBOX] ${product.displayName} is already owned. Use Restore Purchases to resync.`,
      };
    }

    if (this.options.confirmSandboxPurchase) {
      const decision = await this.options.confirmSandboxPurchase(product);
      if (decision === 'cancel') {
        return {
          status: 'cancelled',
          productId,
          isSandbox: true,
          statusLabel: 'SANDBOX • CANCELLED',
          message: `[SANDBOX] Simulated checkout cancelled for ${product.displayName}.`,
        };
      }
    }

    const delayMs = this.options.checkoutDelayMs ?? 350;
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    this.state.purchaseCounter += 1;
    const nowMs = Date.now();
    const txId = `sbx_tx_${nowMs}_${this.state.purchaseCounter}`;
    let expiresAtMs: number | null = null;

    if (product.type === 'non_consumable') {
      if (!this.state.ownedNonConsumables.includes(productId)) {
        this.state.ownedNonConsumables.push(productId);
      }
    } else if (product.type === 'auto_renewable_subscription') {
      const baseMs = Math.max(nowMs, this.state.vipExpiresAtMs ?? 0);
      expiresAtMs = baseMs + 30 * 24 * 60 * 60 * 1000;
      this.state.vipExpiresAtMs = expiresAtMs;
    }

    this.saveState();

    const proof: RawPurchaseProof = {
      platform: 'sandbox',
      environment: 'sandbox',
      productId,
      storeSku: productId,
      transactionId: txId,
      originalTransactionId: txId,
      purchasedAtMs: nowMs,
      expiresAtMs,
      jwsRepresentation: `sandbox.jws.${btoa(`${productId}:${txId}:${playerId}`).replace(/=+$/, '')}`,
      sandboxNote: 'SANDBOX_SIMULATED_CHECKOUT — No real money charged.',
    };

    const validationPayload = buildReceiptValidationPayload({ proof, playerId, nowMs });

    return {
      status: 'purchased',
      productId,
      isSandbox: true,
      statusLabel: 'SANDBOX • TEST PURCHASE',
      message: `[SANDBOX] Simulated purchase succeeded for ${product.displayName}. No real charge occurred.`,
      proof,
      validationPayload,
    };
  }

  async restorePurchases(playerId: string): Promise<{
    proofs: RawPurchaseProof[];
    entitlements: EntitlementSnapshot;
  }> {
    const nowMs = Date.now();
    const proofs: RawPurchaseProof[] = [];

    for (const id of this.state.ownedNonConsumables) {
      const txId = `sbx_restore_${id}`;
      proofs.push({
        platform: 'sandbox',
        environment: 'sandbox',
        productId: id,
        storeSku: id,
        transactionId: txId,
        originalTransactionId: txId,
        purchasedAtMs: nowMs,
        jwsRepresentation: `sandbox.restore.${btoa(`${id}:${playerId}`).replace(/=+$/, '')}`,
        sandboxNote: 'SANDBOX_RESTORED_NON_CONSUMABLE',
      });
    }

    const vipActive = (this.state.vipExpiresAtMs ?? 0) > nowMs;
    if (vipActive) {
      const txId = 'sbx_restore_vip_rail_baron_monthly';
      proofs.push({
        platform: 'sandbox',
        environment: 'sandbox',
        productId: 'vip_rail_baron_monthly',
        storeSku: 'vip_rail_baron_monthly',
        transactionId: txId,
        originalTransactionId: txId,
        purchasedAtMs: nowMs,
        expiresAtMs: this.state.vipExpiresAtMs,
        jwsRepresentation: `sandbox.restore.${btoa(`vip:${playerId}`).replace(/=+$/, '')}`,
        sandboxNote: 'SANDBOX_RESTORED_SUBSCRIPTION',
      });
    }

    const entitlements = deriveEntitlementSnapshot({
      vipActive,
      noAds: this.state.ownedNonConsumables.includes('no_ads_pass'),
      starterPackOwned: this.state.ownedNonConsumables.includes('starter_express'),
      vipExpiresAtMs: vipActive ? this.state.vipExpiresAtMs : null,
      source: 'sandbox',
      isSandbox: true,
    });

    return { proofs, entitlements };
  }

  async finalizePurchase(_proof: RawPurchaseProof): Promise<void> {
    // Sandbox purchases are already persisted locally.
  }

  /** Helper for QA reset button in sandbox mode. */
  resetSandboxState(): void {
    this.state = { ownedNonConsumables: [], vipExpiresAtMs: null, purchaseCounter: 0 };
    this.saveState();
  }
}

export class MockSandboxAdAdapter implements RewardedAdAdapter {
  readonly platform: StorePlatform = 'sandbox';
  readonly isSandbox = true;
  private readonly options: MockSandboxOptions;

  constructor(options: MockSandboxOptions = {}) {
    this.options = options;
  }

  async initialize(): Promise<void> {
    // No SDK initialization required in browser sandbox.
  }

  async isReady(_placementId: RewardedAdPlacementId): Promise<boolean> {
    return this.options.simulateAdOutcome !== 'no_fill';
  }

  async show(
    placementId: RewardedAdPlacementId,
    playerId: string,
    onProgress?: (pct: number) => void,
  ): Promise<{
    status: 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';
    ssvVerificationId?: string;
    message: string;
  }> {
    if (this.options.simulateAdOutcome === 'no_fill') {
      return {
        status: 'no_fill',
        message: 'No video available right now. Please try again shortly.',
      };
    }

    const durationMs = this.options.adDurationMs ?? 1200;
    const steps = 4;
    for (let i = 1; i <= steps; i++) {
      await new Promise((r) => setTimeout(r, Math.max(0, durationMs / steps)));
      onProgress?.(Math.round((i / steps) * 100));
    }

    if (this.options.simulateAdOutcome === 'dismissed_early') {
      return {
        status: 'dismissed_early',
        message: 'Watch the full video to earn the reward.',
      };
    }

    return {
      status: 'rewarded',
      ssvVerificationId: `sbx_ssv_${placementId}_${Date.now()}_${playerId.slice(0, 8)}`,
      message: 'Reward earned!',
    };
  }
}

// ---------------------------------------------------------------------------
// 2. Apple StoreKit 2 Native Bridge Adapter
// ---------------------------------------------------------------------------

export class StoreKit2BillingAdapter implements BillingAdapter {
  readonly platform: StorePlatform = 'ios';
  readonly isSandbox = false;
  readonly environment: BillingEnvironment = 'production';
  private readonly bridge: StoreKit2BridgeContract;

  constructor(bridge: StoreKit2BridgeContract) {
    this.bridge = bridge;
  }

  async initialize(): Promise<void> {
    // StoreKit 2 listens to Transaction.updates natively on app launch.
  }

  async loadCatalog(): Promise<LocalizedProduct[]> {
    const productIds = PRODUCT_CATALOG.map((p) => p.storeIds.ios);
    const { products } = await this.bridge.fetchProducts({ productIds });

    const localized: LocalizedProduct[] = [];
    for (const dto of products) {
      const canonicalId = resolveProductIdFromStoreSku(dto.productId);
      if (!canonicalId) continue;
      localized.push({
        id: canonicalId,
        storeSku: dto.productId,
        displayName: dto.displayName,
        description: dto.description,
        formattedPrice: dto.displayPrice,
        priceAmountMicros: Math.round(dto.priceDecimal * 1_000_000),
        currencyCode: dto.currencyCode,
        isSandbox: false,
      });
    }
    return localized;
  }

  async purchase(
    productId: ProductId,
    playerId: string,
    appAccountToken?: string,
  ): Promise<PurchaseResult> {
    const storeSku = getStoreSku(productId, 'ios');
    const res = await this.bridge.purchase({ productId: storeSku, appAccountToken });

    if (res.status === 'userCancelled') {
      return {
        status: 'cancelled',
        productId,
        isSandbox: false,
        statusLabel: 'APP STORE • CANCELLED',
        message: 'Purchase cancelled.',
      };
    }

    if (res.status === 'pending') {
      return {
        status: 'pending',
        productId,
        isSandbox: false,
        statusLabel: 'APP STORE • PENDING',
        message: 'Purchase pending approval (e.g., Ask to Buy). It will unlock automatically once approved.',
      };
    }

    if (res.status !== 'success' || !res.transaction) {
      return {
        status: 'failed',
        productId,
        isSandbox: false,
        statusLabel: 'APP STORE • FAILED',
        message: res.errorMessage ?? 'Unable to complete App Store purchase.',
      };
    }

    const tx = res.transaction;
    const proof: RawPurchaseProof = {
      platform: 'ios',
      environment: tx.environment === 'production' ? 'production' : tx.environment === 'xcode' ? 'xcode_storekit_test' : 'sandbox',
      productId,
      storeSku: tx.productId,
      transactionId: tx.transactionId,
      originalTransactionId: tx.originalTransactionId,
      purchasedAtMs: tx.purchaseDateMs,
      expiresAtMs: tx.expirationDateMs,
      jwsRepresentation: tx.jwsRepresentation,
    };

    const validationPayload = buildReceiptValidationPayload({
      proof,
      playerId,
      appAccountToken,
    });

    return {
      status: 'purchased',
      productId,
      isSandbox: proof.environment !== 'production',
      statusLabel: 'APP STORE • VERIFYING',
      message: 'Purchase confirmed by Apple. Verifying receipt...',
      proof,
      validationPayload,
    };
  }

  async restorePurchases(_playerId: string): Promise<{
    proofs: RawPurchaseProof[];
    entitlements: EntitlementSnapshot;
  }> {
    const { transactions } = await this.bridge.syncAndRestore();
    const nowMs = Date.now();
    const proofs: RawPurchaseProof[] = [];

    let vipActive = false;
    let vipExpiresAtMs: number | null = null;
    let noAds = false;
    let starterPackOwned = false;

    for (const tx of transactions) {
      if (tx.isRevoked) continue;
      const canonicalId = resolveProductIdFromStoreSku(tx.productId);
      if (!canonicalId) continue;

      if (canonicalId === 'no_ads_pass') noAds = true;
      if (canonicalId === 'starter_express') starterPackOwned = true;
      if (canonicalId === 'vip_rail_baron_monthly') {
        const active = tx.expirationDateMs === null || tx.expirationDateMs > nowMs;
        if (active) {
          vipActive = true;
          vipExpiresAtMs = tx.expirationDateMs;
        }
      }

      proofs.push({
        platform: 'ios',
        environment: tx.environment === 'production' ? 'production' : tx.environment === 'xcode' ? 'xcode_storekit_test' : 'sandbox',
        productId: canonicalId,
        storeSku: tx.productId,
        transactionId: tx.transactionId,
        originalTransactionId: tx.originalTransactionId,
        purchasedAtMs: tx.purchaseDateMs,
        expiresAtMs: tx.expirationDateMs,
        jwsRepresentation: tx.jwsRepresentation,
      });
    }

    return {
      proofs,
      entitlements: deriveEntitlementSnapshot({
        vipActive,
        noAds,
        starterPackOwned,
        vipExpiresAtMs,
        source: 'ios',
        isSandbox: false,
      }),
    };
  }

  async finalizePurchase(proof: RawPurchaseProof): Promise<void> {
    await this.bridge.finishTransaction({ transactionId: proof.transactionId });
  }
}

// ---------------------------------------------------------------------------
// 3. Google Play Billing Library 8+ / 9.2.1 Native Bridge Adapter
//    (retains PlayBillingV7BillingAdapter symbol name for backwards compatibility)
// ---------------------------------------------------------------------------

export class PlayBillingV7BillingAdapter implements BillingAdapter {
  readonly platform: StorePlatform = 'android';
  readonly isSandbox = false;
  readonly environment: BillingEnvironment = 'production';
  private readonly bridge: PlayBillingV7BridgeContract;
  private offerTokens = new Map<ProductId, string>();

  constructor(bridge: PlayBillingV7BridgeContract) {
    this.bridge = bridge;
  }

  async initialize(): Promise<void> {
    await this.bridge.connect();
  }

  async loadCatalog(): Promise<LocalizedProduct[]> {
    const inAppProductIds = PRODUCT_CATALOG.filter((p) => p.type !== 'auto_renewable_subscription').map(
      (p) => p.storeIds.android,
    );
    const subscriptionProductIds = PRODUCT_CATALOG.filter(
      (p) => p.type === 'auto_renewable_subscription',
    ).map((p) => p.storeIds.android);

    const { products } = await this.bridge.queryProducts({
      inAppProductIds,
      subscriptionProductIds,
    });

    const localized: LocalizedProduct[] = [];
    for (const dto of products) {
      const canonicalId = resolveProductIdFromStoreSku(dto.productId);
      if (!canonicalId) continue;
      if (dto.offerToken) {
        this.offerTokens.set(canonicalId, dto.offerToken);
      }
      localized.push({
        id: canonicalId,
        storeSku: dto.productId,
        displayName: dto.title,
        description: dto.description,
        formattedPrice: dto.formattedPrice,
        priceAmountMicros: dto.priceAmountMicros,
        currencyCode: dto.priceCurrencyCode,
        isSandbox: false,
        androidOfferToken: dto.offerToken,
      });
    }
    return localized;
  }

  async purchase(
    productId: ProductId,
    playerId: string,
    appAccountToken?: string,
  ): Promise<PurchaseResult> {
    const product = getProduct(productId);
    const storeSku = getStoreSku(productId, 'android');
    const productType = product.type === 'auto_renewable_subscription' ? 'subs' : 'inapp';

    const res = await this.bridge.launchBillingFlow({
      productId: storeSku,
      productType,
      offerToken: this.offerTokens.get(productId),
      obfuscatedAccountId: appAccountToken ?? playerId,
    });

    if (res.status === 'cancelled') {
      return {
        status: 'cancelled',
        productId,
        isSandbox: false,
        statusLabel: 'GOOGLE PLAY • CANCELLED',
        message: 'Purchase cancelled.',
      };
    }

    if (res.status === 'already_owned') {
      return {
        status: 'already_owned',
        productId,
        isSandbox: false,
        statusLabel: 'GOOGLE PLAY • ALREADY OWNED',
        message: 'You already own this item. Tap Restore Purchases to resync.',
      };
    }

    if (res.status === 'pending' || res.purchase?.purchaseState === 'PENDING') {
      return {
        status: 'pending',
        productId,
        isSandbox: false,
        statusLabel: 'GOOGLE PLAY • PENDING',
        message: 'Payment pending in Google Play. Rewards will unlock once payment clears.',
      };
    }

    if (res.status !== 'purchased' || !res.purchase) {
      return {
        status: 'failed',
        productId,
        isSandbox: false,
        statusLabel: 'GOOGLE PLAY • FAILED',
        message: res.debugMessage ?? `Google Play billing error (code ${res.billingResultCode}).`,
      };
    }

    const p = res.purchase;
    const isConsumable = product.type === 'consumable';
    const proof: RawPurchaseProof = {
      platform: 'android',
      environment: 'production',
      productId,
      storeSku: p.productId,
      transactionId: p.orderId ?? p.purchaseToken.slice(0, 32),
      purchasedAtMs: p.purchaseTimeMs,
      purchaseToken: p.purchaseToken,
      packageName: p.packageName,
      orderId: p.orderId,
      needsAcknowledge: !isConsumable && !p.isAcknowledged,
      needsConsume: isConsumable,
    };

    const validationPayload = buildReceiptValidationPayload({ proof, playerId });

    return {
      status: 'purchased',
      productId,
      isSandbox: false,
      statusLabel: 'GOOGLE PLAY • VERIFYING',
      message: 'Purchase received from Google Play. Verifying token...',
      proof,
      validationPayload,
    };
  }

  async restorePurchases(_playerId: string): Promise<{
    proofs: RawPurchaseProof[];
    entitlements: EntitlementSnapshot;
  }> {
    const { purchases } = await this.bridge.queryPurchases();
    const proofs: RawPurchaseProof[] = [];

    let vipActive = false;
    let noAds = false;
    let starterPackOwned = false;

    for (const p of purchases) {
      if (p.purchaseState !== 'PURCHASED') continue;
      const canonicalId = resolveProductIdFromStoreSku(p.productId);
      if (!canonicalId) continue;

      const product = getProduct(canonicalId);
      if (canonicalId === 'no_ads_pass') noAds = true;
      if (canonicalId === 'starter_express') starterPackOwned = true;
      if (canonicalId === 'vip_rail_baron_monthly') vipActive = true;

      proofs.push({
        platform: 'android',
        environment: 'production',
        productId: canonicalId,
        storeSku: p.productId,
        transactionId: p.orderId ?? p.purchaseToken.slice(0, 32),
        purchasedAtMs: p.purchaseTimeMs,
        purchaseToken: p.purchaseToken,
        packageName: p.packageName,
        orderId: p.orderId,
        needsAcknowledge: product.type !== 'consumable' && !p.isAcknowledged,
        needsConsume: product.type === 'consumable',
      });
    }

    return {
      proofs,
      entitlements: deriveEntitlementSnapshot({
        vipActive,
        noAds,
        starterPackOwned,
        vipExpiresAtMs: null, // Authoritative expiry supplied by `/v1/validate-receipt`
        source: 'android',
        isSandbox: false,
      }),
    };
  }

  async finalizePurchase(proof: RawPurchaseProof): Promise<void> {
    if (!proof.purchaseToken) return;
    if (proof.needsConsume) {
      await this.bridge.consumePurchase({ purchaseToken: proof.purchaseToken });
    } else if (proof.needsAcknowledge) {
      await this.bridge.acknowledgePurchase({ purchaseToken: proof.purchaseToken });
    }
  }
}

// ---------------------------------------------------------------------------
// 4. AdMob Rewarded Native Bridge Adapter
// ---------------------------------------------------------------------------

export class AdMobRewardedAdAdapter implements RewardedAdAdapter {
  readonly platform: StorePlatform;
  readonly isSandbox = false;
  private readonly bridge: AdMobRewardedBridgeContract;

  constructor(platform: 'ios' | 'android', bridge: AdMobRewardedBridgeContract) {
    this.platform = platform;
    this.bridge = bridge;
  }

  async initialize(): Promise<void> {
    await this.bridge.initialize({ requestConsent: true });
  }

  private getAdUnitId(placementId: RewardedAdPlacementId): string {
    const def = REWARDED_AD_MAP[placementId];
    return this.platform === 'ios' ? def.adUnitIds.ios : def.adUnitIds.android;
  }

  async isReady(placementId: RewardedAdPlacementId): Promise<boolean> {
    const adUnitId = this.getAdUnitId(placementId);
    const { ready } = await this.bridge.isRewardedReady({ adUnitId });
    return ready;
  }

  async show(
    placementId: RewardedAdPlacementId,
    playerId: string,
  ): Promise<{
    status: 'rewarded' | 'dismissed_early' | 'no_fill' | 'failed';
    ssvVerificationId?: string;
    message: string;
  }> {
    const adUnitId = this.getAdUnitId(placementId);
    const res = await this.bridge.showRewarded({
      adUnitId,
      placementId,
      serverSideVerificationUserId: playerId,
      serverSideVerificationCustomData: JSON.stringify({ placementId, ts: Date.now() }),
    });

    // Preload next ad opportunistically in background.
    this.bridge.preloadRewarded({ adUnitId }).catch(() => {});

    return {
      status: res.status,
      ssvVerificationId: res.ssvVerificationId,
      message:
        res.status === 'rewarded'
          ? 'Reward earned!'
          : res.errorMessage ?? 'Video ended before reward was earned.',
    };
  }
}

// ---------------------------------------------------------------------------
// Entitlement Derivation & Unified BillingService Facade
// ---------------------------------------------------------------------------

export function deriveEntitlementSnapshot(input: {
  vipActive: boolean;
  noAds: boolean;
  starterPackOwned: boolean;
  vipExpiresAtMs: number | null;
  source: StorePlatform;
  isSandbox: boolean;
}): EntitlementSnapshot {
  return {
    vipActive: input.vipActive,
    noAds: input.noAds,
    starterPackOwned: input.starterPackOwned,
    offlineCapHours: input.vipActive ? VIP_OFFLINE_CAP_HOURS : FREE_OFFLINE_CAP_HOURS,
    permanentRevenueMult: input.vipActive ? VIP_PERMANENT_REVENUE_MULT : 1,
    vipExpiresAtMs: input.vipExpiresAtMs,
    lastSyncedAtMs: Date.now(),
    source: input.source,
    isSandbox: input.isSandbox,
  };
}

export interface BillingServiceConfig {
  /** Optional Cloudflare Worker origin (e.g., https://api.ironlinetycoon.com). */
  validationBaseUrl?: string;
  appVersion?: string;
  sandboxOptions?: MockSandboxOptions;
  customBillingAdapter?: BillingAdapter;
  customAdAdapter?: RewardedAdAdapter;
}

interface AdPlacementLedgerEntry {
  dateUtc: string;
  viewsToday: number;
  lastShownAtMs: number;
}

const AD_LEDGER_STORAGE_KEY = 'ironline_ad_ledger_v1';

class ProviderAdAdapter implements RewardedAdAdapter {
  readonly platform: StorePlatform;
  readonly isSandbox: boolean;
  constructor(private readonly provider: AdProvider) {
    this.platform = provider.portal === 'admob' ? 'android' : 'sandbox';
    this.isSandbox = provider.isSandbox;
  }
  initialize(): Promise<void> {
    return this.provider.initialize();
  }
  isReady(placementId: RewardedAdPlacementId): Promise<boolean> {
    return this.provider.isReady(placementId);
  }
  show(
    placementId: RewardedAdPlacementId,
    playerId: string,
    onProgress?: (pct: number) => void,
  ) {
    return this.provider.showRewarded(placementId, playerId, onProgress);
  }
}

export class BillingService {
  readonly billingAdapter: BillingAdapter;
  readonly adAdapter: RewardedAdAdapter;
  readonly adProvider: AdProvider;
  readonly adPortal: AdPortalId;
  private readonly validationBaseUrl?: string;
  private readonly appVersion: string;
  private adLedger: Partial<Record<RewardedAdPlacementId, AdPlacementLedgerEntry>> = {};
  private initialized = false;

  constructor(config: BillingServiceConfig = {}) {
    this.validationBaseUrl = config.validationBaseUrl;
    this.appVersion = config.appVersion ?? '1.0.0';

    const cap = getCapacitorGlobal();
    const detected = detectBillingPlatform();

    if (config.customBillingAdapter) {
      this.billingAdapter = config.customBillingAdapter;
    } else if (detected === 'ios' && cap?.Plugins?.StoreKit2Billing) {
      this.billingAdapter = new StoreKit2BillingAdapter(cap.Plugins.StoreKit2Billing);
    } else if (detected === 'android' && cap?.Plugins?.PlayBillingV7) {
      this.billingAdapter = new PlayBillingV7BillingAdapter(cap.Plugins.PlayBillingV7);
    } else {
      this.billingAdapter = new MockSandboxBillingAdapter(config.sandboxOptions);
    }

    const nativePlatform = cap?.getPlatform?.();
    if (config.customAdAdapter) {
      this.adAdapter = config.customAdAdapter;
      this.adProvider = createAdProvider({ sandboxOptions: config.sandboxOptions, portal: 'sandbox' });
    } else if (
      (nativePlatform === 'ios' || nativePlatform === 'android') &&
      cap?.Plugins?.AdMobRewarded
    ) {
      this.adAdapter = new AdMobRewardedAdAdapter(nativePlatform, cap.Plugins.AdMobRewarded);
      this.adProvider = createAdProvider({ sandboxOptions: config.sandboxOptions, portal: 'admob' });
    } else {
      this.adProvider = createAdProvider({ sandboxOptions: config.sandboxOptions });
      this.adAdapter = new ProviderAdAdapter(this.adProvider);
    }
    this.adPortal = this.adProvider.portal;

    this.adLedger = this.loadAdLedger();
  }

  get platform(): StorePlatform {
    return this.billingAdapter.platform;
  }

  get isSandbox(): boolean {
    return this.billingAdapter.isSandbox;
  }

  get statusBadge(): string {
    if (this.adPortal === 'crazygames') return 'CRAZYGAMES';
    if (this.adPortal === 'gamedistribution') return 'GAMEDISTRIBUTION';
    if (this.adPortal === 'admob') return this.platform === 'ios' ? 'APP STORE' : 'GOOGLE PLAY';
    return this.platform === 'ios' ? 'APP STORE' : this.platform === 'android' ? 'GOOGLE PLAY' : 'STATION SHOP';
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await Promise.all([this.billingAdapter.initialize(), this.adAdapter.initialize()]);
    this.initialized = true;
  }

  async getProducts(): Promise<LocalizedProduct[]> {
    await this.initialize();
    return this.billingAdapter.loadCatalog();
  }

  async purchase(
    productId: ProductId,
    playerId: string,
    options?: { appAccountToken?: string; authToken?: string },
  ): Promise<PurchaseResult> {
    await this.initialize();
    const result = await this.billingAdapter.purchase(
      productId,
      playerId,
      options?.appAccountToken,
    );

    if (result.status !== 'purchased' || !result.proof) {
      return result;
    }

    const validationPayload =
      result.validationPayload ??
      buildReceiptValidationPayload({
        proof: result.proof,
        playerId,
        appVersion: this.appVersion,
        appAccountToken: options?.appAccountToken,
      });
    result.validationPayload = validationPayload;

    // Validate with Cloudflare Worker when configured (never auto-finalize unverified native receipts).
    if (this.validationBaseUrl && !this.isSandbox) {
      const serverResp = await validateReceiptWithEdgeWorker(validationPayload, {
        baseUrl: this.validationBaseUrl,
        authToken: options?.authToken,
      });
      result.validationResponse = serverResp;

      if (!serverResp.valid || serverResp.revoked) {
        return {
          status: 'failed',
          productId,
          isSandbox: this.isSandbox,
          statusLabel: 'VALIDATION FAILED',
          message: serverResp.serverMessage ?? 'Server receipt validation failed. No items granted.',
          proof: result.proof,
          validationPayload,
          validationResponse: serverResp,
        };
      }

      await this.billingAdapter.finalizePurchase(result.proof);
      result.statusLabel = `${this.statusBadge} • VERIFIED`;
      result.message = `Purchase verified for ${getProduct(productId).displayName}.`;
    } else if (this.isSandbox) {
      // Local browser sandbox synthesizes an equivalent response for end-to-end UI testing.
      const product = getProduct(productId);
      result.validationResponse = {
        valid: true,
        environment: 'sandbox',
        productId,
        transactionId: result.proof.transactionId,
        alreadyGranted: false,
        revoked: false,
        expiresAtMs: result.proof.expiresAtMs ?? null,
        entitlements: {
          vipActive: productId === 'vip_rail_baron_monthly',
          noAds: productId === 'no_ads_pass',
          starterPackOwned: productId === 'starter_express',
        },
        grantedGems: product.grant.gems ?? 0,
        grantedBoostSeconds: product.grant.boostSeconds ?? 0,
        verifiedAtMs: Date.now(),
        serverMessage: 'SANDBOX_AUTO_VERIFIED — Simulated Cloudflare Worker /v1/validate-receipt.',
      };
      await this.billingAdapter.finalizePurchase(result.proof);
    }

    return result;
  }

  /**
   * Restores non-consumables & active subscriptions across Apple/Google accounts or sandbox storage.
   * Builds validation payloads for every restored receipt so `/v1/validate-receipt` can verify them.
   */
  async restorePurchases(playerId: string): Promise<RestorePurchasesResult> {
    await this.initialize();
    const { proofs, entitlements } = await this.billingAdapter.restorePurchases(playerId);
    const validationPayloads = proofs.map((proof) =>
      buildReceiptValidationPayload({
        proof,
        playerId,
        appVersion: this.appVersion,
      }),
    );

    const restoredProductIds = Array.from(new Set(proofs.map((p) => p.productId)));
    const count = restoredProductIds.length;

    return {
      ok: true,
      platform: this.platform,
      isSandbox: this.isSandbox,
      statusLabel: this.isSandbox ? 'SANDBOX • RESTORED' : `${this.statusBadge} • RESTORED`,
      restoredProductIds,
      proofs,
      validationPayloads,
      entitlements,
      message:
        count > 0
          ? `Restored ${count} purchase${count === 1 ? '' : 's'}.`
          : 'No active non-consumable or subscription purchases found to restore.',
    };
  }

  /** Applies verified purchase entitlements onto SaveStateV1['entitlements'] without clobbering active flags. */
  mergeEntitlementsIntoSave(
    save: Pick<SaveStateV1, 'entitlements'>,
    incoming: Pick<EntitlementSnapshot, 'vipActive' | 'noAds' | 'starterPackOwned'>,
  ): SaveStateV1['entitlements'] {
    return {
      vipActive: save.entitlements.vipActive || incoming.vipActive,
      noAds: save.entitlements.noAds || incoming.noAds,
      starterPackOwned: save.entitlements.starterPackOwned || incoming.starterPackOwned,
    };
  }

  // -------------------------------------------------------------------------
  // Rewarded Ads (Opt-In, Cooldown & Daily Cap Enforcement)
  // -------------------------------------------------------------------------

  getRewardedAdAvailability(placementId: RewardedAdPlacementId, nowMs = Date.now()): {
    available: boolean;
    cooldownRemainingSec: number;
    remainingDailyViews: number | null;
  } {
    const def = REWARDED_AD_MAP[placementId];
    const entry = this.getTodayLedgerEntry(placementId, nowMs);

    const elapsedSec = entry.lastShownAtMs > 0 ? Math.floor((nowMs - entry.lastShownAtMs) / 1000) : Infinity;
    const cooldownRemainingSec = Math.max(0, def.cooldownSec - elapsedSec);
    const remainingDailyViews =
      def.dailyCap === null ? null : Math.max(0, def.dailyCap - entry.viewsToday);

    const capOk = remainingDailyViews === null || remainingDailyViews > 0;
    return {
      available: cooldownRemainingSec === 0 && capOk,
      cooldownRemainingSec,
      remainingDailyViews,
    };
  }

  async showRewardedAd(
    placementId: RewardedAdPlacementId,
    playerId: string,
    options?: {
      hasNoAdsPass?: boolean;
      onProgress?: (pct: number) => void;
    },
  ): Promise<RewardedAdResult> {
    await this.initialize();
    const def = REWARDED_AD_MAP[placementId];
    const nowMs = Date.now();
    const availability = this.getRewardedAdAvailability(placementId, nowMs);

    if (availability.cooldownRemainingSec > 0) {
      return {
        status: 'cooldown',
        placementId,
        isSandbox: this.adAdapter.isSandbox,
        statusLabel: 'COOLDOWN ACTIVE',
        message: `Please wait ${availability.cooldownRemainingSec}s before using ${def.title} again.`,
        remainingDailyViews: availability.remainingDailyViews,
        cooldownRemainingSec: availability.cooldownRemainingSec,
      };
    }

    if (availability.remainingDailyViews !== null && availability.remainingDailyViews <= 0) {
      return {
        status: 'daily_cap_reached',
        placementId,
        isSandbox: this.adAdapter.isSandbox,
        statusLabel: 'DAILY LIMIT REACHED',
        message: `Daily limit reached for ${def.title}. Resets at 00:00 UTC.`,
        remainingDailyViews: 0,
        cooldownRemainingSec: 0,
      };
    }

    // No-Ads Rail Pass holders claim eligible bonuses instantly with zero video wait.
    if (options?.hasNoAdsPass && def.instantWithNoAds) {
      this.recordAdView(placementId, nowMs);
      const after = this.getRewardedAdAvailability(placementId, nowMs);
      return {
        status: 'bypassed_no_ads',
        placementId,
        isSandbox: this.adAdapter.isSandbox,
        statusLabel: 'NO-ADS PASS • INSTANT',
        message: `Claimed ${def.title} instantly with your No-Ads Rail Pass!`,
        reward: { ...def.reward },
        remainingDailyViews: after.remainingDailyViews,
        cooldownRemainingSec: def.cooldownSec,
      };
    }

    const res = await this.adAdapter.show(placementId, playerId, options?.onProgress);
    if (res.status === 'rewarded') {
      this.recordAdView(placementId, nowMs);
      const after = this.getRewardedAdAvailability(placementId, nowMs);
      return {
        status: 'rewarded',
        placementId,
        isSandbox: this.adAdapter.isSandbox,
        statusLabel: this.adAdapter.isSandbox ? 'SANDBOX • REWARDED' : 'REWARDED',
        message: res.message,
        reward: { ...def.reward },
        remainingDailyViews: after.remainingDailyViews,
        cooldownRemainingSec: def.cooldownSec,
        ssvVerificationId: res.ssvVerificationId,
      };
    }

    return {
      status: res.status,
      placementId,
      isSandbox: this.adAdapter.isSandbox,
      statusLabel: this.adAdapter.isSandbox ? 'SANDBOX • NO REWARD' : 'NO REWARD',
      message: res.message,
      remainingDailyViews: availability.remainingDailyViews,
      cooldownRemainingSec: 0,
    };
  }

  private getUtcDateKey(nowMs: number): string {
    return new Date(nowMs).toISOString().slice(0, 10);
  }

  private getTodayLedgerEntry(
    placementId: RewardedAdPlacementId,
    nowMs: number,
  ): AdPlacementLedgerEntry {
    const today = this.getUtcDateKey(nowMs);
    const existing = this.adLedger[placementId];
    if (!existing || existing.dateUtc !== today) {
      return { dateUtc: today, viewsToday: 0, lastShownAtMs: existing?.lastShownAtMs ?? 0 };
    }
    return existing;
  }

  private recordAdView(placementId: RewardedAdPlacementId, nowMs: number): void {
    const entry = this.getTodayLedgerEntry(placementId, nowMs);
    this.adLedger[placementId] = {
      dateUtc: entry.dateUtc,
      viewsToday: entry.viewsToday + 1,
      lastShownAtMs: nowMs,
    };
    safeSetItem(AD_LEDGER_STORAGE_KEY, JSON.stringify(this.adLedger));
  }

  private loadAdLedger(): Partial<Record<RewardedAdPlacementId, AdPlacementLedgerEntry>> {
    const raw = safeGetItem(AD_LEDGER_STORAGE_KEY);
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Partial<Record<RewardedAdPlacementId, AdPlacementLedgerEntry>>;
    } catch {
      return {};
    }
  }
}

// ---------------------------------------------------------------------------
// Platform Detection & Singleton Accessor
// ---------------------------------------------------------------------------

function getCapacitorGlobal(): CapacitorGlobal | undefined {
  return (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
}

export function detectBillingPlatform(): StorePlatform {
  const cap = getCapacitorGlobal();
  const plat = cap?.getPlatform?.();
  if (plat === 'ios' && cap?.Plugins?.StoreKit2Billing) return 'ios';
  if (plat === 'android' && cap?.Plugins?.PlayBillingV7) return 'android';
  return 'sandbox';
}

let singletonInstance: BillingService | null = null;

export function createBillingService(config?: BillingServiceConfig): BillingService {
  return new BillingService(config);
}

export function getBillingService(): BillingService {
  if (!singletonInstance) {
    singletonInstance = new BillingService();
  }
  return singletonInstance;
}
