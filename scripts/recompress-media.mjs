#!/usr/bin/env node
/**
 * Recompress oversized raster images in the public `cms-media` bucket IN PLACE
 * (same object path → URLs and DB references stay valid). Originals are copied to
 * `_backup/originals/<path>` first. Dry-run by default.
 *
 *   node --env-file=.env.local scripts/recompress-media.mjs [--dry-run] [--apply]
 *        [--limit N] [--prefix uploads/] [--concurrency 4] [--restore] [--log path]
 *
 * See docs/media-optimization.md. Never touches any bucket other than cms-media.
 */
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

// Only public media buckets may be processed. Private buckets (CVs, customer documents) are never touched.
const ALLOWED_BUCKETS = new Set(["cms-media"]);
const BUCKET = "cms-media";
const BACKUP_PREFIX = "_backup/originals/";
const MIN_BYTES = 300 * 1024;
const MIN_SAVING = 0.2;
// Mirrors src/lib/cms/media-image-optimize.ts
const MAX_EDGE = 2000;
const WEBP_QUALITY = 82;
const JPEG_QUALITY = 80;
const MAX_INPUT_PIXELS = 40_000_000;

const DEFAULT_LOG = path.join(os.tmpdir(), "recompress-log.json");

function parseArgs(argv) {
  const args = { apply: false, restore: false, purgeBackup: false, limit: Infinity, prefix: "", concurrency: 4, log: DEFAULT_LOG };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--apply") args.apply = true;
    else if (a === "--dry-run") args.apply = false;
    else if (a === "--restore") args.restore = true;
    else if (a === "--purge-backup") args.purgeBackup = true;
    else if (a === "--limit") args.limit = Math.max(1, Number(next()) || 1);
    else if (a === "--prefix") args.prefix = String(next() ?? "").replace(/^\/+/, "");
    else if (a === "--concurrency") args.concurrency = Math.max(1, Math.min(16, Number(next()) || 4));
    else if (a === "--log") args.log = String(next());
    else if (a === "--help" || a === "-h") {
      console.log("Usage: recompress-media.mjs [--dry-run|--apply] [--limit N] [--prefix P] [--concurrency N] [--restore] [--purge-backup] [--log FILE]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return args;
}

const FORMAT_BY_EXT = { jpg: "jpeg", jpeg: "jpeg", png: "png", webp: "webp" };
const MIME_BY_FORMAT = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

function formatFor(objectPath) {
  const ext = objectPath.split(".").pop()?.toLowerCase() ?? "";
  return FORMAT_BY_EXT[ext] ?? null;
}

/** Same format as the path's extension so existing references keep working. */
export async function recompress(buffer, format) {
  const meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  if ((meta.pages ?? 1) > 1) return null; // animated
  let img = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true });
  if (format === "jpeg") img = img.jpeg({ quality: JPEG_QUALITY, mozjpeg: true });
  else if (format === "png") img = img.png({ compressionLevel: 9, adaptiveFiltering: true, palette: true, quality: 90 });
  else img = img.webp({ quality: WEBP_QUALITY, effort: 5 });
  return img.toBuffer();
}

async function listAll(supabase, prefix) {
  const out = [];
  const walk = async (dir) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .list(dir, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error(`list ${dir || "/"}: ${error.message}`);
      for (const item of data ?? []) {
        const full = dir ? `${dir}/${item.name}` : item.name;
        if (item.id === null) {
          if (full === "_backup" || full.startsWith("_backup/")) continue;
          await walk(full);
        } else {
          out.push({ path: full, size: item.metadata?.size ?? 0, cacheControl: item.metadata?.cacheControl });
        }
      }
      if (!data || data.length < 1000) break;
    }
  };
  // Prefix can be a folder ("uploads") or folder + name start ("uploads/media-1").
  const trimmed = prefix.replace(/\/+$/, "");
  const dir = prefix.endsWith("/") || !trimmed.includes("/") ? trimmed : trimmed.slice(0, trimmed.lastIndexOf("/"));
  await walk(dir);
  return out.filter((o) => o.path.startsWith(prefix.replace(/\/+$/, "")));
}

async function listBackups(supabase, prefix) {
  const out = [];
  const walk = async (dir) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage.from(BUCKET).list(dir, { limit: 1000, offset });
      if (error) throw new Error(`list ${dir}: ${error.message}`);
      for (const item of data ?? []) {
        const full = `${dir}/${item.name}`;
        if (item.id === null) await walk(full);
        else out.push({ path: full, size: item.metadata?.size ?? 0 });
      }
      if (!data || data.length < 1000) break;
    }
  };
  await walk(BACKUP_PREFIX.replace(/\/$/, ""));
  return out.filter((o) => o.path.slice(BACKUP_PREFIX.length).startsWith(prefix));
}

async function download(supabase, objectPath) {
  const { data, error } = await supabase.storage.from(BUCKET).download(objectPath);
  if (error || !data) throw new Error(`download ${objectPath}: ${error?.message ?? "empty"}`);
  return Buffer.from(await data.arrayBuffer());
}

function cacheSeconds(cacheControl) {
  const m = /max-age=(\d+)/.exec(cacheControl ?? "");
  return m ? m[1] : "3600";
}

async function pool(items, concurrency, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (i < items.length) {
        const item = items[i++];
        await fn(item);
      }
    })
  );
}

const mb = (n) => (n / 1024 / 1024).toFixed(2);
const kb = (n) => `${(n / 1024).toFixed(0)}KB`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!ALLOWED_BUCKETS.has(BUCKET)) throw new Error("Bucket not allowed");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (run with --env-file=.env.local).");
    process.exit(1);
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const mode = args.restore ? "restore" : "recompress";
  console.log(`[${mode}] bucket=${BUCKET} ${args.apply ? "APPLY" : "DRY-RUN"} prefix="${args.prefix}" concurrency=${args.concurrency}`);

  const results = [];
  if (args.purgeBackup) {
    // The bucket is public: backups are world-readable until deleted. Verify the recompressed files first.
    const backups = (await listBackups(supabase, args.prefix)).slice(0, args.limit);
    console.log(`backups=${backups.length}`);
    for (let i = 0; i < backups.length; i += 100) {
      const batch = backups.slice(i, i + 100).map((b) => b.path);
      if (args.apply) {
        const { error } = await supabase.storage.from(BUCKET).remove(batch);
        if (error) throw new Error(`purge: ${error.message}`);
      }
      for (const p of batch) console.log(`${args.apply ? "purged" : "would purge"} ${p}`);
    }
    return;
  }
  if (args.restore) {
    const backups = (await listBackups(supabase, args.prefix)).slice(0, args.limit);
    await pool(backups, args.concurrency, async (b) => {
      const target = b.path.slice(BACKUP_PREFIX.length);
      const fmt = formatFor(target);
      try {
        if (args.apply) {
          const buf = await download(supabase, b.path);
          const { error } = await supabase.storage.from(BUCKET).upload(target, buf, {
            upsert: true,
            contentType: fmt ? MIME_BY_FORMAT[fmt] : undefined,
          });
          if (error) throw new Error(error.message);
        }
        results.push({ path: target, action: args.apply ? "restored" : "would-restore", before: b.size });
        console.log(`${args.apply ? "restored" : "would restore"} ${target} (${kb(b.size)})`);
      } catch (e) {
        results.push({ path: target, action: "error", error: String(e.message ?? e) });
        console.error(`error ${target}: ${e.message ?? e}`);
      }
    });
  } else {
    const all = await listAll(supabase, args.prefix);
    const backups = new Set((await listBackups(supabase, args.prefix)).map((b) => b.path.slice(BACKUP_PREFIX.length)));
    const candidates = all
      .filter((o) => formatFor(o.path) && o.size > MIN_BYTES)
      .sort((a, b) => b.size - a.size)
      .slice(0, args.limit);
    console.log(`objects=${all.length} raster>${kb(MIN_BYTES)}=${candidates.length}`);

    await pool(candidates, args.concurrency, async (o) => {
      const fmt = formatFor(o.path);
      const row = { path: o.path, format: fmt, before: o.size };
      try {
        const original = await download(supabase, o.path);
        const next = await recompress(original, fmt);
        if (!next) {
          Object.assign(row, { action: "skip-animated" });
        } else if (next.byteLength > original.byteLength * (1 - MIN_SAVING)) {
          Object.assign(row, { action: "skip-small-gain", after: next.byteLength });
        } else if (!args.apply) {
          Object.assign(row, { action: "would-recompress", after: next.byteLength, hasBackup: backups.has(o.path) });
        } else {
          if (!backups.has(o.path)) {
            const { error: copyErr } = await supabase.storage.from(BUCKET).copy(o.path, BACKUP_PREFIX + o.path);
            if (copyErr && !/exist/i.test(copyErr.message)) throw new Error(`backup: ${copyErr.message}`);
          }
          const { error } = await supabase.storage.from(BUCKET).upload(o.path, next, {
            upsert: true,
            contentType: MIME_BY_FORMAT[fmt],
            cacheControl: cacheSeconds(o.cacheControl),
          });
          if (error) throw new Error(`upload: ${error.message}`);
          Object.assign(row, { action: "recompressed", after: next.byteLength });
        }
      } catch (e) {
        Object.assign(row, { action: "error", error: String(e.message ?? e) });
      }
      results.push(row);
      const after = row.after ? ` -> ${kb(row.after)} (${(100 - (row.after / row.before) * 100).toFixed(0)}% smaller)` : "";
      console.log(`${row.action.padEnd(17)} ${o.path} ${kb(row.before)}${after}${row.error ? ` ${row.error}` : ""}`);
    });
  }

  const changed = results.filter((r) => r.action === "would-recompress" || r.action === "recompressed");
  const before = changed.reduce((s, r) => s + r.before, 0);
  const after = changed.reduce((s, r) => s + (r.after ?? 0), 0);
  const summary = {
    mode,
    apply: args.apply,
    processed: results.length,
    changed: changed.length,
    skipped: results.filter((r) => r.action.startsWith("skip")).length,
    errors: results.filter((r) => r.action === "error").length,
    mbBefore: Number(mb(before)),
    mbAfter: Number(mb(after)),
    mbSaved: Number(mb(before - after)),
    top5: [...results].sort((a, b) => b.before - a.before).slice(0, 5).map((r) => ({ path: r.path, before: r.before, after: r.after ?? null })),
  };
  console.log("\nSummary:", JSON.stringify(summary, null, 2));
  try {
    await mkdir(path.dirname(args.log), { recursive: true });
    await writeFile(args.log, JSON.stringify({ at: new Date().toISOString(), summary, results }, null, 2));
    console.log(`Log: ${args.log}`);
  } catch (e) {
    console.error(`Could not write log: ${e.message}`);
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
