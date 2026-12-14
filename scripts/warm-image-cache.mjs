#!/usr/bin/env node
/**
 * Warm the Next.js image optimizer cache for shop pages. Read-only (GET requests only).
 *
 *   node scripts/warm-image-cache.mjs [--base https://www.oboya-horticulture.com] [--limit 50] [--concurrency 6]
 *
 * Reads /sitemap.xml, keeps shop URLs (shop, categories, page/N, PDPs), fetches each page and
 * requests every /_next/image URL listed in src/srcSet attributes. See docs/media-optimization.md.
 */
function parseArgs(argv) {
  const args = { base: process.env.BASE_URL || "https://www.oboya-horticulture.com", limit: 50, concurrency: 6 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base") args.base = argv[++i];
    else if (a === "--limit") args.limit = Math.max(1, Number(argv[++i]) || 50);
    else if (a === "--concurrency") args.concurrency = Math.max(1, Math.min(32, Number(argv[++i]) || 6));
    else if (a === "--help" || a === "-h") {
      console.log("Usage: warm-image-cache.mjs [--base URL] [--limit N] [--concurrency N]  (BASE_URL env also works)");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  args.base = args.base.replace(/\/+$/, "");
  return args;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&quot;/g, '"');

async function pool(items, concurrency, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    })
  );
}

function pct(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const origin = new URL(args.base).origin;
  const sitemap = await (await fetch(`${args.base}/sitemap.xml`)).text();
  const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((m) => decode(m[1].trim()))
    // Rebase onto --base so a prod sitemap can be replayed against localhost/preview.
    .map((u) => {
      try {
        const p = new URL(u);
        return `${origin}${p.pathname}${p.search}`;
      } catch {
        return null;
      }
    })
    .filter((u) => u && /\/shop(\/|$)/.test(new URL(u).pathname))
    .slice(0, args.limit);
  console.log(`base=${args.base} shop pages=${pages.length}`);

  const imageUrls = new Set();
  await pool(pages, args.concurrency, async (page) => {
    try {
      const res = await fetch(page, { headers: { "user-agent": "oboya-image-warmer" } });
      const html = await res.text();
      for (const m of html.matchAll(/(?:srcset|srcSet|src|imagesrcset)="([^"]+)"/g)) {
        for (const part of decode(m[1]).split(",")) {
          const u = part.trim().split(/\s+/)[0];
          if (!u || !u.includes("/_next/image?")) continue;
          const abs = new URL(u, origin);
          if (abs.origin === origin) imageUrls.add(abs.toString()); // never fetch third-party URLs
        }
      }
      console.log(`page ${res.status} ${page}`);
    } catch (e) {
      console.error(`page error ${page}: ${e.message}`);
    }
  });

  const urls = [...imageUrls];
  console.log(`image variants=${urls.length}`);
  const stats = { byCache: {}, byStatus: {}, times: [], bytes: 0 };
  await pool(urls, args.concurrency, async (u) => {
    const t0 = performance.now();
    try {
      const res = await fetch(u, { headers: { accept: "image/avif,image/webp,*/*", "user-agent": "oboya-image-warmer" } });
      const buf = await res.arrayBuffer();
      const ms = Math.round(performance.now() - t0);
      const cache = res.headers.get("x-vercel-cache") || res.headers.get("x-nextjs-cache") || "n/a";
      stats.byCache[cache] = (stats.byCache[cache] ?? 0) + 1;
      stats.byStatus[res.status] = (stats.byStatus[res.status] ?? 0) + 1;
      stats.times.push(ms);
      stats.bytes += buf.byteLength;
      console.log(`${res.status} ${cache.padEnd(6)} ${String(ms).padStart(5)}ms ${(buf.byteLength / 1024).toFixed(0)}KB ${u.replace(origin, "")}`);
    } catch (e) {
      stats.byStatus.error = (stats.byStatus.error ?? 0) + 1;
      console.error(`error ${u}: ${e.message}`);
    }
  });

  const sorted = [...stats.times].sort((a, b) => a - b);
  console.log(
    "\nSummary:",
    JSON.stringify(
      {
        pages: pages.length,
        variants: urls.length,
        status: stats.byStatus,
        cache: stats.byCache,
        ms: { p50: pct(sorted, 50), p90: pct(sorted, 90), max: sorted.at(-1) ?? 0 },
        mbTransferred: Number((stats.bytes / 1024 / 1024).toFixed(2)),
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
