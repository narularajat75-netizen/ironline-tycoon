# Ironline Tycoon: Rail Empire — Capacitor iOS & Android Packaging Guide

> **Owner:** `@aso-release-manager`  
> **Project Root:** `/home/antigravity/rail-empire`  
> **Config Reference:** [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts)  
> **Package Manifest:** [`package.json`](file:///home/antigravity/rail-empire/package.json)  
> **Last Updated:** 2026-12-25

This guide provides **exact copy-paste commands** to package, sign, test, and ship **Ironline Tycoon: Rail Empire** to **Apple TestFlight / App Store Connect** and **Google Play Console** once you supply your Apple Developer Team ID, Android upload keystore, and legal URLs.

---

## 0. Current Repo Audit & Config Verification

From [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts):

```ts
export default {
  appId: 'com.ironlinestudio.railempire',
  appName: 'Ironline Tycoon',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#0b1826',
    preferredContentMode: 'mobile',
    scrollEnabled: false,
  },
  android: {
    backgroundColor: '#0b1826',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#0b1826',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0e1b2a',
    },
    Haptics: {},
  },
};
```

> **Pre-Flight Audit Status:**
> 1. **Capacitor packages are not yet installed** in [`package.json`](file:///home/antigravity/rail-empire/package.json) (`dependencies` is currently `{}`). Step 1 below installs the exact runtime, CLI, platforms, and the 3 configured plugins (`SplashScreen`, `StatusBar`, `Haptics`).
> 2. **Splash / theme-color hex `#0b1826` alignment — RESOLVED:** [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts) (`ios.backgroundColor`, `android.backgroundColor`, `SplashScreen.backgroundColor`) and [`index.html`](file:///home/antigravity/rail-empire/index.html) (`theme-color` meta tag and `body` background) are now aligned to `#0b1826` *(matching [`docs/VISUAL_STYLE_GUIDE.md`](file:///home/antigravity/rail-empire/docs/VISUAL_STYLE_GUIDE.md))*. *Note: `StatusBar.backgroundColor` in `capacitor.config.ts` is still `#0e1b2a` if you want an exact match on the Android status bar too.*
> 3. **Legacy `bundledWebRuntime` removal — RESOLVED:** `bundledWebRuntime: false` has been removed from [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts) for clean Capacitor 6/7 compatibility.

---

## 1. Install Capacitor & Configured Plugins (One-Time)

Run inside `/home/antigravity/rail-empire`:

```bash
# Install Capacitor core, platforms, and the plugins referenced in capacitor.config.ts
npm install @capacitor/core @capacitor/splash-screen @capacitor/status-bar @capacitor/haptics
npm install -D @capacitor/cli @capacitor/ios @capacitor/android @capacitor/assets
```

> **Optional Native Monetization Plugins** *(add when wiring production StoreKit 2 / Play Billing / AdMob)*:
> - **StoreKit 2 / Play Billing:** e.g., `@revenuecat/purchases-capacitor` **or** `@capgo/native-purchases` **or** a custom Capacitor plugin in `ios/` and `android/` wrapping native StoreKit 2 & **Google Play Billing Library 8+ (latest: 9.2.1, Dec 2026)**. *(Note: PBL 7 passed its Aug 31 / Nov 1, 2026 publishing cutoff and can no longer be used for Play submissions.)*
> - **Rewarded Video Ads:** e.g., `@capacitor-community/admob` (paired with Google UMP consent SDK for EEA/UK).

---

## 2. Build & Verify the Web Bundle (`dist/`)

Before every native sync or release build, run the full verification suite:

```bash
cd /home/antigravity/rail-empire

# 1. Type-check, run unit tests, and build production bundle into dist/
npm run typecheck
npm test
npm run build

# 2. Confirm relative asset paths (vite.config.ts sets base: './') and inspect bundle size
ls -lh dist/
ls -lh dist/assets/
```

**Verify:**
- `dist/index.html` exists and references `./assets/...` (NOT `/assets/...`, which causes a blank white screen in Capacitor WebView).
- `sourcemap: false` is set in [`vite.config.ts`](file:///home/antigravity/rail-empire/vite.config.ts) (already configured!).
- Zero TypeScript or Vitest errors.

---

## 3. Generate App Icons & Splash Screens

Create a `resources/` folder at the repo root with two source master images (no text inside the icon; transparent-free sRGB PNG):
- `resources/icon.png` — `1024 × 1024 px` (RGB PNG, square corners, no alpha)
- `resources/icon-foreground.png` — `1024 × 1024 px` (optional Android adaptive icon foreground, centered in `66%` safe zone)
- `resources/icon-background.png` — `1024 × 1024 px` (solid `#0b1826`)
- `resources/splash.png` — `2732 × 2732 px` (centered logo on `#0b1826`)

After adding the native platforms (Steps 4 & 5), auto-generate every iOS & Android density:

```bash
npx capacitor-assets generate \
  --iconBackgroundColor '#0b1826' \
  --splashBackgroundColor '#0b1826' \
  --splashBackgroundColorDark '#0b1826'
```

---

## 4. iOS Packaging Guide (Xcode → TestFlight → App Store Connect)

> **Prerequisites (macOS only):**
> - macOS Sequoia / Sonoma with **Xcode 16+** (includes iOS 18 SDK, mandatory for App Store uploads starting April 2025).
> - Command Line Tools: `xcode-select --install`
> - CocoaPods (if using pod-based Capacitor plugins): `brew install cocoapods`
> - Active **Apple Developer Program** membership (\$99/year) with Team ID.

### 4.1 Add & Sync the iOS Native Project
```bash
# First time only — creates /home/antigravity/rail-empire/ios/
npx cap add ios

# Copy dist/ into ios/App/App/public and sync capacitor.config.ts + plugins
npm run build && npx cap sync ios

# Open workspace in Xcode (equivalent to npm run cap:ios)
npx cap open ios
```

### 4.2 Required Xcode & `Info.plist` Configuration
Open `ios/App/App.xcodeproj` (always open `App.xcworkspace` if CocoaPods is present!) and verify:

1. **General Tab → Identity:**
   - **Display Name:** `Ironline Tycoon`
   - **Bundle Identifier:** `com.ironlinestudio.railempire`
   - **Version (`CFBundleShortVersionString`):** `1.0.0` *(matches `package.json`)*
   - **Build (`CFBundleVersion`):** `1` *(increment on every TestFlight upload!)*
   - **Deployment Info → Minimum iOS:** `15.0`+ (recommended for StoreKit 2 full API support)
   - **Device Orientation:** Check **Portrait ONLY** (uncheck Landscape Left/Right — matches 9:16 design!). Also check *Requires full screen* if supporting iPad.
   - **Targeted Device Family:** `iPhone` (or `iPhone + iPad` only if you also capture 13" iPad screenshots for App Store Connect!).

2. **Signing & Capabilities Tab:**
   - Check **Automatically manage signing** and pick your **Apple Developer Team**.
   - Click **+ Capability** → add **In-App Purchase** (required for StoreKit 2).
   - Add **Push Notifications** / **iCloud** only if actively used (do **not** add unused capabilities).

3. **`ios/App/App/Info.plist` Mandatory Keys:**
```xml
<!-- Avoids Export Compliance questionnaire block on every TestFlight build -->
<key>ITSAppUsesNonExemptEncryption</key>
<false/>

<!-- Lock WebView/UI to Portrait -->
<key>UISupportedInterfaceOrientations</key>
<array>
  <string>UIInterfaceOrientationPortrait</string>
</array>

<!-- Status bar overlay dark navy theme -->
<key>UIStatusBarStyle</key>
<string>UIStatusBarStyleLightContent</string>
<key>UIViewControllerBasedStatusBarAppearance</key>
<true/>

<!-- ONLY add if AdMob / IDFA tracking is enabled! (Causes rejection if missing when IDFA linked) -->
<!--
<key>NSUserTrackingUsageDescription</key>
<string>Allow tracking to see more relevant optional video ads that support Ironline Tycoon.</string>
-->
```
*(If using Google AdMob on iOS, also add `GADApplicationIdentifier` and the current `SKAdNetworkItems` array per Google's latest iOS docs.)*

4. **`ios/App/App/PrivacyInfo.xcprivacy` (Mandatory Privacy Manifest):**
   - In Xcode: `File → New → File from Template → App Privacy`, save as `PrivacyInfo.xcprivacy` inside target `App`.
   - Set `NSPrivacyTracking` (`false` if no tracking, `true` if IDFA used).
   - Declare required-reason APIs (e.g., `NSPrivacyAccessedAPICategoryUserDefaults` reason `CA92.1`).
   - Confirm via `Product → Archive → Right-click Archive → Generate Privacy Report`.

5. **Safe-Area / Edge-to-Edge Check:**
   - [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts) sets `ios.contentInset: 'never'` and `scrollEnabled: false`, and [`index.html`](file:///home/antigravity/rail-empire/index.html) includes `viewport-fit=cover`. Test on **iPhone 16 Pro simulator** (Dynamic Island + home indicator) to verify Top HUD and Bottom Tab Bar use `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` cleanly.

### 4.3 Archive & Upload to TestFlight (GUI or CLI)

**Option A — Xcode Organizer (Recommended for First Ship):**
1. Select destination **`Any iOS Device (arm64)`**.
2. Menu: **`Product → Archive`**.
3. In Organizer: click **`Distribute App → App Store Connect → Upload`**.
4. Keep **Upload symbols** checked and **Manage Version and Build Number** as desired.
5. Wait ~5–15 min for processing in **App Store Connect → TestFlight**.

**Option B — Headless CLI (`xcodebuild` + `xcrun altool`):**
```bash
# 1. Create ios/ExportOptions.plist once (replace YOUR_TEAM_ID):
cat << 'EOF' > ios/ExportOptions.plist
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>teamID</key><string>YOUR_TEAM_ID</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>stripSwiftSymbols</key><true/>
</dict>
</plist>
EOF

# 2. Archive release build
# (Use -project ios/App/App.xcodeproj if no CocoaPods workspace exists)
xcodebuild -workspace ios/App/App.xcworkspace \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath build/ios/IronlineTycoon.xcarchive \
  archive \
  -allowProvisioningUpdates

# 3. Export signed .ipa
xcodebuild -exportArchive \
  -archivePath build/ios/IronlineTycoon.xcarchive \
  -exportPath build/ios/export \
  -exportOptionsPlist ios/ExportOptions.plist \
  -allowProvisioningUpdates

# 4. Upload to TestFlight via App Store Connect API Key (recommended)
xcrun altool --upload-app \
  --type ios \
  --file build/ios/export/App.ipa \
  --apiKey YOUR_ASC_KEY_ID \
  --apiIssuer YOUR_ASC_ISSUER_ID
```

### 4.4 App Store Connect Final Submission Checklist
- [ ] Create app record: Name `Ironline Tycoon: Rail Empire`, Bundle ID `com.ironlinestudio.railempire`, SKU `ironline-tycoon-ios`.
- [ ] Paste metadata & upload 6 screenshots from [`store-assets/STORE_LISTING.md`](file:///home/antigravity/rail-empire/store-assets/STORE_LISTING.md).
- [ ] Configure **In-App Purchases & Subscriptions** (matching `vipActive`, `noAds`, `starterPackOwned`, Gems packs) and add screenshots for each IAP so Apple can review them alongside v1.0.0!
- [ ] Complete **App Privacy Nutrition Label** using [`docs/PRIVACY_COMPLIANCE.md`](file:///home/antigravity/rail-empire/docs/PRIVACY_COMPLIANCE.md#2-apple-app-store-privacy-nutrition-label-matrix).
- [ ] Complete **Age Rating** → confirm **`4+`**.
- [ ] Add **App Review Notes**: explain that the game is local-first (no login required), how to trigger a rewarded ad (opt-in boost button), and note that StoreKit sandbox is active for IAP verification.
- [ ] Select the processed **TestFlight build**, attach all new IAP items to the version submission, and click **Add for Review**.

---

## 5. Android Packaging Guide (Android Studio / Gradle AAB → Google Play Console)

> **Prerequisites:**
> - **JDK 17 or 21** (Android Studio Hedgehog/Ladybug+ bundles JBR 17/21).
> - **Android Studio** with **Android SDK API 35+** (Google Play requires target API 35+ for new apps starting August 2025).
> - Active **Google Play Console** developer account (\$25 one-time).
> - Linux/macOS/Windows all work for Android builds!

### 5.1 Add & Sync the Android Native Project
```bash
# First time only — creates /home/antigravity/rail-empire/android/
npx cap add android

# Build web bundle and sync into android/app/src/main/assets/public
npm run build && npx cap sync android

# Optional: inspect in Android Studio (equivalent to npm run cap:android)
npx cap open android
```

### 5.2 Verify `android/app/src/main/AndroidManifest.xml` & `variables.gradle`
1. **SDK Versions (`android/variables.gradle`):**
   - `minSdkVersion = 24` *(Android 7.0+; required for modern WebView ES2022 & Google Play Billing Library 8+ / 9.2.1)*
   - `compileSdkVersion = 35` *(or latest required by Play)*
   - `targetSdkVersion = 35`

2. **Portrait Orientation Lock & Permissions (`android/app/src/main/AndroidManifest.xml`):**
```xml
<!-- Lock main activity to portrait and avoid recreating WebView on minor config changes -->
<activity
    android:name=".MainActivity"
    android:screenOrientation="portrait"
    android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
    android:exported="true"
    ...>
```
Verify permissions:
- `android.permission.INTERNET` (present by default)
- `com.android.vending.BILLING` (added automatically by your Google Play Billing Library 8+ / 9.2.1 plugin; verify in merged manifest)
- `com.google.android.gms.permission.AD_ID` *(only if using AdMob/AAID — ensure Data Safety matches!)*
- Confirm `android:usesCleartextTraffic` is **NOT** set to `true` (`capacitor.config.ts` already enforces `allowMixedContent: false` and `androidScheme: 'https'`).

3. **Production Debugging Disabled:**
   - Confirmed in [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts#L19): `webContentsDebuggingEnabled: false`. Never ship with Chrome DevTools debugging enabled.

### 5.3 Generate Your Release Upload Keystore (Once — Store Offline!)
```bash
mkdir -p ~/keystores

keytool -genkeypair \
  -v \
  -storetype PKCS12 \
  -keystore ~/keystores/ironline-upload.jks \
  -keyalg RSA \
  -keysize 4096 \
  -validity 10000 \
  -alias ironline-upload
```

> **CRITICAL:** Back up `ironline-upload.jks` and both passwords in a password manager / encrypted vault **immediately**. **NEVER** commit `.jks` or `keystore.properties` to Git! Enable **Google Play App Signing** so Google holds the app signing key and can reset your upload key if ever lost.

Add to `/home/antigravity/rail-empire/.gitignore`:
```gitignore
*.jks
*.keystore
android/keystore.properties
```

### 5.4 Configure Gradle Release Signing (`android/app/build.gradle`)
Create `android/keystore.properties` (local only, git-ignored):
```properties
storeFile=/absolute/path/to/ironline-upload.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=ironline-upload
keyPassword=YOUR_KEY_PASSWORD
```

In `android/app/build.gradle`, load `keystore.properties` and wire `signingConfigs.release` + versioning:
```groovy
def keystoreProperties = new Properties()
def keystorePropertiesFile = rootProject.file("keystore.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

android {
    defaultConfig {
        applicationId "com.ironlinestudio.railempire"
        versionCode 1        // Increment strictly (+1) on EVERY Play upload
        versionName "1.0.0"  // Matches package.json
    }
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled true
            shrinkResources false
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }
}
```
*(If using Play Billing / AdMob / Capacitor custom plugins, add their recommended `@JavascriptInterface` / Billing / AdMob `-keep` rules to `android/app/proguard-rules.pro` and test the minified release build on a real device!)*

### 5.5 Build & Verify the Signed `.aab` (Android App Bundle)
```bash
cd /home/antigravity/rail-empire/android

# Build signed release AAB
./gradlew clean bundleRelease

# Output location:
ls -lh app/build/outputs/bundle/release/app-release.aab

# Verify cryptographic signature
jarsigner -verify -verbose -certs app/build/outputs/bundle/release/app-release.aab | tail -n 20
```

*(Optional local install smoke test via `bundletool`)*:
```bash
bundletool build-apks \
  --bundle=app/build/outputs/bundle/release/app-release.aab \
  --output=/tmp/ironline.apks \
  --ks="$HOME/keystores/ironline-upload.jks" \
  --ks-key-alias=ironline-upload \
  --mode=universal
bundletool install-apks --apks=/tmp/ironline.apks
```

### 5.6 Google Play Console Upload & Launch Checklist
- [ ] **Create App:** Title `Ironline Tycoon: Rail Empire`, Default language `English (US)`, Type `Game`, `Free`.
- [ ] **Enable Play App Signing** (recommended default) when uploading your first `.aab`.
- [ ] **Store Listing:** Paste metadata & upload Feature Graphic (`1024×500`), Hi-Res Icon (`512×512`), and 6 Phone screenshots from [`store-assets/STORE_LISTING.md`](file:///home/antigravity/rail-empire/store-assets/STORE_LISTING.md).
- [ ] **App Content Declarations:**
  - Privacy Policy URL (`[PRIVACY_POLICY_URL]`)
  - Ads declaration (`Yes` if ad SDK included)
  - App Access (`All functionality available without special access` — local-first!)
  - Content Rating (IARC → **`Everyone`**)
  - Target Audience (`13–15`, `16–17`, `18+` general audience)
  - Data Safety (exact answers from [`docs/PRIVACY_COMPLIANCE.md`](file:///home/antigravity/rail-empire/docs/PRIVACY_COMPLIANCE.md#3-google-play-data-safety-declarations))
  - Advertising ID declaration (only if `AD_ID` permission present)
- [ ] **Monetize → Products:** Create In-App Products (`noAds`, `starterPackOwned`, Gems packs) & Subscriptions (`vipActive`) matching exact SKU IDs. Activate all products!
- [ ] **Testing Track Progression:**
  1. Upload `app-release.aab` to **Internal testing** → verify installs, haptics, audio, StoreKit/Billing test card flow, and Pre-Launch Report (zero crashes across Robo devices).
  2. Promote to **Closed testing** *(Note: new personal Google Play accounts created after Nov 2023 require **12+ opted-in testers for 14 continuous days** before Production access is unlocked!)*.
  3. Submit for **Production** with a **Staged Rollout** (`20% → 50% → 100%`) while monitoring Android Vitals (ANR `< 0.47%`, crash rate `< 1.09%`).

---

## 6. Fast Release Troubleshooting Matrix

| Symptom / Store Rejection | Root Cause | Exact Fix |
|---|---|---|
| Blank white screen after splash | Absolute `/assets/` paths in `dist/index.html` | Keep `base: './'` in [`vite.config.ts`](file:///home/antigravity/rail-empire/vite.config.ts) and re-run `npm run build && npx cap sync`. |
| Flash of wrong color on cold start | Splash vs shell hex mismatch | Keep `SplashScreen.backgroundColor`, `ios.backgroundColor`, `android.backgroundColor`, and `index.html` aligned to `#0b1826` *(**RESOLVED** in current config; optionally align `StatusBar.backgroundColor` from `#0e1b2a` to `#0b1826`)*. |
| Top HUD behind notch / Dynamic Island | `contentInset: 'never'` without CSS safe-area padding | Verify root layout applies `padding-top: env(safe-area-inset-top)` and `padding-bottom: env(safe-area-inset-bottom)`. |
| `ITMS-90078` / Export Compliance loop | Missing `ITSAppUsesNonExemptEncryption` | Add `<key>ITSAppUsesNonExemptEncryption</key><false/>` to `ios/App/App/Info.plist`. |
| `ITMS-90683` Missing Purpose String | Linked SDK references `IDFA` / tracking | Add `NSUserTrackingUsageDescription` to `Info.plist` (or remove tracking SDK if unused). |
| `ITMS-91053` Missing API Declaration | Missing `PrivacyInfo.xcprivacy` | Add Privacy Manifest to Xcode `App` target & inspect Archive Privacy Report. |
| Play Console rejects APK / unsigned bundle | Uploaded `.apk` or debug-signed `.aab` | Run `./gradlew clean bundleRelease` with `android/keystore.properties` present and upload `app-release.aab`. |
| Play Console rejects Billing Library version | Bundled Play Billing Library 7 (past Aug 31 / Nov 1, 2026 cutoff) | Upgrade billing plugin to **Google Play Billing Library 8+ (latest: 9.2.1, Dec 2026)**. |
| Play auto-refunds purchases after 3 days | Non-consumable / subscription not acknowledged | Call `acknowledgePurchase` (Google Play Billing Library 8+ / 9.2.1) server-side or immediately post-grant in your billing adapter. |

---

## 7. Required User Credentials & Placeholders Checklist (To Ship)

Provide these **only in your local machine / Xcode / Play Console** (never paste secret keys into chat):

- [ ] Legal entity name (`[COMPANY_LEGAL_NAME]`), postal address, support email (`[CONTACT_EMAIL]`)
- [ ] Live HTTPS URLs: `[PRIVACY_POLICY_URL]`, `[TERMS_OF_USE_URL]`, `[SUPPORT_URL]`
- [ ] **Apple:** Developer Team ID, App Store Connect API Key (for CLI upload), finalized IAP product IDs & pricing tiers
- [ ] **Android:** `ironline-upload.jks` + passwords in `android/keystore.properties`, Play Console service account JSON (optional CI upload), finalized Billing SKUs
- [ ] **Ads (if enabled):** Production AdMob iOS & Android App IDs + Rewarded Ad Unit IDs (replace test IDs only for release!)
- [ ] **Cloud Sync (if enabled):** Production Cloudflare Edge Worker endpoint URL + receipt validation secrets stored in Worker environment
