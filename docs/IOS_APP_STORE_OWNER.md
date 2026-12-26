# iOS build and App Store — what is done, and what you must do

This repo now contains a Capacitor iOS project that builds for the iOS Simulator and archives an **unsigned** Release build. Signing and App Store upload need your Apple Developer account, which is not set up yet.

## What already works

- Native iOS app under `ios/`
- Display name: **Ironline Tycoon**
- Placeholder bundle ID: `com.ironlinestudio.railempire` (change this if you want a different ID)
- Portrait-only iPhone app
- App icon and launch screen
- Opt-in rewarded ads wired with **Google test AdMob IDs**
- GitHub Actions workflow **Build iOS (Capacitor, unsigned)** on a macOS runner

The unsigned CI archive is useful to prove the project compiles. It cannot be installed on a real iPhone or uploaded to App Store Connect.

## Change these placeholders before release

| What | Where | Replace with |
|---|---|---|
| Bundle ID | `capacitor.config.ts` (`appId`) and Xcode target `PRODUCT_BUNDLE_IDENTIFIER` | The ID you register in Apple Developer / App Store Connect |
| AdMob iOS app ID | `ios/App/App/Info.plist` → `GADApplicationIdentifier` | Your AdMob iOS app ID (`ca-app-pub-…~…`) |
| AdMob rewarded unit IDs | `src/monetization/catalog.ts` iOS `adUnitIds` | Your four iOS rewarded unit IDs (today every placement uses Google's test rewarded unit) |
| Version / build | Xcode `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` | Bump the build number on every TestFlight upload |

Google test IDs currently in the project:

- App ID: `ca-app-pub-3940256099942544~1458002511`
- Rewarded unit: `ca-app-pub-3940256099942544/1712485313`

Never ship those test IDs to the App Store.

## What you must do yourself for the App Store

1. Enroll in the [Apple Developer Program](https://developer.apple.com/programs/) ($99/year) and wait for approval.
2. In [Apple Developer Identifiers](https://developer.apple.com/account/resources/identifiers/list), register the bundle ID. Enable **In-App Purchase** if you ship IAP.
3. In [App Store Connect](https://appstoreconnect.apple.com/), create the app record named **Ironline Tycoon: Rail Empire**.
4. On a Mac with Xcode 27+:
   ```bash
   npm ci
   npm run build
   npx cap sync ios
   npx cap open ios
   ```
5. In Xcode, select the **App** target → **Signing & Capabilities**:
   - Turn on **Automatically manage signing**
   - Choose your Team
   - Add the **In-App Purchase** capability
6. Create the IAP products in App Store Connect (Starter Pack, Gems, No Ads, VIP) using the SKUs in `src/monetization/catalog.ts`.
7. Replace the Google test AdMob IDs with your live IDs, then rebuild.
8. Archive a **signed** build: **Product → Archive → Distribute App → App Store Connect**.
9. Fill App Store Connect: screenshots, privacy nutrition labels, age rating, privacy policy URL, and review notes that ads are opt-in rewarded videos only.
10. Submit for review.

## GitHub secrets to add later (optional signed CI)

The current workflow builds unsigned on purpose. After you have an Apple Developer account, you can add signing by storing these as GitHub Actions secrets (never commit them):

| Secret | Purpose |
|---|---|
| `APPLE_TEAM_ID` | Your 10-character Team ID |
| `IOS_CERTIFICATE_P12` | Base64-encoded Apple Distribution `.p12` |
| `IOS_CERTIFICATE_PASSWORD` | Password for that `.p12` |
| `IOS_PROVISIONING_PROFILE` | Base64-encoded App Store `.mobileprovision` |
| `APP_STORE_CONNECT_API_KEY_ID` | App Store Connect API key ID |
| `APP_STORE_CONNECT_API_ISSUER_ID` | API issuer ID |
| `APP_STORE_CONNECT_API_KEY` | Contents of the `.p8` API key |

Until those exist, keep using the unsigned workflow and sign locally in Xcode.

## Local simulator run

```bash
npm ci
npm run build
npx cap sync ios
npx cap run ios
```
