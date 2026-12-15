# Media optimization

## 1. Upload compression (automatic)

`src/lib/cms/media-image-optimize.ts` → `optimizeRasterImage()` runs on every CMS image upload
(multipart, signed direct upload on `complete`, and URL import):

- JPEG / PNG / WebP: EXIF auto-rotate, resize to max 2000px long edge (never enlarged), metadata stripped, WebP q82.
- PNG with transparency stays PNG only if the PNG is smaller than the WebP.
- GIF, SVG and animated images pass through untouched. Size limits are unchanged.
- Object path and asset name keep the stem with the new extension (`media-<uuid>.webp`). For signed direct uploads the
  original object is replaced by the `.webp` object and the registered URL points to it.

## 2. Recompress existing objects — `scripts/recompress-media.mjs`

Only the public `cms-media` bucket (hard allowlist; private buckets such as CVs/customer documents are never touched).
Raster files > 300KB are re-encoded **in the same format and path** (JPEG mozjpeg q80, PNG palette q90, WebP q82, max 2000px)
and overwritten only when ≥20% smaller. The original is first copied to `_backup/originals/<path>`.

```bash
node --env-file=.env.local scripts/recompress-media.mjs            # dry-run (default): sizes + totals, writes nothing
node --env-file=.env.local scripts/recompress-media.mjs --apply --limit 20 --prefix uploads/ --concurrency 4
node --env-file=.env.local scripts/recompress-media.mjs --restore           # dry-run of a restore from _backup/
node --env-file=.env.local scripts/recompress-media.mjs --restore --apply   # restore originals in place
```

- Resumable: re-runs skip files ≤300KB and files whose new encode would not be ≥20% smaller; an existing backup is never overwritten.
- `--log FILE` changes the JSON log path (default: `recompress-log.json` in the OS temp dir).
- `_backup/originals/` lives in the **public** bucket, so originals (with EXIF) are world-readable by URL. After verifying
  the result, delete them: `--purge-backup` (dry-run) / `--purge-backup --apply` (honours `--prefix`, `--limit`).
- Requires `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` at runtime.
- After `--apply`, Supabase CDN / Vercel image cache may serve old bytes until they expire; run the warm script afterwards.

## 3. Warm the image optimizer — `scripts/warm-image-cache.mjs`

Read-only. Reads `/sitemap.xml`, keeps shop URLs, fetches each page, collects every `/_next/image` variant from
`src`/`srcset` and requests them, printing status, `x-vercel-cache` and p50/p90/max timings.

```bash
node scripts/warm-image-cache.mjs                                   # https://www.oboya-horticulture.com, 50 pages
node scripts/warm-image-cache.mjs --base http://localhost:3001 --limit 5 --concurrency 6   # or BASE_URL=...
```
