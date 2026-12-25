# Ironline Tycoon: Rail Empire — Store Asset Export Guide

> **Owner:** `@shader-lighting-artist`  
> **App ID / Bundle ID:** `com.ironlinestudio.railempire`  
> **Display Name (`capacitor.config.ts`):** `Ironline Tycoon`  
> **Splash / Shell Backdrop Hex:** `#0b1826` (strict parity with [`capacitor.config.ts`](file:///home/antigravity/rail-empire/capacitor.config.ts))  
> **Style Reference:** [`docs/VISUAL_STYLE_GUIDE.md`](file:///home/antigravity/rail-empire/docs/VISUAL_STYLE_GUIDE.md)

---

## 1. Master Vector Source Files

All branding & store artwork is authored as pure, self-contained XML SVGs with **zero external `href` dependencies** and clean `viewBox` definitions so they rasterize identically across `rsvg-convert`, `sharp`, Chromium, Safari, Figma, Xcode, and Android Studio.

| Source File | Dimensions / `viewBox` | Purpose | Safe Zone Notes |
|---|---|---|---|
| `store-assets/app-icon-1024.svg` | `1024 × 1024` (`0 0 1024 1024`) | iOS AppIcon, Google Play 512 icon, Android Adaptive & legacy launcher icons | Full-bleed square (no baked corner radius or outer shadow). Hero locomotive & coin burst stay inside Apple squircle and Android 66% circular mask. |
| `store-assets/feature-graphic-1024x500.svg` | `1024 × 500` (`0 0 1024 500`) | Google Play Store Feature Graphic (4-era Steam → Diesel → Electric → Maglev arc) | Wordmark `IRONLINE TYCOON`, tagline, and era pills stay clear of outer ~15% edge crops. |
| `store-assets/splash-1280.svg` | `1280 × 1280` (`0 0 1280 1280`) | Capacitor Splash Screen emblem on exact `#0b1826` navy canvas | Centered emblem sits inside central ~760×760 px safe area for `CENTER_CROP` across 20:9 phones and 4:3 iPads. |

---

## 2. Required Export Dimensions Matrix

### 2.1 Apple App Store & iOS `AppIcon.appiconset`

> **IMPORTANT:** Apple App Store Connect **rejects** any `1024×1024` icon containing an alpha channel or rounded transparent corners. Always flatten onto `#0b1826` and export in **sRGB** PNG.

| Asset / Slot | Pixel Size | Scale | File Name Convention | Notes |
|---|---:|---|---|---|
| **App Store Marketing Icon** | `1024 × 1024` | `1x` | `AppIcon-1024.png` | **No alpha channel.** Also serves as Xcode 14+ *Single Size* universal source! |
| iPhone Notification | `40 × 40` | `2x` | `AppIcon-20@2x.png` | Legacy Xcode matrix |
| iPhone Notification | `60 × 60` | `3x` | `AppIcon-20@3x.png` | Legacy Xcode matrix |
| iPhone Settings | `58 × 58` | `2x` | `AppIcon-29@2x.png` | Legacy Xcode matrix |
| iPhone Settings | `87 × 87` | `3x` | `AppIcon-29@3x.png` | Legacy Xcode matrix |
| iPhone Spotlight | `80 × 80` | `2x` | `AppIcon-40@2x.png` | Legacy Xcode matrix |
| iPhone Spotlight | `120 × 120` | `3x` | `AppIcon-40@3x.png` | Legacy Xcode matrix |
| iPhone App | `120 × 120` | `2x` | `AppIcon-60@2x.png` | Legacy Xcode matrix |
| iPhone App | `180 × 180` | `3x` | `AppIcon-60@3x.png` | Legacy Xcode matrix |
| iPad Notification | `20 × 20` | `1x` | `AppIcon-20.png` | Legacy Xcode matrix |
| iPad Notification | `40 × 40` | `2x` | `AppIcon-20@2x-ipad.png` | Legacy Xcode matrix |
| iPad Settings | `29 × 29` | `1x` | `AppIcon-29.png` | Legacy Xcode matrix |
| iPad Settings | `58 × 58` | `2x` | `AppIcon-29@2x-ipad.png` | Legacy Xcode matrix |
| iPad Spotlight | `40 × 40` | `1x` | `AppIcon-40.png` | Legacy Xcode matrix |
| iPad Spotlight | `80 × 80` | `2x` | `AppIcon-40@2x-ipad.png` | Legacy Xcode matrix |
| iPad App | `76 × 76` | `1x` | `AppIcon-76.png` | Legacy Xcode matrix |
| iPad App | `152 × 152` | `2x` | `AppIcon-76@2x.png` | Legacy Xcode matrix |
| iPad Pro App (`12.9"`) | `167 × 167` | `2x` | `AppIcon-83.5@2x.png` | Legacy Xcode matrix |

> **Xcode 14+ Tip:** You can select **AppIcon → Attribute Inspector → iOS: Single Size** and supply only `AppIcon-1024.png` — Xcode generates every smaller iPhone/iPad/Watch size automatically.

### 2.2 Google Play Store Listing Graphics

| Asset | Exact Dimensions | Format / Limits | Source SVG |
|---|---:|---|---|
| **Hi-Res App Icon** | `512 × 512` | PNG (32-bit, sRGB, **no baked rounded mask**, ≤ `1,024 KB`) | `store-assets/app-icon-1024.svg` |
| **Feature Graphic** | `1024 × 500` | PNG or 24-bit JPEG (**no alpha**, ≤ `15 MB`) | `store-assets/feature-graphic-1024x500.svg` |

### 2.3 Android Adaptive Icon & Legacy Launcher Icons

Adaptive icons use a `108dp × 108dp` canvas where only the center **`66dp × 66dp` (61.1%)** is guaranteed visible across all OEM masks (circle, squircle, teardrop, rounded square).

| Density Bucket | Adaptive Layer (`108dp`) | Legacy Launcher (`48dp`) | Output Path |
|---|---:|---:|---|
| `mdpi` (`1x`) | `108 × 108` | `48 × 48` | `android/app/src/main/res/mipmap-mdpi/` |
| `hdpi` (`1.5x`) | `162 × 162` | `72 × 72` | `android/app/src/main/res/mipmap-hdpi/` |
| `xhdpi` (`2x`) | `216 × 216` | `96 × 96` | `android/app/src/main/res/mipmap-xhdpi/` |
| `xxhdpi` (`3x`) | `324 × 324` | `144 × 144` | `android/app/src/main/res/mipmap-xxhdpi/` |
| `xxxhdpi` (`4x`) | `432 × 432` | `192 × 192` | `android/app/src/main/res/mipmap-xxxhdpi/` |

Required files per `mipmap-*` folder:
- `ic_launcher_foreground.png` (scale `app-icon-1024.svg` inside safe zone or export at `108dp` density)
- `ic_launcher_background.png` (solid `#0b1826` or matching XML `<color name="ic_launcher_background">#0b1826</color>`)
- `ic_launcher.png` (legacy square/rounded launcher)
- `ic_launcher_round.png` (legacy round launcher)

> **Optional Android 13+ Themed Icon:** Provide a simplified single-color `ic_launcher_monochrome.xml` vector in `mipmap-anydpi-v26/ic_launcher.xml`.

### 2.4 Capacitor Splash Screen (`SplashScreen.backgroundColor = '#0b1826'`)

| Target | Dimensions | Output Path | Notes |
|---|---:|---|---|
| **`@capacitor/assets` Universal Master** | `2732 × 2732` | `resources/splash.png` | Recommended! Center `splash-1280.svg` on `#0b1826` (`2732×2732`). Same for `resources/splash-dark.png`. |
| **`@capacitor/assets` Icon Master** | `1024 × 1024` | `resources/icon-only.png` | Pair with `resources/icon-background.png` (`#0b1826`). |
| iOS Universal Launch Image | `2732 × 2732` | `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png` | Also copy as `-1.png` and `-2.png` for `@2x`/`@3x` slots |
| Android Default Splash | `480 × 320` / `1280 × 1280` | `android/app/src/main/res/drawable/splash.png` | Matches `backgroundColor: '#0b1826'` |
| Android Portrait Splash Set | `mdpi` `320×480` · `hdpi` `480×800` · `xhdpi` `720×1280` · `xxhdpi` `960×1600` · `xxxhdpi` `1280×1920` | `res/drawable-port-*/splash.png` | Fill outer margin with `#0b1826` |
| Android Landscape Splash Set | `mdpi` `480×320` · `hdpi` `800×480` · `xhdpi` `1280×720` · `xxhdpi` `1600×960` · `xxxhdpi` `1920×1280` | `res/drawable-land-*/splash.png` | Fill outer margin with `#0b1826` |
| Android 12+ Splash API Icon | `1152 × 1152` (432dp) | `res/drawable/ic_splash_icon.png` | Keeps emblem inside 66% circle on `#0b1826` `windowSplashScreenBackground` |

---

## 3. Export Commands

### 3.1 Option A — `rsvg-convert` (Recommended CLI)

Install:
- **macOS:** `brew install librsvg`
- **Ubuntu / Debian:** `sudo apt-get update && sudo apt-get install -y librsvg2-bin`

Run from `/home/antigravity/rail-empire`:

```bash
mkdir -p store-assets/out/{ios,play-store,android,resources}

# --- Apple App Store & Xcode Single-Size Icon (No Alpha!) ---
rsvg-convert -w 1024 -h 1024 --background-color="#0b1826" \
  store-assets/app-icon-1024.svg -o store-assets/out/ios/AppIcon-1024.png

# Legacy iOS AppIcon matrix (if not using Xcode 14+ Single Size)
for sz in 20 29 40 58 60 76 80 87 120 152 167 180; do
  rsvg-convert -w "$sz" -h "$sz" --background-color="#0b1826" \
    store-assets/app-icon-1024.svg -o "store-assets/out/ios/AppIcon-${sz}.png"
done

# --- Google Play Store Listing ---
rsvg-convert -w 512 -h 512 --background-color="#0b1826" \
  store-assets/app-icon-1024.svg -o store-assets/out/play-store/icon-512x512.png

rsvg-convert -w 1024 -h 500 --background-color="#0b1826" \
  store-assets/feature-graphic-1024x500.svg -o store-assets/out/play-store/feature-graphic-1024x500.png

# --- Android Legacy & Adaptive Foreground Densities ---
rsvg-convert -w 48  -h 48  --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_launcher-mdpi.png
rsvg-convert -w 72  -h 72  --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_launcher-hdpi.png
rsvg-convert -w 96  -h 96  --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_launcher-xhdpi.png
rsvg-convert -w 144 -h 144 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_launcher-xxhdpi.png
rsvg-convert -w 192 -h 192 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_launcher-xxxhdpi.png

rsvg-convert -w 108 -h 108 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_fg-mdpi.png
rsvg-convert -w 162 -h 162 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_fg-hdpi.png
rsvg-convert -w 216 -h 216 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_fg-xhdpi.png
rsvg-convert -w 324 -h 324 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_fg-xxhdpi.png
rsvg-convert -w 432 -h 432 --background-color="#0b1826" store-assets/app-icon-1024.svg -o store-assets/out/android/ic_fg-xxxhdpi.png

# --- Capacitor Splash Master (center 1280 emblem inside 2732x2732 #0b1826) ---
rsvg-convert -w 1280 -h 1280 --background-color="#0b1826" \
  store-assets/splash-1280.svg -o store-assets/out/resources/splash-1280.png

# If ImageMagick is installed, pad splash-1280.png cleanly to 2732x2732:
# magick store-assets/out/resources/splash-1280.png -background "#0b1826" -gravity center -extent 2732x2732 resources/splash.png
```

> **Note on `rsvg-convert` Alpha Removal:** Some older versions of `rsvg-convert` still emit an RGBA PNG header even with `--background-color`. Strip alpha before App Store Connect upload via ImageMagick (`magick AppIcon-1024.png -alpha off -colorspace sRGB AppIcon-1024.png`) or use the `sharp` script below, which guarantees RGB (no alpha) automatically!

---

### 3.2 Option B — `sharp` (Node.js Automated Full Export — Zero Alpha Guaranteed)

Install once (temp or dev): `npm i --no-save sharp`

Run this one-shot script to generate **every** iOS, Play Store, Android Adaptive, and Capacitor `@capacitor/assets` master PNG with sRGB color and exact `#0b1826` flattening:

```mjs
// save as scratch/export-assets.mjs and run: node scratch/export-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const NAVY = '#0b1826';
const out = (p) => {
  const full = path.join('store-assets/out', p);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  return full;
};

const iconSvg = fs.readFileSync('store-assets/app-icon-1024.svg');
const featureSvg = fs.readFileSync('store-assets/feature-graphic-1024x500.svg');
const splashSvg = fs.readFileSync('store-assets/splash-1280.svg');

// 1. iOS App Store 1024x1024 (RGB, NO alpha channel)
await sharp(iconSvg, { density: 144 })
  .resize(1024, 1024)
  .flatten({ background: NAVY })
  .removeAlpha()
  .toColorspace('srgb')
  .png({ compressionLevel: 9 })
  .toFile(out('ios/AppIcon-1024.png'));

// Legacy iOS AppIcon sizes
for (const sz of [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180]) {
  await sharp(iconSvg, { density: 144 })
    .resize(sz, sz)
    .flatten({ background: NAVY })
    .removeAlpha()
    .toColorspace('srgb')
    .png()
    .toFile(out(`ios/AppIcon-${sz}.png`));
}

// 2. Google Play Store 512x512 icon & 1024x500 feature graphic
await sharp(iconSvg, { density: 144 })
  .resize(512, 512)
  .flatten({ background: NAVY })
  .removeAlpha()
  .toColorspace('srgb')
  .png({ compressionLevel: 9 })
  .toFile(out('play-store/icon-512x512.png'));

await sharp(featureSvg, { density: 144 })
  .resize(1024, 500)
  .flatten({ background: NAVY })
  .removeAlpha()
  .toColorspace('srgb')
  .png({ compressionLevel: 9 })
  .toFile(out('play-store/feature-graphic-1024x500.png'));

// 3. Android Adaptive foregrounds (with extra safe-zone inset padding) & legacy icons
const densities = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
];
for (const [name, legacySz, adaptiveSz] of densities) {
  await sharp(iconSvg, { density: 144 })
    .resize(legacySz, legacySz)
    .flatten({ background: NAVY })
    .png()
    .toFile(out(`android/mipmap-${name}/ic_launcher.png`));

  // Inset artwork to ~72% of 108dp canvas so circular/squircle masks never clip details
  const innerSz = Math.round(adaptiveSz * 0.74);
  const pad = Math.floor((adaptiveSz - innerSz) / 2);
  const innerBuf = await sharp(iconSvg, { density: 144 })
    .resize(innerSz, innerSz)
    .png()
    .toBuffer();

  await sharp({
    create: { width: adaptiveSz, height: adaptiveSz, channels: 4, background: NAVY },
  })
    .composite([{ input: innerBuf, left: pad, top: pad }])
    .flatten({ background: NAVY })
    .png()
    .toFile(out(`android/mipmap-${name}/ic_launcher_foreground.png`));
}

// 4. Capacitor @capacitor/assets master splash (2732x2732 on #0b1826)
const splashInner = await sharp(splashSvg, { density: 144 })
  .resize(1280, 1280)
  .png()
  .toBuffer();

await sharp({
  create: { width: 2732, height: 2732, channels: 4, background: NAVY },
})
  .composite([{ input: splashInner, left: 726, top: 726 }])
  .flatten({ background: NAVY })
  .removeAlpha()
  .toColorspace('srgb')
  .png({ compressionLevel: 9 })
  .toFile(out('resources/splash.png'));

console.log('Export complete → store-assets/out/');
```

Then run Capacitor's official asset generator to populate both native projects cleanly:

```bash
cp store-assets/out/ios/AppIcon-1024.png resources/icon-only.png
cp store-assets/out/resources/splash.png resources/splash.png
cp store-assets/out/resources/splash.png resources/splash-dark.png

npx @capacitor/assets generate \
  --ios \
  --android \
  --iconBackgroundColor '#0b1826' \
  --splashBackgroundColor '#0b1826' \
  --splashBackgroundColorDark '#0b1826'
```

---

### 3.3 Option C — Headless Google Chrome (Preview / Zero-Install Fallback)

If neither `rsvg-convert` nor `sharp` is installed, Chrome renders SVG fonts & gradients accurately:

```bash
google-chrome --headless=new --disable-gpu --no-sandbox \
  --window-size=1024,1024 --hide-scrollbars --force-device-scale-factor=1 \
  --screenshot=AppIcon-1024.png "file://$(pwd)/store-assets/app-icon-1024.svg"
```

*(For exact framing with zero browser chrome or scrollbar padding, wrap the `<img>` in a minimal HTML page styled with `margin:0;overflow:hidden;background:#0b1826`.)*

---

## 4. Xcode & Android Studio Integration Steps

### 4.1 Xcode (`ios/App/App/Assets.xcassets`)
1. Open `npx cap open ios`.
2. Select **`App → Assets.xcassets → AppIcon`**.
3. In the Attributes Inspector, set **iOS** to **Single Size** and drop `store-assets/out/ios/AppIcon-1024.png` into the `1024×1024` well.
4. Confirm **`Contents.json`** has `"idiom": "universal", "platform": "ios", "size": "1024x1024"`.
5. Select **`Assets.xcassets → Splash`** and verify `LaunchScreen.storyboard` background color is set to **sRGB `#0B1826`** (`R:11 G:24 B:38`) so there is zero white flash before Capacitor renders.

### 4.2 Android Studio (`android/app/src/main/res/`)
1. Open `npx cap open android`.
2. Right-click **`app/res` → New → Image Asset** (or run `@capacitor/assets generate --android` above).
3. Set **Background Layer → Color** to **`#0B1826`**.
4. Import `store-assets/out/ios/AppIcon-1024.png` (or `ic_launcher_foreground.png`) into **Foreground Layer**, verifying the locomotive, headlamp, and golden coins stay inside the **safe zone circle preview**!
5. Update `android/app/src/main/res/values/styles.xml` / `themes.xml`:
   - `android:windowSplashScreenBackground`: `#0b1826`
   - `android:statusBarColor`: `#0b1826`
   - `android:navigationBarColor`: `#0b1826`

---

## 5. Pre-Submission QA Checklist

- [ ] `AppIcon-1024.png` is exactly `1024 × 1024`, **RGB (no alpha)**, sRGB color profile.
- [ ] `icon-512x512.png` is exactly `512 × 512`, **≤ 1 MB**, full square (no transparent rounded corners).
- [ ] `feature-graphic-1024x500.png` is exactly `1024 × 500`, **no alpha**, crisp title readable at `320px` thumbnail width.
- [ ] Adaptive icon preview checked across **Circle**, **Squircle**, **Rounded Square**, and **Teardrop** masks — hero headlamp & smokebox face stay fully centered and unclipped.
- [ ] `splash.png` edge pixels sample exactly `#0b1826` (RGB `11, 24, 38`) — zero visible border on launch across iPhone SE, iPhone 16 Pro Max, Pixel 9, and iPad.
- [ ] Icon silhouette legibility verified at `40 × 40` px notification size on both light and dark mobile wallpapers.
