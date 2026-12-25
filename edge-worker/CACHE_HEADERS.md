# Ironline Tycoon: Rail Empire — HTTP/3 & Immutable CDN Cache Header Spec

> **Owner:** `@edge-cache-engineer`  
> **Applies to:** `dist/` static build deployed to **Cloudflare Pages** (`_headers`) and/or **Cloudflare R2** behind Cloudflare CDN with **HTTP/3 (QUIC)** + **Brotli (`br`)**.  
> **Companion Worker:** [`worker.ts`](./worker.ts) (enforces `Cache-Control: no-store` on all `/v1/*` API responses).

---

## 1. Current `dist/` Asset Inventory & Caching Strategy

| Artifact Path (in `dist/`) | Naming / Fingerprinting | Cache Tier | `Cache-Control` Header | Rationale |
|---|---|---|---|---|
| `assets/index-*.js` | Vite content-hashed | Immutable | `public, max-age=31536000, immutable` | Safe to cache for 1 year; filename changes on every byte change. |
| `assets/audio-*.js` | Vite content-hashed | Immutable | `public, max-age=31536000, immutable` | Lazy-loaded procedural Web Audio chunk; zero revalidation after first fetch. |
| `assets/index-*.css` | Vite content-hashed | Immutable | `public, max-age=31536000, immutable` | Render-critical CSS chunk; content-hashed by Vite. |
| `assets/*` (future region packs, sprites, `.wasm`, `.webp`, `.woff2`) | Content-hashed | Immutable | `public, max-age=31536000, immutable` | All Vite-emitted assets under `assets/` are immutable by default. |
| `/`, `/index.html` | Fixed entry URL | Short SWR | `public, max-age=60, stale-while-revalidate=86400` | Hotfixes propagate within 60s; edge serves stale instantly during background refresh. |
| `/region-manifest.json`, `/manifest.webmanifest` *(future)* | Fixed manifest URL | Short SWR | `public, max-age=60, stale-while-revalidate=86400` | Allows instant region pack version rollout without breaking offline boot. |
| `/app-ads.txt` *(hosted at apex domain root)* | Fixed IAB crawler URL | Moderate SWR | `public, max-age=3600, stale-while-revalidate=86400` | AdMob/SSP crawlers re-poll periodically; 1h TTL balances freshness and origin offload. |
| `/v1/*` *(Worker routes)* | Dynamic edge API | Never cache | `no-store` | Per-player sync, receipt validation, and AdMob SSV callbacks (set in `worker.ts`). |

---

## 2. Cloudflare Pages `_headers` (Drop into `public/_headers` or `dist/_headers`)

Copy the block below verbatim to `public/_headers` (Vite copies `public/` directly into `dist/` on build) or upload as `dist/_headers` for Cloudflare Pages:

```text
# Ironline Tycoon: Rail Empire — Cloudflare Pages _headers
# Docs: https://developers.cloudflare.com/pages/configuration/headers/

/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains; preload

# Entry HTML — fast hotfix propagation + zero-blocking background revalidation
/
  Cache-Control: public, max-age=60, stale-while-revalidate=86400
  CDN-Cache-Control: public, max-age=60, stale-while-revalidate=86400
  Vary: Accept-Encoding

/index.html
  Cache-Control: public, max-age=60, stale-while-revalidate=86400
  CDN-Cache-Control: public, max-age=60, stale-while-revalidate=86400
  Vary: Accept-Encoding

# Vite content-hashed immutable chunks (JS / CSS / audio / future lazy region packs)
/assets/*
  Cache-Control: public, max-age=31536000, immutable
  CDN-Cache-Control: public, max-age=31536000, immutable
  Access-Control-Allow-Origin: *
  Vary: Accept-Encoding

# Manifests & service metadata (when added)
/manifest.webmanifest
  Content-Type: application/manifest+json; charset=utf-8
  Cache-Control: public, max-age=300, stale-while-revalidate=86400

/region-manifest.json
  Content-Type: application/json; charset=utf-8
  Cache-Control: public, max-age=60, stale-while-revalidate=86400

# IAB app-ads.txt (apex developer domain root)
/app-ads.txt
  Content-Type: text/plain; charset=utf-8
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400
```

> **Note:** Cloudflare Pages ignores `Content-Type` overrides for known extensions on some plans; always ensure R2 uploads and origin responses send the exact MIME type (`text/javascript; charset=utf-8`, `text/css; charset=utf-8`, `text/html; charset=utf-8`, `text/plain; charset=utf-8`).

---

## 3. Cloudflare R2 Object Metadata & Upload Commands

R2 serves objects via a custom domain proxied through Cloudflare DNS (orange cloud enabled). **HTTP/3 and Brotli are negotiated at the Cloudflare edge**, while `Cache-Control` and `Content-Type` are stored per object in R2 metadata (and optionally overridden via Cloudflare **Cache Rules**).

### 3.1 Per-Object Upload with `wrangler r2 object put`

```bash
# Immutable content-hashed assets (example matching current dist/)
wrangler r2 object put ironline-static/assets/index-pDOEjQab.js \
  --file=dist/assets/index-pDOEjQab.js \
  --content-type="text/javascript; charset=utf-8" \
  --cache-control="public, max-age=31536000, immutable"

wrangler r2 object put ironline-static/assets/audio-DWE6dqlp.js \
  --file=dist/assets/audio-DWE6dqlp.js \
  --content-type="text/javascript; charset=utf-8" \
  --cache-control="public, max-age=31536000, immutable"

wrangler r2 object put ironline-static/assets/index-BAMeSS9N.css \
  --file=dist/assets/index-BAMeSS9N.css \
  --content-type="text/css; charset=utf-8" \
  --cache-control="public, max-age=31536000, immutable"

# Mutable entry document (short TTL + SWR)
wrangler r2 object put ironline-static/index.html \
  --file=dist/index.html \
  --content-type="text/html; charset=utf-8" \
  --cache-control="public, max-age=60, stale-while-revalidate=86400"

# IAB app-ads.txt (apex domain bucket)
wrangler r2 object put ironline-static/app-ads.txt \
  --file=store-assets/app-ads.txt \
  --content-type="text/plain; charset=utf-8" \
  --cache-control="public, max-age=3600, stale-while-revalidate=86400"
```

### 3.2 CI Batch Sync (S3-Compatible R2 Endpoint)

```bash
# 1. Upload immutable hashed assets FIRST so HTML never references missing chunks
aws s3 sync dist/assets/ s3://ironline-static/assets/ \
  --endpoint-url "https://${CF_ACCOUNT_ID}.r2.cloudflarestorage.com" \
  --cache-control "public, max-age=31536000, immutable" \
  --metadata-directive REPLACE

# 2. Upload index.html SECOND with short TTL + SWR
aws s3 cp dist/index.html s3://ironline-static/index.html \
  --endpoint-url "https://${CF_ACCOUNT_ID}.r2.cloudflarestorage.com" \
  --content-type "text/html; charset=utf-8" \
  --cache-control "public, max-age=60, stale-while-revalidate=86400" \
  --metadata-directive REPLACE
```

> **Rollout rule:** Always upload `/assets/*` **before** updating `/index.html`, and retain the previous 2–3 hashed asset builds in R2 for ≥ 24h so clients reading a cached `index.html` never hit `404` on lazy chunks (such as `audio-*.js`).

---

## 4. Cloudflare Zone Settings for HTTP/3 & Sub-1.5s Cold Start

Configure these toggles in **Cloudflare Dashboard** for the static CDN zone (and custom domain mapped to R2/Pages):

| Setting | Value | Notes |
|---|---|---|
| **HTTP/3 (with QUIC)** | **ON** | Eliminates TCP head-of-line blocking on cellular links; advertises `alt-svc: h3=":443"; ma=86400`. |
| **0-RTT Connection Resumption** | **ON** *(static assets only)* | Safe for idempotent `GET` on `/assets/*`. Do **not** rely on 0-RTT for mutating API routes without idempotency keys (`/v1/sync` already enforces `idem:<shardId>:<idempotencyKey>`). |
| **Brotli Compression** | **ON** | Edge compresses JS/CSS/HTML/JSON automatically with `Content-Encoding: br`. |
| **Tiered Cache** | **Smart Tiered Cache** | Maximizes cache-hit ratio across global PoPs before falling back to R2. |
| **Early Hints (103)** | **ON** | Lets browsers pre-fetch Vite modulepreload CSS/JS before the HTML response completes. |
| **Always Use HTTPS** | **ON** | Pairs with `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`. |
| **Cache Rule: `/assets/*`** | Eligible for cache; Edge TTL: Respect origin (fallback 1 year); Browser TTL: Respect origin | Ensures 1-year `immutable` caching even if a proxy strips upstream headers. |
| **Cache Rule: `/v1/*`** | **Bypass cache** | Double-protects dynamic Worker routes alongside `Cache-Control: no-store`. |

### Response Header Transform Rule (R2 Custom Domain Security Headers)

Because R2 does not read `_headers`, attach the same security headers via **Rules → Transform Rules → Modify Response Header** on host `cdn.ironlinetycoon.app` (or `ironlinetycoon.app`):

- Set static `X-Content-Type-Options` = `nosniff`
- Set static `Referrer-Policy` = `strict-origin-when-cross-origin`
- Set static `Strict-Transport-Security` = `max-age=31536000; includeSubDomains; preload`
- Set static `Vary` = `Accept-Encoding` (on text/JS/CSS responses)

---

## 5. Verification Checklist (Post-Deploy)

Run these checks against staging/production after deploying `dist/` and [`worker.ts`](./worker.ts):

```bash
# 1. Confirm HTTP/3 advertisement, Brotli, and 1-year immutable header on hashed JS
curl -sI --http3 -H "Accept-Encoding: br, gzip" \
  https://cdn.ironlinetycoon.app/assets/index-pDOEjQab.js | \
  grep -iE "^HTTP/|cache-control|content-encoding|alt-svc|x-content-type-options|cf-cache-status"

# Expected:
#   HTTP/3 200
#   cache-control: public, max-age=31536000, immutable
#   content-encoding: br
#   alt-svc: h3=":443"; ma=86400
#   x-content-type-options: nosniff
#   cf-cache-status: HIT   (on second request)

# 2. Confirm short TTL + SWR on entry HTML
curl -sI --http3 -H "Accept-Encoding: br, gzip" \
  https://ironlinetycoon.app/index.html | \
  grep -iE "^HTTP/|cache-control|content-encoding|alt-svc|strict-transport-security"

# 3. Confirm dynamic Worker endpoints bypass edge cache
curl -sI --http3 https://sync.ironlinetycoon.app/v1/health | \
  grep -iE "^HTTP/|cache-control|cf-cache-status"
# Expected:
#   cache-control: no-store
#   cf-cache-status: DYNAMIC
```

- **Capacitor Native Builds (iOS/Android):** Local Region 1 `dist/` ships inside `.ipa`/`.aab` for offline 0ms cold start; these CDN headers govern web play, OTA/lazy region packs (Regions 2–4), and `app-ads.txt`.
- **Revalidation Hygiene:** Never rename an already-published file inside `/assets/*` with different contents — Vite's content hash ensures every edit produces a new immutable URL.
