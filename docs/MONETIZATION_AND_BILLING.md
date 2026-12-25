# Ironline Tycoon: Rail Empire — Monetization & Billing Implementation Guide

> **Owner:** `@monetization-billing-dev`  
> **App ID / Bundle ID:** `com.ironlinestudio.railempire`  
> **Source Modules:** [`catalog.ts`](../src/monetization/catalog.ts) • [`BillingService.ts`](../src/monetization/BillingService.ts)  
> **Target Stores:** Apple App Store (StoreKit 2) & Google Play Store (**Billing Library 8+ / latest: 9.2.1**) + Google AdMob Rewarded Ads  
> **Companion Playbook:** [AD_REVENUE_LAUNCH_PLAYBOOK.md](./AD_REVENUE_LAUNCH_PLAYBOOK.md) *(dedicated rewarded-ad revenue, mediation, eCPM, and launch strategy)*  
> **Last Policy Verification:** December 2026 (Play Billing Library v7 deprecation cutoff passed — target **v8+ / `9.2.1`**)

---

## 1. Ethical Monetization Philosophy

*Ironline Tycoon: Rail Empire* monetizes player convenience, time flexibility, and cosmetic pride — **never pay-to-win walls**:

- **100% Free Completion Path:** All 4 regions (Oakridge Valley, Redrock Canyon, Alpine Express, Neo-Tokyo Megacity), locomotives, factories, managers, and IPO prestige milestones are achievable without spending.
- **Zero Forced Interstitial or Banner Ads:** There are no pop-up interstitial ads interrupting track upgrades or deliveries and no persistent banner ads cluttering the rail diorama. Every video ad is strictly opt-in.
- **Honest Storefront UX:** No fake countdown timers, no fabricated "80% OFF" anchor prices, and exact disclosures on every SKU and subscription card.
- **Fair Offline Caps:** Free players bank up to **8 hours** of offline depot earnings. **VIP Rail Baron Monthly** extends the offline cap to **24 hours** (ideal for once-a-day check-ins) while active.
- **Server-Verified & Restorable:** Production purchases are verified server-side via Cloudflare Worker `POST /v1/validate-receipt` before finalization (`transaction.finish()` / `acknowledgePurchase()` / `consumeAsync()`).

---

## 2. "Player Love First, Revenue Second" — Ethical Audit

Before any build ships to TestFlight, Play Internal Testing, or public release, monetization is audited against our **Player Love First, Revenue Second** mandate. Every claim below has been verified against the live codebase:

| Audit Pillar | Status | Codebase Verification & Guarantee |
|---|---|---|
| **Zero Forced Interstitial / Banner Ads** | **PASS** | No timed, level-transition, or pop-up interstitial ads and no persistent banner ads exist anywhere in gameplay, upgrades, or HUD screens. Every video ad placement in [`catalog.ts`](../src/monetization/catalog.ts) (`boost_2x_4h`, `double_offline`, `instant_surge`, `free_gems_ad`) is 100% opt-in with upfront reward copy, cooldowns, and daily caps. |
| **Zero Dark Patterns, Fake Timers, or Trick Close Buttons** | **PASS** | No fabricated countdown urgency, no crossed-out fake anchor prices (e.g., `"80% OFF"`), no disguised or shrunken close/dismiss buttons, and no guilt-tripping decline copy. Subscription cards disclose exact billing period, renewal rules, and cancellation behavior in plain language. |
| **VIP 2.0× Permanent Revenue Matches Economy Math** | **PASS** | `VIP_PERMANENT_REVENUE_MULT = 2` in [`catalog.ts`](../src/monetization/catalog.ts) and `ECONOMY_CONSTANTS.VIP_INCOME_MULT = 2.0` in [`src/economy/math.ts`](../src/economy/math.ts) (line 37, applied at line 477) match exactly. No silent nerfs or hidden multiplier discrepancies. |
| **8h Free Offline Cap (Generous Enough for Sleep)** | **PASS** | `FREE_OFFLINE_CAP_HOURS = 8` in both [`catalog.ts`](../src/monetization/catalog.ts) and `ECONOMY_CONSTANTS.FREE_OFFLINE_CAP_HOURS = 8` in [`src/economy/math.ts`](../src/economy/math.ts) (line 29). Free players bank a full night's sleep (8 hours) offline without punishing check-in anxiety. VIP Rail Baron extends this to `24h` (`ECONOMY_CONSTANTS.VIP_OFFLINE_CAP_HOURS = 24`, line 31) for once-a-day convenience. |
| **Complete Free-Player End-to-End Playability** | **PASS** | All **4 regions** (Oakridge Valley, Redrock Canyon, Alpine Express, Neo-Tokyo Megacity), all locomotives, factories, managers, and **IPO prestige** milestones are 100% completable without spending a cent. Zero pay-to-win walls, zero hard energy gates, and canceling VIP never deletes earned tracks, factories, or regions. |
| **Transparent, Restorable & Verified Purchases** | **PASS** | Native builds display live localized store prices, require server-side receipt verification before finalization, and expose **Restore Purchases** prominently in both Shop and Settings. |

> **Golden Rule for Future Live-Ops:** If a proposed offer would make a happy free player feel tricked, pressured, or stalled, **reject the offer**. Sustainable tycoon revenue comes from long-term trust and joyful players choosing convenience — never frustration walls.

---

## 3. Architecture Overview

```mermaid
flowchart LR
    UI["Shop & Reward UI<br/>(src/ui/)"] --> BS["BillingService<br/>(src/monetization/BillingService.ts)"]
    CAT["Product & Ad Catalog<br/>(src/monetization/catalog.ts)"] --> BS

    BS -->|"Web / Dev"| SBX["MockSandboxAdapter<br/>(localStorage + SANDBOX badge)"]
    BS -->|"iOS Capacitor"| SK2["StoreKit2BillingPlugin<br/>(Swift StoreKit 2)"]
    BS -->|"Android Capacitor"| GP9["PlayBillingV7Plugin*<br/>(Kotlin BillingClient 8+ / 9.2.1)"]
    BS -->|"Rewarded Ads"| ADM["AdMobRewardedPlugin<br/>(UMP Consent + SSV)"]

    SK2 -->|"jwsRepresentation"| CW["Cloudflare Worker<br/>POST /v1/validate-receipt"]
    GP9 -->|"purchaseToken"| CW
    CW -->|"Verify JWS / x5c / ASSN v2"| APPLE["Apple App Store Server API v2"]
    CW -->|"purchases.get / RTDN"| GOOGLE["Google Play Developer API v3"]
    ADM -->|"SSV Callback"| CW

    CW -->|"valid, entitlements, grantedGems"| BS
    BS -->|"Only after valid=true"| FIN["finish() / acknowledge() / consume()"]
```

> \* **Note on Bridge Name:** The TypeScript Capacitor contract retains the symbol name `PlayBillingV7BridgeContract` (`Capacitor.Plugins.PlayBillingV7`) for backwards compatibility with existing callers and tests, while the native Android Kotlin implementation **must** use **Google Play Billing Library 8+ (target `9.2.1`)**.

---

## 4. Product Catalog & Rewarded Ad Placements

### 4.1 In-App Purchase SKUs

| Canonical ID | iOS Store ID | Android Product ID | Type | Price (USD ref) | Grants & Player Value |
|---|---|---|---|---:|---|
| `starter_express` | `com.ironlinestudio.railempire.starter_express` | `starter_express` | Non-Consumable | $2.99 | **300 Gems** + **24h 2× Boost** + Brass Heritage Steam Livery (one-time) |
| `no_ads_pass` | `com.ironlinestudio.railempire.no_ads_pass` | `no_ads_pass` | Non-Consumable | $6.99 | Permanently zero ad interruptions + instant 1-tap claim for eligible ad boosts + **150 Gems** |
| `vip_rail_baron_monthly` | `com.ironlinestudio.railempire.vip_rail_baron_monthly` | `vip_rail_baron_monthly` (base plan: `monthly-auto`) | Auto-Renewable Sub (`P1M`) | $4.99 / mo | **24h offline cap (vs 8h free)** + **2× permanent revenue** + **40 Gems/day** + 100 welcome Gems |
| `gems_small` | `com.ironlinestudio.railempire.gems_small` | `gems_small` | Consumable | $1.99 | **200 Gems** |
| `gems_medium` | `com.ironlinestudio.railempire.gems_medium` | `gems_medium` | Consumable | $9.99 | **1,100 Gems** (1,000 + 100 bonus, +10%/\$) |
| `gems_mega` | `com.ironlinestudio.railempire.gems_mega` | `gems_mega` | Consumable | $49.99 | **6,500 Gems** (5,000 + 1,500 bonus, +30%/\$) |

> **Localized Pricing Rule:** `referencePriceUsd` and `fallbackFormattedPrice` are used **only** inside the browser sandbox. On iOS and Android builds, UI must render `LocalizedProduct.formattedPrice` directly from StoreKit 2 (`displayPrice`) or Play Billing 8+/9.2.1 (`formattedPrice`).

### 4.2 Rewarded Ad Placements (100% Opt-In)

| Placement ID | Reward | Cooldown | Daily Cap | Instant w/ No-Ads Pass? |
|---|---|---:|---:|---|
| `boost_2x_4h` | +4h of 2× revenue (stacks up to 24h) | 15s | 6 / day | Yes |
| `double_offline` | 2× offline earnings claim (8h free / 24h VIP) | 0s (event-gated) | Uncapped | Yes |
| `instant_surge` | Trigger 3× Cargo Surge for 3 minutes | 300s (5 min) | 8 / day | Yes |
| `free_gems_ad` | +15 Free Gems | 120s (2 min) | 5 / day | No (prevents infinite faucet) |

> `free_gems_ad` intentionally requires a sponsor view even with No-Ads Pass to avoid turning the pass into a zero-effort infinite gem faucet while still offering 75 free Gems/day to any player who opts in.

---

## 5. Apple StoreKit 2 Native Integration (iOS)

### 5.1 Native Bridge Requirements

Implement `StoreKit2BillingPlugin.swift` matching [`StoreKit2BridgeContract`](../src/monetization/BillingService.ts):

- **Minimum iOS Version:** iOS 15.0+ (StoreKit 2).
- **Transaction Listener on Launch:** Spawn a detached `Task` observing `Transaction.updates` at app startup so renewals, Ask-to-Buy approvals, and interrupted purchases are never lost.
- **Account Association:** Pass a stable UUID per player via `.appAccountToken(uuid)` in `product.purchase(options:)` so server webhooks can map receipts to player IDs.
- **Deferred Finishing:** Return `verificationResult.jwsRepresentation` to JS **without** calling `transaction.finish()`. Only call `transaction.finish()` via `finishTransaction({ transactionId })` after `POST /v1/validate-receipt` confirms HTTP 200 and `valid: true`.
- **Restore Purchases:** Implement `syncAndRestore()` by calling `try await AppStore.sync()`, then iterating `Transaction.currentEntitlements` and returning all active, non-revoked transactions with their `jwsRepresentation`.
- **Unfinished Recovery:** On every cold start, iterate `Transaction.unfinished` and forward unacknowledged transactions through `/v1/validate-receipt`.

### 5.2 Swift Reference Sketch (`StoreKit2BillingPlugin.swift`)

```swift
import Capacitor
import StoreKit

@objc(StoreKit2BillingPlugin)
public class StoreKit2BillingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreKit2BillingPlugin"
    public let jsName = "StoreKit2Billing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "fetchProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "currentEntitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncAndRestore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finishTransaction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showManageSubscriptions", returnType: CAPPluginReturnPromise),
    ]

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        updatesTask = Task {
            for await result in Transaction.updates {
                if case .verified(let tx) = result {
                    notifyListeners("transactionUpdated", data: Self.serialize(tx, jws: result.jwsRepresentation, verified: true))
                }
            }
        }
    }

    deinit { updatesTask?.cancel() }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId") else {
            return call.reject("Missing productId")
        }
        Task {
            do {
                guard let product = try await Product.products(for: [productId]).first else {
                    return call.resolve(["status": "failed", "errorMessage": "Product not found"])
                }
                var options: Set<Product.PurchaseOption> = []
                if let tokenStr = call.getString("appAccountToken"), let uuid = UUID(uuidString: tokenStr) {
                    options.insert(.appAccountToken(uuid))
                }
                let result = try await product.purchase(options: options)
                switch result {
                case .success(let verification):
                    let (tx, verified): (Transaction, Bool) = {
                        switch verification {
                        case .verified(let t): return (t, true)
                        case .unverified(let t, _): return (t, false)
                        }
                    }()
                    // DO NOT call tx.finish() here — JS triggers finishTransaction after server validation!
                    call.resolve([
                        "status": "success",
                        "transaction": Self.serialize(tx, jws: verification.jwsRepresentation, verified: verified)
                    ])
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "userCancelled"])
                @unknown default:
                    call.resolve(["status": "failed", "errorMessage": "Unknown purchase result"])
                }
            } catch {
                call.resolve(["status": "failed", "errorMessage": error.localizedDescription])
            }
        }
    }

    @objc func syncAndRestore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                var items: [[String: Any]] = []
                for await entitlement in Transaction.currentEntitlements {
                    let (tx, verified): (Transaction, Bool) = {
                        switch entitlement {
                        case .verified(let t): return (t, true)
                        case .unverified(let t, _): return (t, false)
                        }
                    }()
                    items.append(Self.serialize(tx, jws: entitlement.jwsRepresentation, verified: verified))
                }
                call.resolve(["transactions": items])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func finishTransaction(_ call: CAPPluginCall) {
        guard let txIdStr = call.getString("transactionId"), let targetId = UInt64(txIdStr) else {
            return call.reject("Invalid transactionId")
        }
        Task {
            for await result in Transaction.unfinished {
                if case .verified(let tx) = result, tx.id == targetId {
                    await tx.finish()
                    return call.resolve(["finished": true])
                }
            }
            call.resolve(["finished": false])
        }
    }

    @objc func showManageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                try? await AppStore.showManageSubscriptions(in: scene)
            }
            call.resolve()
        }
    }

    private static func serialize(_ tx: Transaction, jws: String, verified: Bool) -> [String: Any] {
        var env = "production"
        if tx.environment == .sandbox { env = "sandbox" }
        else if tx.environment == .xcode { env = "xcode" }
        var dict: [String: Any] = [
            "transactionId": String(tx.id),
            "originalTransactionId": String(tx.originalID),
            "productId": tx.productID,
            "jwsRepresentation": jws,
            "purchaseDateMs": tx.purchaseDate.timeIntervalSince1970 * 1000,
            "isRevoked": tx.revocationDate != nil,
            "jwsVerifiedLocally": verified,
            "environment": env
        ]
        if let exp = tx.expirationDate {
            dict["expirationDateMs"] = exp.timeIntervalSince1970 * 1000
        }
        return dict
    }
}
```

### 5.3 App Store Connect Setup Checklist

1. Create Subscription Group: `ironline_vip_club`.
2. Add `com.ironlinestudio.railempire.vip_rail_baron_monthly` (`P1M`, `$4.99` tier).
3. Add non-consumables: `com.ironlinestudio.railempire.starter_express`, `com.ironlinestudio.railempire.no_ads_pass`.
4. Add consumables: `gems_small`, `gems_medium`, `gems_mega`.
5. Configure **App Store Server Notifications v2** endpoint pointing to `https://api.ironlinestudio.com/v1/webhooks/apple`.
6. Create an App Store Connect **In-App Purchase Key (`.p8`)** — store Key ID, Issuer ID, and private key in Cloudflare Worker Secrets (never commit to git).

---

## 6. Google Play Billing Library 8+ / 9.2.1 Integration (Android)

> **CRITICAL — Dec 2026 Google Play Policy Update:**  
> **Google Play Billing Library 7 hit its deprecation cutoff on August 31, 2026** (final extension deadline: **November 1, 2026**). New Play Store submissions and app updates **must NOT** ship on Billing Library 7.x. Integrate **Google Play Billing Library 8+ (latest: `9.2.1`, Dec 2026)** on all Android builds.  
>  
> *TypeScript compatibility note:* [`BillingService.ts`](../src/monetization/BillingService.ts) retains the legacy bridge identifier `PlayBillingV7BridgeContract` / `Capacitor.Plugins.PlayBillingV7` to avoid breaking callers or tests; implement that exact Capacitor bridge contract in Kotlin backed by `billing-ktx:9.2.1`.

### 6.1 Gradle Dependency

```kotlin
// android/app/build.gradle
dependencies {
    // Latest Play Billing Library (Dec 2026). Minimum compliant major version is 8.x+.
    implementation "com.android.billingclient:billing-ktx:9.2.1"
}
```

### 6.2 v7 → v8 → v9 Migration Path

If porting an existing plugin or Capacitor dependency written against Play Billing Library 7:

1. **v7 → v8 (Mandatory Baseline):**
   - **Remove legacy SKU & history calls:** Replace any remaining `querySkuDetailsAsync()` or `queryPurchaseHistoryAsync()` calls (removed in v8) with `queryProductDetailsAsync()` and `queryPurchasesAsync()`.
   - **Handle `QueryProductDetailsResult`:** `queryProductDetailsAsync()` returns a `QueryProductDetailsResult` object containing both `productDetailsList` and `unfetchedProductList` (log/telemetry any unfetched SKUs rather than assuming a flat list).
   - **Enable automatic service reconnection:** Call `.enableAutoServiceReconnection()` on `BillingClient.newBuilder(context)` to let the library automatically re-establish `SERVICE_DISCONNECTED` connections instead of maintaining brittle manual retry loops.
   - **Preserve `PendingPurchasesParams`:** Keep `.enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())` (and add `.enablePrepaidPlans()` if prepaid plans are ever offered).
   - **Capture sub-response codes:** Surface `BillingResult.getOnPurchasesUpdatedSubResponseCode()` alongside `responseCode` in `debugMessage` / analytics for clearer checkout failure diagnostics.
2. **v8 → v9 (Target `9.2.1`, Dec 2026):**
   - Bump `com.android.billingclient:billing-ktx` from `8.x` to **`9.2.1`**.
   - Verify Android Gradle Plugin, Kotlin version, and `compileSdk` compatibility with `billing-ktx:9.2.1`.
   - Re-verify `queryProductDetailsAsync()` parsing of `productDetailsList` vs `unfetchedProductList`, `subscriptionOfferDetails` base plan `offerToken` lookup (`monthly-auto`), `enableAutoServiceReconnection()`, and `PendingPurchasesParams`.
   - Re-run full Play Console License Testing checks covering: fresh purchase, `PENDING` → `PURCHASED`, consumable `consumeAsync()`, non-consumable/subscription `acknowledgePurchase()`, grace period, account hold, and cold-start `queryPurchasesAsync()` restore.

### 6.3 Critical Play Billing 8+ / 9.2.1 Rules

- **Automatic Reconnection + `PendingPurchasesParams`:** Build `BillingClient` with both `.enableAutoServiceReconnection()` and `.enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())`.
- **Mandatory `offerToken` for Subscriptions:** `vip_rail_baron_monthly` must query `subscriptionOfferDetails` for base plan `monthly-auto` and pass `offerToken` to `ProductDetailsParams.setOfferToken(...)`.
- **3-Day Acknowledgement Window:** Non-consumables (`starter_express`, `no_ads_pass`) and subscriptions **must** be acknowledged via `acknowledgePurchase(purchaseToken)` after server verification, or Google Play automatically refunds the player after 72 hours.
- **Consume Consumables:** Gem packs (`gems_small`, `gems_medium`, `gems_mega`) must be consumed via `consumeAsync(purchaseToken)` **only after** server verification credits the gems so players can buy them again and never lose gems on crash.
- **Account Attribution:** Pass `setObfuscatedAccountId(sha256(playerId))` on `BillingFlowParams`.
- **Pending Transactions:** Handle `Purchase.PurchaseState.PENDING` gracefully — do **not** grant items or acknowledge until state transitions to `PURCHASED` via `onPurchasesUpdated` or `queryPurchasesAsync` / RTDN.
- **Restore Purchases:** Call `queryPurchasesAsync` for **both** `ProductType.INAPP` and `ProductType.SUBS` (also run on every app resume to catch out-of-band renewals or cash/pending clears).

### 6.4 Google Play Console Setup Checklist

1. Create Managed Products (`inapp`): `starter_express`, `no_ads_pass`, `gems_small`, `gems_medium`, `gems_mega`.
2. Create Subscription `vip_rail_baron_monthly` with auto-renewing Base Plan ID `monthly-auto` (`P1M`, `$4.99` USD).
3. Confirm release APK/AAB bundles `com.android.billingclient:billing-ktx:9.2.1` (8+ minimum; zero v7 transitive dependencies in `./gradlew app:dependencies`).
4. Configure **Real-Time Developer Notifications (RTDN)** via Google Cloud Pub/Sub pushing to `https://api.ironlinestudio.com/v1/webhooks/google`.
5. Provision a GCP Service Account with `androidpublisher` scope; upload JSON credentials to Cloudflare Worker Secrets.
6. Add license tester Gmail accounts under **Play Console → Settings → License Testing**.

---

## 7. AdMob Rewarded Ads Integration

> **Dedicated Ad Revenue Playbook:** For full ad-revenue launch sequencing, mediation setup, eCPM/fill optimization, placement KPIs, and ethical opt-in UX rules, see [`docs/AD_REVENUE_LAUNCH_PLAYBOOK.md`](./AD_REVENUE_LAUNCH_PLAYBOOK.md).

### 7.1 Consent & Privacy (Mandatory Before Requesting Ads)

- **GDPR / EEA / UK:** Integrate Google **User Messaging Platform (UMP)** SDK before calling `MobileAds.initialize()`. Pass `requestConsent: true` in `AdMobRewardedBridgeContract.initialize()`.
- **iOS ATT (`NSUserTrackingUsageDescription`):** Show App Tracking Transparency prompt *after* a player sees the first context screen (never on cold frame 0), or gracefully serve non-personalized contextual ads when denied.
- **Kids / Family Safety:** Set appropriate content rating ceiling (`MAX_AD_CONTENT_RATING_T` or `PG`) in AdMob request configuration to keep ads tycoon-appropriate.

### 7.2 Server-Side Verification (SSV)

When calling `showRewarded(...)`, `BillingService` supplies:
- `serverSideVerificationUserId`: `playerId`
- `serverSideVerificationCustomData`: `{"placementId":"boost_2x_4h","ts":...}`

In production, configure AdMob SSV callback URL to `https://api.ironlinestudio.com/v1/webhooks/admob-ssv` and verify Google's ECDSA signature against the published keys at `https://www.gstatic.com/admob/reward/verifier-keys.json` before issuing sensitive currency rewards (`free_gems_ad`).

### 7.3 Production Ad Unit Checklist

Replace placeholders in [`src/monetization/catalog.ts`](../src/monetization/catalog.ts) via build-time config or remote config before submission:
- `boost_2x_4h` (iOS & Android Rewarded unit IDs)
- `double_offline` (iOS & Android Rewarded unit IDs)
- `instant_surge` (iOS & Android Rewarded unit IDs)
- `free_gems_ad` (iOS & Android Rewarded unit IDs)
- Never use live ad unit IDs during development — always use Google's official test ad unit IDs in dev builds to avoid invalid-traffic account suspension.

---

## 8. Server-Side Receipt Validation (`/v1/validate-receipt`)

### 8.1 Request Schema (Built by `buildReceiptValidationPayload`)

```json
{
  "schemaVersion": 1,
  "endpoint": "/v1/validate-receipt",
  "idempotencyKey": "rcpt_ios_2000000123456789_player-abc12",
  "playerId": "player-abc123",
  "appId": "com.ironlinestudio.railempire",
  "appVersion": "1.0.0",
  "platform": "ios",
  "environment": "production",
  "productId": "vip_rail_baron_monthly",
  "productType": "auto_renewable_subscription",
  "storeSku": "com.ironlinestudio.railempire.vip_rail_baron_monthly",
  "transactionId": "2000000123456789",
  "originalTransactionId": "2000000123456789",
  "clientTimestampMs": 1798194749000,
  "apple": {
    "jwsRepresentation": "eyJhbGciOiJFUzI1NiIsIng1YyI6WyJNSUl...",
    "bundleId": "com.ironlinestudio.railempire",
    "appAccountToken": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

For Android, `apple` is replaced with:

```json
{
  "google": {
    "packageName": "com.ironlinestudio.railempire",
    "productId": "vip_rail_baron_monthly",
    "purchaseToken": "opaque-play-billing-v9-token",
    "orderId": "GPA.3312-4456-7890-12345",
    "subscriptionBasePlanId": "monthly-auto"
  }
}
```

### 8.2 Response Schema

```json
{
  "valid": true,
  "environment": "production",
  "productId": "vip_rail_baron_monthly",
  "transactionId": "2000000123456789",
  "alreadyGranted": false,
  "revoked": false,
  "expiresAtMs": 1800786749000,
  "entitlements": {
    "vipActive": true,
    "noAds": false,
    "starterPackOwned": false
  },
  "grantedGems": 100,
  "grantedBoostSeconds": 0,
  "verifiedAtMs": 1798194750210
}
```

### 8.3 Verification Steps Inside Cloudflare Worker

1. **Reject `sandbox` in production:** If `env.ALLOW_SANDBOX_RECEIPTS !== 'true'` and `payload.platform === 'sandbox'`, return HTTP `403`.
2. **Idempotency Check:** Look up `transactionId` in durable ledger (D1 / Durable Object). If already granted to the **same** `playerId`, return `{ valid: true, alreadyGranted: true }` without double-granting Gems. If bound to a **different** `playerId`, return HTTP `409` (replay protection).
3. **Apple JWS Verification:**
   - Parse JWS header `x5c` certificate chain; verify chain terminates at **Apple Root CA - G3** (pinned inside Worker).
   - Verify ES256 signature over `header.payload`.
   - Assert `bundleId === 'com.ironlinestudio.railempire'`, `productId === payload.storeSku`, and `revocationDate == null`.
   - Handle Apple `environment === 'Sandbox'` when App Store Review tests production binaries against sandbox servers (standard Apple Review behavior!).
4. **Google Play Token Verification:**
   - Mint OAuth2 token from GCP Service Account secret.
   - For `inapp`: call `GET /androidpublisher/v3/applications/{packageName}/purchases/products/{productId}/tokens/{token}` and confirm `purchaseState === 0` (Purchased).
   - For `subs`: call `GET /androidpublisher/v3/applications/{packageName}/purchases/subscriptionsv2/tokens/{token}` and confirm `subscriptionState` is `ACTIVE` or `IN_GRACE_PERIOD`, extracting `expiryTime`.
5. **Persist Entitlement & Grant:** Atomically record `transactionId`, update player entitlements (`vipActive`, `noAds`, `starterPackOwned`, `vipExpiresAtMs`), and credit Gems/boost duration.
6. **Webhook Revocation Handling:**
   - Apple ASSN v2 (`REFUND`, `REVOKE`, `EXPIRED`, `GRACE_PERIOD_EXPIRED`) updates `vipActive` / revokes entitlements server-side.
   - Google RTDN (`SUBSCRIPTION_REVOKED`, `SUBSCRIPTION_EXPIRED`, `VOIDED_PURCHASE`) updates entitlements server-side.

---

## 9. Store Compliance Checklist

### 9.1 Apple App Store Guideline 3.1.1 — In-App Purchase

- [x] All digital goods (Gems, Starter Express Bundle, No-Ads Pass, VIP Monthly) use Apple StoreKit 2 exclusively on iOS.
- [x] No external payment links, promo codes redirecting to web checkout, or "buy cheaper online" language inside the app.
- [x] **Restore Purchases** button is prominently visible in both the Shop tab and Settings modal and invokes `BillingService.restorePurchases()` → `AppStore.sync()`.
- [x] Localized prices fetched dynamically from StoreKit 2 (`Product.displayPrice`) — never hardcoded in production UI.
- [x] Non-consumables (`no_ads_pass`, `starter_express`) persist across reinstalls and devices via Apple ID.
- [x] No randomized paid loot boxes with undisclosed odds. (If random crates are added later, publish exact percentage drop rates before purchase.)

### 9.2 Apple App Store Guideline 3.1.2 — Auto-Renewable Subscriptions

- [x] Clear, ongoing value delivered throughout the subscription period:
  - **24-hour offline earnings cap (vs 8h free)**
  - **Permanent 2× revenue multiplier** (verified: `ECONOMY_CONSTANTS.VIP_INCOME_MULT = 2.0`)
  - **40 Gems claimable daily**
- [x] Subscription title, duration (**1 month**), and localized price clearly displayed *above/on* the purchase button.
- [x] Mandatory disclosure displayed before checkout confirming:
  - Payment charged to Apple ID / Google Play account at purchase confirmation.
  - Auto-renewal unless canceled at least 24 hours before period end.
  - Account charged for renewal within 24 hours prior to end of current period.
  - How to manage/cancel in device Subscription Settings (plus in-app link invoking `AppStore.showManageSubscriptions()` on iOS and `https://play.google.com/store/account/subscriptions` on Android).
- [x] Working clickable links to **Privacy Policy** and **Terms of Service / EULA** placed directly on the VIP subscription card/paywall.
- [x] Free players are **never** falsely warned they will lose saved tracks/regions if they cancel VIP (their offline cap simply returns to 8h; progress is untouched).

### 9.3 Required UI Disclosure Copy (VIP Rail Baron Monthly)

> **VIP Rail Baron Monthly — \$4.99/month** *(display live localized store price in production)*  
> Unlocks a **24-hour offline earnings cap** (compared to **8 hours** for free players), **permanent 2× revenue**, and **40 daily Gems** while active.  
>  
> *Auto-renewable monthly subscription. Payment is charged to your Apple ID or Google Play account at confirmation of purchase. Subscription automatically renews unless canceled at least 24 hours before the end of the current billing period. Your account will be charged for renewal within 24 hours prior to the end of the current period. You can manage or cancel your subscription anytime in your device's Account Settings. Canceling returns your offline cap to 8 hours at the end of the period; all earned tracks, factories, and progress remain permanently yours.*  
> `[Restore Purchases]` • `[Terms of Use]` • `[Privacy Policy]`

### 9.4 Google Play Billing Policy Checklist (Dec 2026)

- [x] Targets **Google Play Billing Library 8+ (latest: `9.2.1`, Dec 2026)** — does **not** use deprecated Billing Library 7 (Aug 31, 2026 cutoff; Nov 1, 2026 extension deadline passed).
- [x] Uses `enableAutoServiceReconnection()` and handles `QueryProductDetailsResult.unfetchedProductList` (v8+/v9 contract).
- [x] Acknowledges non-consumables & subscriptions within 3 days (`acknowledgePurchase`).
- [x] Consumes consumable gem packs (`consumeAsync`) only after server verification.
- [x] Supports `PENDING` purchase flows cleanly (cash/carrier billing in emerging markets).
- [x] Displays transparent renewal/cancellation terms on the subscription screen with direct deep-link to Play Store Subscriptions.

---

## 10. Local Browser Sandbox QA Walkthrough

When running `npm run dev` in a desktop or mobile browser, `detectBillingPlatform()` automatically resolves to `'sandbox'`, wiring up `MockSandboxBillingAdapter` and `MockSandboxAdAdapter`:

1. Every product price displays a clear `(SANDBOX)` label and `BillingService.statusBadge` returns `'SANDBOX TEST MODE'`.
2. Calling `billingService.purchase('vip_rail_baron_monthly', playerId)` simulates a 350ms checkout, creates a synthetic `sbx_tx_*` proof + `/v1/validate-receipt` payload, and persists the entitlement in `localStorage` under `ironline_sandbox_billing_v1`.
3. Reloading the page and calling `billingService.restorePurchases(playerId)` restores `starter_express`, `no_ads_pass`, and active `vip_rail_baron_monthly` entitlements (with `offlineCapHours: 24`).
4. Calling `billingService.showRewardedAd('boost_2x_4h', playerId, { hasNoAdsPass: true })` exercises the instant bypass (`status: 'bypassed_no_ads'`).
5. Calling `billingService.showRewardedAd('free_gems_ad', playerId)` runs the simulated video progress callback, enforces the 120s cooldown, and tracks the 5/day UTC ledger under `ironline_ad_ledger_v1`.
6. To reset sandbox ownership during QA, call `(billingService.billingAdapter as MockSandboxBillingAdapter).resetSandboxState()`.
