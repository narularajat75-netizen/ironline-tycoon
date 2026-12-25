# Ironline Tycoon: Rail Empire — Privacy, Data Safety & Store Compliance Guide

> **Owner:** `@aso-release-manager`  
> **App ID / Bundle ID:** `com.ironlinestudio.railempire`  
> **Architecture Basis:** Local-first save (`SaveStateV1` in `src/core/types.ts`), optional edge-sharded CRDT cloud sync (`SyncEnvelope`), StoreKit 2 / Google Play Billing v7 receipt verification, strictly opt-in rewarded video ads.  
> **Legal Notice:** The Privacy Policy template below is operational launch documentation prepared to match the app's technical architecture. Have qualified legal counsel review before public release and replace all `[BRACKETED_PLACEHOLDERS]`.  
> **Last Updated:** 2026-12-25

---

## 1. Publishable Privacy Policy Template

> Host this document at a publicly accessible HTTPS URL (`[PRIVACY_POLICY_URL]`) with **no login wall**, link it in **App Store Connect**, **Google Play Console**, and inside the in-game **Settings / Legal** menu.

```markdown
# Privacy Policy — Ironline Tycoon: Rail Empire

**Effective Date:** [EFFECTIVE_DATE]  
**Last Updated:** [EFFECTIVE_DATE]  
**Developer / Data Controller:** [COMPANY_LEGAL_NAME] ("we", "us", "our")  
**Contact Email:** [CONTACT_EMAIL]  
**Postal Address:** [COMPANY_ADDRESS]  
**Privacy Policy URL:** [PRIVACY_POLICY_URL]

## 1. Overview
Ironline Tycoon: Rail Empire ("the Game") is designed as a **local-first** mobile game. You can play immediately without creating an account, entering your name, or providing an email address or phone number.

This Privacy Policy explains what limited information is processed when you play the Game on iOS or Android, optionally synchronize your save progress, purchase optional in-app items, or choose to watch opt-in rewarded video advertisements.

## 2. Information We Process

### 2.1 Gameplay & Save Data (Local-First)
The Game stores your progress directly on your device, including:
- Game state (cash, gems, prestige shares, unlocked regions, tracks, factories, managers, contracts, daily streak status, play statistics, and audio/haptics/low-power preferences).
- An anonymous, randomly generated `playerId` (not linked to your real-world identity unless you contact support).
- Anti-cheat integrity fields (`revision` counter, `lastMonotonicMark` timestamp, and save `checksum`) used solely to prevent clock-rollback exploits and save corruption.

### 2.2 Optional Cloud Sync
If cloud synchronization is enabled in your build, encrypted save snapshots (`SyncEnvelope`) containing your anonymous `playerId`, shard ID, revision number, idempotency key, timestamp, and gameplay state are transmitted over HTTPS/TLS to our cloud edge infrastructure (`[CLOUD_PROVIDER_NAME]`, e.g., Cloudflare Workers/Storage) so your progress can be restored across sessions.

### 2.3 In-App Purchases (Apple StoreKit 2 / Google Play Billing)
Optional purchases (e.g., Starter Pack, Gem bundles, No Ads, VIP Pass subscription) are processed directly by **Apple Inc.** or **Google LLC**. We **never** receive or store your credit card, bank account, or billing address. We may process anonymized purchase tokens/receipts and entitlement flags (`vipActive`, `noAds`, `starterPackOwned`) solely to verify and restore your purchases and prevent fraud.

### 2.4 Rewarded Video Advertising (Opt-In Only)
If your version of the Game includes optional rewarded video ads (for example, watching a video to activate a temporary 2x profit boost), our advertising mediation partner (`[AD_NETWORK_NAME]`, e.g., Google AdMob) may process:
- Device type, operating system version, language, approximate IP-derived location (country/region level), and ad interaction metrics (impressions, reward completion).
- Advertising identifiers (`IDFA` on iOS only if you explicitly grant permission via Apple's App Tracking Transparency prompt; `AAID` on Android subject to your OS ad privacy settings).

If you deny tracking permission on iOS, disable personalized ads in your device settings, or purchase **No Ads**, advertising partners are restricted to contextual/non-personalized ads (or ads are disabled for entitled placements).

### 2.5 Support Communications
If you voluntarily email us at `[CONTACT_EMAIL]`, we process your email address and message contents solely to respond to your support request.

### 2.6 Data We Do NOT Collect
- Precise GPS location
- Contacts, photos, camera, microphone, or calendar
- Health, fitness, financial account numbers, or government IDs
- Biometric data or real-name user profiles
- Cross-user chat or user-generated public content

## 3. Legal Bases for Processing (GDPR / UK GDPR)
For players in the EEA, UK, and Switzerland, we process data under:
- **Performance of a Contract** (providing gameplay, cloud save restoration, and fulfilling optional IAP entitlements).
- **Legitimate Interests** (anti-cheat validation, fraud prevention, crash reliability, and contextual ads).
- **Consent** (personalized advertising where applicable, including via iOS ATT prompt and EEA/UK CMP consent banner under IAB TCF v2.2 where required).

## 4. Data Sharing & Third-Party Processors
We do **not** sell your personal data for monetary consideration. Limited technical data may be processed by:
- **Apple Inc. / Google LLC** (platform distribution, StoreKit 2 / Play Billing payments).
- **`[CLOUD_PROVIDER_NAME]`** (optional cloud save sync & receipt verification).
- **`[AD_NETWORK_NAME]`** (opt-in rewarded video delivery; privacy policy: `[AD_NETWORK_PRIVACY_URL]`).
- **`[CRASH_ANALYTICS_PROVIDER]`** *(only if integrated — remove line if unused)*.

## 5. Data Retention & Deletion Rights
- **Local Data:** Remains on your device until you clear app storage or uninstall the Game.
- **Cloud Save & Server Data:** Retained while active for save recovery and up to `[RETENTION_PERIOD, e.g., 24 months]` after last activity, then purged or anonymized.
- **Request Deletion:** You may reset/delete local data in-game (or by uninstalling the app). To request deletion of any cloud-synced save tied to your anonymous `playerId` or support emails, email `[CONTACT_EMAIL]` with the subject `"Data Deletion Request"` and include your in-game Support/Player ID. We fulfill verified requests within **30 days**.

## 6. Children's Privacy (COPPA / GDPR-K)
The Game is rated **4+ / Everyone** and is intended for a general audience. We do not knowingly collect personal information directly from children under 13 (or under 16 in the EEA where applicable). If you believe a child has submitted personal data to us (for example, via email), contact `[CONTACT_EMAIL]` and we will promptly delete it.

## 7. Security
All network communications (cloud sync, receipt verification, ad requests) are encrypted in transit using **HTTPS / TLS 1.2+**. Local saves are integrity-checked with checksums to prevent tampering and corruption. No method of transmission or electronic storage is 100% immune to risk, but we apply industry-standard safeguards appropriate to the minimal data processed.

## 8. Your Privacy Rights (CCPA/CPRA, GDPR, CalOPPA & Regional Laws)
Depending on your jurisdiction, you have the right to:
- Access a copy of data we hold associated with your `playerId` or email.
- Correct or delete your personal data.
- Withdraw consent for personalized ads or tracking at any time via **iOS Settings → Privacy & Security → Tracking** or **Android Settings → Privacy → Ads**.
- Opt out of "sharing" for cross-context behavioral advertising (via in-game Privacy Settings / OS controls).
- Non-discrimination for exercising privacy rights.

To exercise these rights, contact `[CONTACT_EMAIL]`.

## 9. International Transfers
Data processed by our cloud or advertising partners may be transferred to and stored on servers outside your country of residence (including the United States) under Standard Contractual Clauses (SCCs) or equivalent adequacy mechanisms.

## 10. Changes to This Policy
We may update this Privacy Policy to reflect new features or legal requirements. Material updates will be reflected by changing the "Last Updated" date and, where required by law, notified inside the Game.

## 11. Contact Us
Questions or privacy requests: **[CONTACT_EMAIL]**  
Data Controller: **[COMPANY_LEGAL_NAME]**, **[COMPANY_ADDRESS]**
```

---

## 2. Apple App Store Privacy Nutrition Label Matrix

> Declare truthfully in **App Store Connect → App Privacy** based on the **exact SDKs bundled in your submitted binary**. Two configurations are shown below so you never misdeclare!

### Scenario A — **Launch Lean Build** (Local-First + Cloud Sync + StoreKit 2 + **NO** Personalized Ads/Third-Party Tracking)
- **Tracking (`IDFA` / ATT):** `NO`
- **Data Used to Track You:** *None*

| Data Category | Data Type | Collected? | Linked to User? | Used for Tracking? | Purpose(s) |
|---|---|:---:|:---:|:---:|---|
| **Purchases** | Purchase History | Yes *(if server-verified IAP receipts logged)* | No *(anonymous `playerId`)* | No | App Functionality, Fraud Prevention |
| **Identifiers** | User ID (`playerId`) | Yes *(if Cloud Sync enabled)* | No *(not tied to real name/email/Apple ID)* | No | App Functionality (cloud save & sync) |
| **Usage Data** | Gameplay / Product Interaction | Yes *(only if saved to cloud)* | No | No | App Functionality |
| **Diagnostics** | Crash / Performance Data | Only if crash SDK added | No | No | App Functionality |

> *Note:* If Cloud Sync and server analytics are **completely disabled** in v1.0.0 and only Apple's on-device StoreKit 2 is used, you may declare **"Data Not Collected"** — **only** if zero data leaves the device to your servers or third-party SDKs.

### Scenario B — **Ad-Supported Build** (With Rewarded Video Ads SDK, e.g., Google AdMob + Mediation)
> Verify your ad network's official **Apple Privacy Nutrition Label** sheet and **PrivacyInfo.xcprivacy** manifest at SDK integration time!

| Data Category | Data Type | Collected? | Linked to User? | Used for Tracking? | Purpose(s) |
|---|---|:---:|:---:|:---:|---|
| **Location** | Coarse Location (IP-derived country/region) | Yes | No | Yes *(if ATT granted)* | Third-Party Advertising, Analytics |
| **Purchases** | Purchase History | Yes | No | No | App Functionality, Fraud Prevention |
| **Identifiers** | User ID (`playerId`) | Yes *(cloud sync)* | No | No | App Functionality |
| **Identifiers** | Device ID (`IDFA` / ad ID) | Yes *(IDFA only if ATT = Authorized)* | No | Yes *(if ATT = Authorized)* | Third-Party Advertising |
| **Usage Data** | Advertising Data (ad views/clicks) | Yes | No | Yes *(if ATT granted)* | Third-Party Advertising, Analytics |
| **Usage Data** | Product Interaction | Yes | No | No | App Functionality, Analytics |
| **Diagnostics** | Crash Data & Performance Data | Yes *(from Ad SDK)* | No | No | App Functionality, Analytics |

### Apple Privacy Manifest (`PrivacyInfo.xcprivacy`) Reminder (Mandatory Since May 2024)
Even in Capacitor WebView builds, iOS App Review requires `PrivacyInfo.xcprivacy` inside the app target declaring:
- `NSPrivacyTracking`: `true` if using `IDFA` / tracking SDKs, else `false`.
- `NSPrivacyAccessedAPITypes`: Include required-reason API categories triggered by Capacitor/plugins (commonly `NSPrivacyAccessedAPICategoryUserDefaults` with reason `CA92.1`, and `NSPrivacyAccessedAPICategoryFileTimestamp` / `SystemBootTime` if used by native plugins or Ad SDKs). Check Xcode's **Archive → Generate Privacy Report** before uploading!

---

## 3. Google Play Data Safety Declarations

> Configure in **Google Play Console → Policy → App content → Data safety**.

### 3.1 Top-Level Questions
| Question | Answer | Notes |
|---|---|---|
| Does your app collect or share any of the required user data types? | **Yes** *(if Cloud Sync, Receipt Verification, or Ad SDK is active)* | Select **No** only if strictly offline local-only build with zero network SDKs |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | Enforced via HTTPS/TLS (`androidScheme: 'https'`, `allowMixedContent: false` in `capacitor.config.ts`) |
| Do you provide a way for users to request that their data is deleted? | **Yes** | Provide `[PRIVACY_POLICY_URL]#5-data-retention--deletion-rights` and/or dedicated deletion form URL; explain local clear + `[CONTACT_EMAIL]` cloud-save deletion by `playerId` |
| Does your app offer account creation? | **No** | Anonymous local `playerId`; no username/password/email registration |

### 3.2 Data Type Declarations (Ad-Supported + Cloud Sync Launch Build)

| Category | Data Type | Collected | Shared | Ephemeral? | Required / Optional? | Purpose(s) |
|---|---|:---:|:---:|:---:|:---:|---|
| **Financial info** | Purchase history | Yes | No | No | Optional *(only if user buys IAP)* | App functionality, Fraud prevention |
| **App info and performance** | Crash logs *(if Ad/Crash SDK included)* | Yes | Yes *(if Ad SDK)* | No | Required | Analytics, App functionality |
| **App info and performance** | Diagnostics *(frame/perf telemetry)* | Yes *(if sent off-device)* | No | No | Required | Analytics, App functionality |
| **App activity** | App interactions *(gameplay/ad views)* | Yes | Yes *(Ad SDK)* | No | Required *(gameplay)* / Optional *(rewarded ads)* | App functionality, Advertising or marketing, Analytics |
| **Location** | Approximate location *(IP-derived by Ad SDK)* | Yes *(if Ad SDK)* | Yes *(if Ad SDK)* | Yes/No per Ad SDK | Optional | Advertising or marketing |
| **Device or other IDs** | Device or other IDs (`playerId`, `AAID` if Ad SDK) | Yes | Yes *(`AAID` to Ad SDK)* | No | Required *(`playerId`)* / Optional *(`AAID`)* | App functionality, Fraud prevention, Advertising or marketing |

> **Important Cross-Check:** Remove any row tagged *(if Ad SDK)* if you ship a build without an advertising SDK — Play Console reviews actual binary SDK traffic during Pre-launch Checks and flags mismatches!

---

## 4. Age Rating Questionnaire (Apple `4+` / Google Play `Everyone`)

### 4.1 Apple App Store Connect (Target Rating: **`4+`**)
| Content Descriptor | Answer |
|---|---|
| Cartoon or Fantasy Violence | None |
| Realistic Violence | None |
| Prolonged Graphic or Sadistic Realistic Violence | None |
| Profanity or Crude Humor | None |
| Mature / Suggestive Themes | None |
| Horror / Fear Themes | None |
| Medical / Treatment Information | None |
| Alcohol, Tobacco, or Drug Use or References | None |
| Simulated Gambling *(slots, poker, betting wheels, etc.)* | None *(keep Contracts/Surges deterministic or clearly non-gambling!)* |
| Sexual Content or Nudity | None |
| Graphic Sexual Content and Nudity | None |
| Unrestricted Web Access *(embedded browser allowing open web)* | No *(game runs local bundled assets only)* |
| Gambling with Real Money | No |
| Contests *(optional sweepstakes)* | No |
| **Made for Kids?** | **No** *(select General Audience `4+` — avoids Kids Category SDK restrictions while staying family-safe)* |

> **Guardrail Warning:** Do **not** add random loot-box "mystery chests" or spinning casino wheels without re-checking simulated gambling / loot-box disclosures (and probability disclosures required by Apple 3.1.1!).

### 4.2 Google Play IARC Content Rating (Target: **`Everyone` / PEGI `3` / USK `0` / CERO `A`**)
| Question | Answer |
|---|---|
| Category | Game |
| Violence, Blood, Fear, Sexuality, Profanity, Controlled Substances | **No** to all |
| Gambling / Simulated Gambling | **No** |
| Users interact / exchange content (chat, profiles, UGC)? | **No** |
| Shares current physical location with other users? | **No** |
| Allows users to purchase digital goods? | **Yes** *(triggers IARC "In-Game Purchases" consumer badge)* |
| **Target Age Group (Play Families Policy)** | Select **`13–15`, `16–17`, `18+`** *(General Audience, NOT "Designed for Families" <13)* unless you intentionally configure strict Families-Certified Ad SDKs + zero behavioral ads. Selecting `<13` triggers strict Google Play Families Policy requirements! |

---

## 5. IAP & Rewarded Ads Disclosure Compliance Checklist

### 5.1 Planned In-App Purchase Catalog (Matched to `src/core/types.ts` Entitlements)
| SKU / Entitlement Flag | Product Type | Apple Guideline / Play Policy Rule | Required In-Game UI Disclosure |
|---|---|---|---|
| `vipActive` (VIP Pass) | **Auto-Renewable Subscription** | Apple **3.1.2** & Google Play Subscriptions Policy | Display **exact localized price & billing period** (e.g., `/month`), **auto-renewal terms**, **what's included** (e.g., 24h offline cap, bonuses), **how to cancel** (24h prior on iOS / Play Subscriptions on Android), clickable **Terms of Use** & **Privacy Policy** links, and prominent **Restore Purchases** button. |
| `noAds` (No Ads Pack) | **Non-Consumable** | Apple **3.1.1** & Play Billing | Clarify clearly whether it removes optional interstitials/grants instant ad-free rewarded boost claims (never misrepresent). Must be restorable across reinstalls/devices via **Restore Purchases**. |
| `starterPackOwned` (Starter Pack) | **Non-Consumable** (one-time bundle) | Apple **3.1.1** & Play Billing | Show exact bundle contents and quantities before purchase tap; gray out / hide once owned; restorable if linked entitlement. |
| Gems Packs (`gems_*`) | **Consumable** | Apple **3.1.1** & Play Billing | Display exact Gem count and localized OS-fetched price from StoreKit 2 / Play Billing (`product.displayPrice` — never hardcode `$4.99`!). Confirm currency grants atomically *after* verified transaction finish/acknowledge (`acknowledgePurchase` within 3 days on Android or Google auto-refunds!). |

### 5.2 Mandatory Billing & Platform Checklist
- [ ] **No External Payment Bypass:** All digital goods unlocked inside the game use **Apple StoreKit 2** (iOS) and **Google Play Billing v7+** (Android) only (unless operating under a verified regional entitlement such as EU DMA alternative terms — not required for standard launch).
- [ ] **Localized Real-Time Pricing:** UI renders `displayPrice` / `formattedPrice` returned by the native store SDK — no hardcoded currency symbols or fake strike-through discounts.
- [ ] **Restore Purchases Button:** Visible inside `Shop` tab and/or `Settings` modal on iOS (mandatory for Apple App Review!) and Android.
- [ ] **Android Acknowledge / Consume:** Every consumable Gem purchase is `consumed`; every non-consumable (`noAds`, `starterPackOwned`) and subscription (`vipActive`) is `acknowledged` server-side or immediately post-grant so Play doesn't auto-refund after 3 days.
- [ ] **Pending / Deferred Transactions:** Handle **Ask to Buy** (iOS parental approval) and **Slow/Pending Cash Payments** (Android) gracefully without blocking UI or granting unverified items.
- [ ] **Subscription Management Link:** In-game button opens iOS `itms-apps://apps.apple.com/account/subscriptions` / Android Play Subscriptions deep link for active VIP subscribers.
- [ ] **Loot Box / Odds Check:** If any randomized reward box is ever sold for real money or premium Gems purchasable with real money, display exact drop-rate percentages prior to purchase (Apple **3.1.1**).

### 5.3 Rewarded Video Ads Compliance Checklist
- [ ] **100% Opt-In:** Every rewarded video placement uses an explicit, unambiguous CTA button with a video/play icon (e.g., `"Watch Ad → 2× Profit (30m)"`). No forced auto-play ads on launch or mid-tap.
- [ ] **Graceful No-Fill Fallback:** If an ad fails to load or the user is offline, show a friendly toast (`"Ad unavailable — try again shortly"`) without locking gameplay or throwing unhandled exceptions.
- [ ] **Ad-Free / Reward Completion Guarantee:** Grant the reward strictly inside the SDK's verified `rewarded` callback (never on ad open or close).
- [ ] **Apple ATT Prompt (`NSUserTrackingUsageDescription`):** Show Apple's native App Tracking Transparency dialog **only** if `IDFA` / cross-app tracking is enabled by your ad SDK — and **never** gate gameplay or offer Gems/rewards for tapping "Allow"! Show a neutral explanation before the prompt if desired.
- [ ] **EEA/UK Consent (GDPR / IAB TCF v2.2):** If serving Google AdMob in the EEA/UK/Switzerland, integrate Google's **User Messaging Platform (UMP) SDK** before initializing ads, and provide a **"Privacy Options"** button inside in-game Settings so users can update consent later.
- [ ] **No Click-Bait / Ad-Safe Placement:** Keep rewarded ad buttons at least `16px` clear of gameplay tap-boost hitboxes and `×` close controls to prevent accidental taps (Google AdMob invalid traffic policy + Apple 2.5.18).
- [ ] **Test Ads Only During Dev/Review:** Use official AdMob test unit IDs in staging/QA builds; never click live production ads during testing.
- [ ] **Privacy Policy & Data Safety Alignment:** Ensure Google Play `Contains Ads` flag matches `Yes` if the ad SDK is integrated, and App Store Privacy Nutrition Label matches Scenario B above.
