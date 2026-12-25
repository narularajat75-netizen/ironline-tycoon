# Ironline Tycoon: Rail Empire — Localized Store Listings (Day-1 Global Pack)

> **Owner:** `@localization-specialist`  
> **App ID / Bundle ID:** `com.ironlinestudio.railempire`  
> **Source Master (EN):** [`store-assets/STORE_LISTING.md`](file:///home/antigravity/rail-empire/store-assets/STORE_LISTING.md)  
> **In-App String Dictionary:** [`src/data/locales.ts`](file:///home/antigravity/rail-empire/src/data/locales.ts)  
> **Hard Limits:** Apple/Play Title `<= 30 chars` · Apple Subtitle `<= 30 chars` · Google Play Short Description `<= 80 chars`  
> **Last Validated:** 2026-12-25 (verified programmatically across UTF-16 code units, Unicode code points, and grapheme clusters)

---

## 1. Validation Matrix

| Locale | Language | Title (`<= 30`) | Subtitle (`<= 30`, iOS) | Short Description (`<= 80`, Play) | Status |
|---|---|---:|---:|---:|:---:|
| `en` *(ref)* | English | **28** / 30 | **28** / 30 | **78** / 80 | PASS |
| `es` | Spanish | **29** / 30 | **30** / 30 | **77** / 80 | PASS |
| `pt-BR` | Portuguese (Brazil) | **29** / 30 | **29** / 30 | **69** / 80 | PASS |
| `de` | German | **28** / 30 | **25** / 30 | **77** / 80 | PASS |
| `fr` | French | **28** / 30 | **30** / 30 | **78** / 80 | PASS |
| `ja` | Japanese | **22** / 30 | **15** / 30 | **51** / 80 | PASS |
| `hi` | Hindi | **30** / 30 *(23 graphemes)* | **24** / 30 *(18 graphemes)* | **77** / 80 *(55 graphemes)* | PASS |

> **Counting Note:** App Store Connect and Google Play enforce character caps using UTF-16 code units / Unicode code points (Devanagari vowel marks and virama count individually toward the 30/80 cap). Every entry above passes under UTF-16 code units, Unicode code points, **and** grapheme clusters. Zero `#1` superlatives, pricing claims, or competitor trademarks appear in any locale.

---

## 2. Localized Metadata Copy

### `es` — Spanish (`es-ES` / `es-MX`)

- **Title (App Store & Google Play):** `29 / 30 chars`
```text
Ironline Tycoon: Imperio Rail
```
- **Subtitle (Apple App Store):** `30 / 30 chars`
```text
Trenes Idle y Gestión de Carga
```
- **Short Description (Google Play):** `77 / 80 chars`
```text
Construye tu imperio de trenes, de vapor a maglev. ¡Gana dinero sin conexión!
```

---

### `pt-BR` — Portuguese (Brazil)

- **Title (App Store & Google Play):** `29 / 30 chars`
```text
Ironline Tycoon: Império Rail
```
- **Subtitle (Apple App Store):** `29 / 30 chars`
```text
Trens Idle e Gestão de Cargas
```
- **Short Description (Google Play):** `69 / 80 chars`
```text
Construa seu império ferroviário, do vapor ao maglev. Lucros offline!
```

---

### `de` — German (`de-DE`)

- **Title (App Store & Google Play):** `28 / 30 chars`
```text
Ironline Tycoon: Rail Empire
```
- **Subtitle (Apple App Store):** `25 / 30 chars`
```text
Idle-Zug & Fracht-Manager
```
- **Short Description (Google Play):** `77 / 80 chars`
```text
Bau dein Bahn-Imperium von Dampf bis Maglev auf & verdiene offline Millionen!
```

---

### `fr` — French (`fr-FR`)

- **Title (App Store & Google Play):** `28 / 30 chars`
```text
Ironline Tycoon: Empire Rail
```
- **Subtitle (Apple App Store):** `30 / 30 chars`
```text
Trains Idle et Gestion de Fret
```
- **Short Description (Google Play):** `78 / 80 chars`
```text
Bâtis ton empire ferroviaire, de la vapeur au maglev. Gains hors ligne inclus!
```

---

### `ja` — Japanese (`ja-JP`)

- **Title (App Store & Google Play):** `22 / 30 chars`
```text
Ironline Tycoon：鉄道帝国経営
```
- **Subtitle (Apple App Store):** `15 / 30 chars`
```text
蒸気からリニアまで放置鉄道経営
```
- **Short Description (Google Play):** `51 / 80 chars`
```text
蒸気機関車からリニアまで！片手で遊べる放置鉄道経営ゲーム。オフライン収益＆IPO転生で伝説の鉄道王へ！
```

---

### `hi` — Hindi (`hi-IN`)

- **Title (App Store & Google Play):** `30 / 30 chars` *(23 graphemes)*
```text
Ironline Tycoon: रेल साम्राज्य
```
- **Subtitle (Apple App Store):** `24 / 30 chars` *(18 graphemes)*
```text
आइडल ट्रेन और माल मैनेजर
```
- **Short Description (Google Play):** `77 / 80 chars` *(55 graphemes)*
```text
स्टीम से मैगलेव तक अपना रेल साम्राज्य बनाएं। ऑफलाइन कमाई और आसान वन-हैंड गेम!
```

---

## 3. Storefront Rollout Checklist

- [ ] Map `es` to both `es-ES` and `es-MX` in App Store Connect & Google Play Console.
- [ ] Confirm `Ironline Tycoon` brand prefix remains untranslated across all storefronts for unified global search recall.
- [ ] Verify Apple Search `Keywords` field (`100` chars) is localized separately per market (avoid repeating words from each locale's Title/Subtitle).
- [ ] For `ja` and `hi`, verify CJK/Devanagari glyph fallback renders crisply on 6.7" iOS and 1080p Android screenshot captions.
