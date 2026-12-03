/**
 * Seeds Newsroom external-link items (press coverage) from data/newsroom-links.json.
 *
 *   node scripts/seed-newsroom-links.mjs                                  dry run (default, writes nothing)
 *   node scripts/seed-newsroom-links.mjs --send --project-ref <ref>       writes to Supabase
 *   --file <path>                                                          alternative JSON file
 *
 * Idempotent by normalized URL. Items are created as PUBLISHED in "media-coverage".
 * Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local (never printed).
 * Dry run is read-only against the database when the env is present, and fully offline otherwise.
 * The URL/validation helpers below mirror src/lib/cms/news-external.ts; keep them in sync.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "pt-BR", "es", "zh-CN"];
const BUCKET = "cms-media";
const MEDIA_FOLDER = "folder-website-files";
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const CATEGORY_ID = "media-coverage";

// ---- args ---------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const send = argv.includes("--send");
const argValue = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
};
const projectRef = argValue("--project-ref");
const dataPath = path.resolve(rootDir, argValue("--file") ?? "data/newsroom-links.json");

// ---- env (same pattern as seed-map-locations.mjs; values are never printed) ----------------
function loadEnvFile(filename) {
  const filePath = path.join(rootDir, filename);
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const sep = trimmed.indexOf("=");
    if (sep === -1) continue;
    const key = trimmed.slice(0, sep).trim();
    const value = trimmed.slice(sep + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}
loadEnvFile(".env.local");
loadEnvFile(".env");

// ---- pure helpers (mirror src/lib/cms/news-external.ts) -------------------------------------
function normalizeExternalUrl(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 2048) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

function slugify(input) {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

const filled = (v) => typeof v === "string" && v.trim() !== "";
const sha = (text, len) => createHash("sha256").update(text).digest("hex").slice(0, len);

/** Same algorithm as sourceUrlTag in src/lib/cms/server/media-import-url.server.ts. */
function sourceUrlTag(url) {
  let key = url.trim();
  try {
    const parsed = new URL(key);
    parsed.hash = "";
    key = parsed.href;
  } catch {
    // keep trimmed text
  }
  return `src:${sha(key, 24)}`;
}

/** Published items need titles in all 4 locales, all-or-nothing excerpt and an outlet name. */
function validateItem(item, newsCategoryIds) {
  const problems = [];
  if (!newsCategoryIds.has(item.categoryId || CATEGORY_ID)) problems.push("categoryId is not a news category");
  if (!normalizeExternalUrl(item.externalUrl)) problems.push("invalid externalUrl");
  if (!filled(item.sourceName)) problems.push("missing sourceName");
  const noTitle = LOCALES.filter((l) => !filled(item.title?.[l]));
  if (noTitle.length) problems.push(`title missing in ${noTitle.join(", ")}`);
  if (LOCALES.some((l) => filled(item.excerpt?.[l]))) {
    const noExcerpt = LOCALES.filter((l) => !filled(item.excerpt?.[l]));
    if (noExcerpt.length) problems.push(`excerpt missing in ${noExcerpt.join(", ")}`);
  }
  return problems;
}

// ---- input --------------------------------------------------------------------------------
if (!existsSync(dataPath)) {
  console.error(`Data file not found: ${path.relative(rootDir, dataPath)}`);
  process.exit(1);
}
const items = JSON.parse(readFileSync(dataPath, "utf-8"));
if (!Array.isArray(items)) {
  console.error("The data file must be a JSON array.");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasEnv = Boolean(url && serviceKey);
const envRef = url ? new URL(url).hostname.split(".")[0] : null;

if (send) {
  if (!hasEnv) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (.env.local).");
    process.exit(1);
  }
  if (!projectRef || projectRef !== envRef) {
    console.error(`--send needs --project-ref matching the target project (target: ${envRef}). Nothing written.`);
    process.exit(1);
  }
}

const supabase = hasEnv
  ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

// ---- database reads -------------------------------------------------------------------------
async function readDoc(id) {
  const { data, error } = await supabase.from("cms_documents").select("data, updated_at").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not read ${id}: ${error.message}`);
  return data;
}

let postsDoc = null;
let categoriesDoc = null;
if (supabase) {
  postsDoc = await readDoc("blog-posts");
  categoriesDoc = await readDoc("blog-categories");
  if (send && !categoriesDoc) {
    console.error("The blog-categories document does not exist yet. Open /admin/blog/categories and save once, then re-run.");
    process.exit(1);
  }
  if (send && (!postsDoc || !Array.isArray(postsDoc.data))) {
    // The site falls back to code defaults when the row is missing; writing only our items would hide them.
    console.error("The blog-posts document does not exist yet. Open /admin/blog/news and save once, then re-run.");
    process.exit(1);
  }
}
const existingPosts = Array.isArray(postsDoc?.data) ? postsDoc.data : [];
const existingUrls = new Set(
  existingPosts.filter((p) => p?.kind === "external").map((p) => normalizeExternalUrl(p.externalUrl)).filter(Boolean)
);
const existingIds = new Set(existingPosts.map((p) => p?.id));
// News-scope categories: the stored list when it exists, else the code defaults (which include media-coverage).
const newsCategoryIds = new Set(
  Array.isArray(categoriesDoc?.data)
    ? categoriesDoc.data.filter((c) => c?.scope === "news").map((c) => c.id)
    : [CATEGORY_ID]
);
if (Array.isArray(categoriesDoc?.data) && !newsCategoryIds.has(CATEGORY_ID)) newsCategoryIds.add(CATEGORY_ID); // added on --send
const existingSlugs = new Set(existingPosts.map((p) => p?.slug));

// ---- plan -----------------------------------------------------------------------------------
console.log(
  `${send ? "SEND" : "DRY RUN"} · project: ${envRef ?? "(no env, offline)"} · file: ${path.relative(rootDir, dataPath)}`
);
const planned = new Set();
const plan = items.map((item, i) => {
  const key = normalizeExternalUrl(item.externalUrl);
  const problems = validateItem(item, newsCategoryIds);
  let action = "create";
  if (problems.length) action = "invalid";
  else if (key && (existingUrls.has(key) || planned.has(key))) action = "exists";
  if (action === "create" && key) planned.add(key);
  const host = key ? new URL(key).hostname : "?";
  const note = !supabase && action === "create" ? " (database not checked)" : "";
  console.log(
    `${String(i + 1).padStart(2)}. [${action}] ${host} · ${item.title?.en ?? "(no title)"} · ` +
      `${item.publishedAt ?? "no date (uses seed time)"} · image: ${item.imageUrl ? "yes" : "none"}` +
      `${problems.length ? ` · ${problems.join("; ")}` : ""}${note}`
  );
  return { item, key, action };
});
const toCreate = plan.filter((p) => p.action === "create");
console.log(
  `\n${toCreate.length} to create, ${plan.filter((p) => p.action === "exists").length} already exist, ` +
    `${plan.filter((p) => p.action === "invalid").length} invalid.`
);

if (!send) {
  console.log("Dry run only. Nothing was written. Re-run with --send --project-ref <ref> to apply.");
  process.exit(0);
}
if (plan.some((p) => p.action === "invalid")) {
  console.error("Fix the invalid items first. Nothing written.");
  process.exit(1);
}
if (toCreate.length === 0) {
  console.log("Nothing to do.");
  process.exit(0);
}

// ---- images ---------------------------------------------------------------------------------
function sniffMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") {
    return "image/webp";
  }
  return null;
}

async function downloadImage(imageUrl) {
  if (!normalizeExternalUrl(imageUrl)) throw new Error("image URL must be https");
  // Redirects are refused: a followed redirect could reach hosts this script never validated.
  const res = await fetch(imageUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: { "User-Agent": "OboyaCMS-Seed/1.0", Accept: "image/jpeg,image/png,image/webp" },
  });
  if (!res.ok) throw new Error(`image host answered HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > IMAGE_MAX_BYTES) throw new Error("image larger than 4 MB");
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.byteLength;
    if (total > IMAGE_MAX_BYTES) throw new Error("image larger than 4 MB");
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  if (!sniffMime(buffer)) throw new Error("image is not JPEG, PNG or WebP");
  return buffer;
}

/** Returns the public URL of the library asset for this source image (reusing a previous import). */
async function ensureLibraryImage(imageUrl) {
  const tag = sourceUrlTag(imageUrl);
  const { data: found } = await supabase.from("cms_media").select("url").contains("metadata", { tags: [tag] }).limit(1);
  if (found?.length) return found[0].url;

  const original = await downloadImage(imageUrl);
  const webp = await sharp(original, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: 1920, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  const id = randomUUID();
  const objectPath = `uploads/media-${id}.webp`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(objectPath, webp, {
    contentType: "image/webp",
    upsert: false,
  });
  if (upErr) throw new Error(`upload failed: ${upErr.message}`);
  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;

  const now = new Date().toISOString();
  const name = (path.basename(new URL(imageUrl).pathname).replace(/[^\w.-]+/g, "-").slice(0, 80) || "image") + ".webp";
  const { error: dbErr } = await supabase.from("cms_media").upsert({
    id,
    name,
    url: publicUrl,
    type: "image",
    mime_type: "image/webp",
    size: webp.byteLength,
    folder: MEDIA_FOLDER,
    metadata: { tags: ["upload", "imported-from-url", tag] },
    created_at: now,
    updated_at: now,
  });
  if (dbErr) throw new Error(`media row failed: ${dbErr.message}`);
  return publicUrl;
}

// ---- build posts ----------------------------------------------------------------------------
const emptyLoc = () => ({ en: "", "pt-BR": "", es: "", "zh-CN": "" });
const nowIso = new Date().toISOString();
const created = [];
for (const { item, key } of toCreate) {
  if (existingIds.has(`news-ext-${sha(key, 8)}`)) continue;
  let featuredImage = "";
  if (item.imageUrl) {
    try {
      featuredImage = await ensureLibraryImage(item.imageUrl);
    } catch (error) {
      console.warn(`  image skipped for ${new URL(key).hostname}: ${error.message}`);
    }
  }
  const id = `news-ext-${sha(key, 8)}`;
  let slug = item.slug ? slugify(item.slug) : slugify(item.title.en);
  if (!slug || existingSlugs.has(slug)) slug = `${slug || "news"}-${sha(key, 4)}`;
  existingSlugs.add(slug);
  existingIds.add(id);
  created.push({
    id,
    slug,
    kind: "external",
    externalUrl: key,
    sourceName: item.sourceName.trim().slice(0, 120),
    sourceLanguage: item.sourceLanguage,
    imageSourceUrl: item.imageUrl ? normalizeExternalUrl(item.imageUrl) ?? undefined : undefined,
    title: item.title,
    excerpt: { ...emptyLoc(), ...item.excerpt },
    body: emptyLoc(),
    author: "",
    categoryId: item.categoryId || CATEGORY_ID,
    featuredImage,
    relatedPostIds: [],
    crops: [],
    featured: item.featured === true,
    status: "published",
    publishedAt: item.publishedAt ? `${item.publishedAt}T00:00:00.000Z` : nowIso,
    seo: { title: emptyLoc(), description: emptyLoc() },
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

// ---- backup + guarded writes ----------------------------------------------------------------
const backupPath = path.join(tmpdir(), `newsroom-seed-backup-${Date.now()}.json`);
writeFileSync(backupPath, JSON.stringify({ posts: postsDoc, categories: categoriesDoc }, null, 2));
console.log(`Backup of the previous documents: ${backupPath}`);

/** Optimistic update: aborts when the row changed since it was read. */
async function guardedUpdate(id, doc, data) {
  const { data: rows, error } = await supabase
    .from("cms_documents")
    .update({ data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("updated_at", doc.updated_at)
    .select("id");
  if (error) throw new Error(`Could not write ${id}: ${error.message}`);
  if (!rows?.length) throw new Error(`${id} changed while the script ran. Aborted without writing it; re-run.`);
}

// The category goes first: if the posts write is then refused, a harmless category is all that is left.
if (categoriesDoc && Array.isArray(categoriesDoc.data)) {
  const has = categoriesDoc.data.some((c) => c?.id === CATEGORY_ID && c?.scope === "news");
  if (!has) {
    await guardedUpdate("blog-categories", categoriesDoc, [
      ...categoriesDoc.data.filter((c) => c?.id !== CATEGORY_ID),
      {
        id: CATEGORY_ID,
        slug: CATEGORY_ID,
        scope: "news",
        name: { en: "Media Coverage", "pt-BR": "Cobertura da mídia", es: "Cobertura mediática", "zh-CN": "媒体报道" },
      },
    ]);
    console.log(`Added category ${CATEGORY_ID}.`);
  }
}

await guardedUpdate("blog-posts", postsDoc, [...existingPosts, ...created]);
console.log(`Created ${created.length} published item(s) in ${CATEGORY_ID}.`);
console.log("Public pages refresh on the next revalidation; saving any post in the admin forces it.");
