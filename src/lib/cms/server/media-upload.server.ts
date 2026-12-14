import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ImageDecodeError,
  optimizeRasterImage,
  renameForMime,
} from "@/lib/cms/media-image-optimize";
import type { MediaAsset } from "@/lib/cms/types";
import { saveMediaAsset, deleteMediaAsset, getMediaAssets } from "@/lib/cms/repositories/media-repository";
import { FOLDER_WEBSITE_FILES } from "@/lib/cms/media-folder-ids";
import { assertLocalDiskWritable } from "@/lib/cms/server/local-fs.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  createServiceClient,
  isServiceRoleConfigured,
} from "@/lib/supabase/admin";

export async function mediaSupabase() {
  if (isServiceRoleConfigured()) return createServiceClient();
  return createClient();
}

export const MEDIA_BUCKET = "cms-media";

export const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
export const VIDEO_TYPES = new Set(["video/mp4", "video/webm"]);

export const IMAGE_MAX = 8 * 1024 * 1024;
/** Direct-to-storage limit (Supabase). Serverless body uploads stay smaller. */
export const VIDEO_MAX = 50 * 1024 * 1024;
/** Vercel serverless request body limit — used only for multipart → disk/API path. */
export const SERVERLESS_BODY_MAX = 4 * 1024 * 1024;

export const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export function mediaKind(mime: string): MediaAsset["type"] | null {
  if (IMAGE_TYPES.has(mime)) return "image";
  if (VIDEO_TYPES.has(mime)) return "video";
  return null;
}

export function maxBytesForKind(kind: MediaAsset["type"]) {
  return kind === "video" ? VIDEO_MAX : IMAGE_MAX;
}

export function buildObjectFilename(mime: string) {
  const ext = EXT_BY_MIME[mime] ?? "bin";
  const id = randomUUID();
  const filename = `media-${id}.${ext}`;
  return { id, filename, objectPath: `uploads/${filename}` };
}

const MEDIA_OBJECT_RE = /^uploads\/media-[0-9a-f-]{36}\.[a-z0-9]+$/i;

function uploadsRoot() {
  return path.resolve(process.cwd(), "public", "uploads");
}

function resolveLocalUploadPath(filename: string) {
  const safeName = path.basename(filename);
  const resolved = path.resolve(uploadsRoot(), safeName);
  if (!resolved.startsWith(`${uploadsRoot()}${path.sep}`)) {
    throw new Error("Invalid media path");
  }
  return resolved;
}

export function isAllowedCompletedMediaUrl(url: string, id: string): boolean {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (url.startsWith("/uploads/")) {
    const filename = path.basename(url);
    return MEDIA_OBJECT_RE.test(`uploads/${filename}`) && filename.includes(id);
  }
  try {
    const parsed = new URL(url);
    if (supabaseUrl) {
      const expectedHost = new URL(supabaseUrl).hostname;
      if (parsed.hostname !== expectedHost) return false;
    } else if (!parsed.hostname.endsWith(".supabase.co")) {
      return false;
    }
    const marker = `/object/public/${MEDIA_BUCKET}/`;
    const idx = parsed.pathname.indexOf(marker);
    if (idx < 0) return false;
    const objectPath = decodeURIComponent(parsed.pathname.slice(idx + marker.length));
    return MEDIA_OBJECT_RE.test(objectPath) && objectPath.includes(`media-${id}.`);
  } catch {
    return false;
  }
}

/** The file is not a decodable image, or decodes past the pixel cap. Callers answer 422. */
export class MediaImageError extends Error {
  constructor(message = "The image could not be processed. Use a valid, smaller JPEG, PNG or WebP.") {
    super(message);
    this.name = "MediaImageError";
  }
}

/** Rotate, resize, strip metadata and re-encode (usually to WebP). GIF passes through. */
async function stripImageMetadata(
  buffer: Buffer,
  mime: string
): Promise<{ buffer: Buffer; mime: string }> {
  try {
    const out = await optimizeRasterImage(buffer, mime);
    return { buffer: out.buffer, mime: out.mime };
  } catch (error) {
    if (error instanceof ImageDecodeError) throw new MediaImageError();
    throw error;
  }
}

/** The asset id (or its object) already exists; a completed upload must always be a fresh one. */
export class MediaConflictError extends Error {
  constructor() {
    super("Media asset already exists");
    this.name = "MediaConflictError";
  }
}

const MIME_BY_EXT: Record<string, string> = Object.fromEntries(
  Object.entries(EXT_BY_MIME).map(([mime, ext]) => [ext, mime])
);
MIME_BY_EXT.jpeg = "image/jpeg";

/** Download a public object, refusing (before buffering) anything over `max` bytes. */
async function fetchCapped(url: string, max: number): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not inspect uploaded image");
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) throw new MediaImageError("Image is too large. Max 8MB.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Could not inspect uploaded image");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new MediaImageError("Image is too large. Max 8MB.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function removeObjectBestEffort(
  supabase: Awaited<ReturnType<typeof mediaSupabase>>,
  objectPath: string
) {
  const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([objectPath]);
  if (error) console.error("Supabase storage cleanup failed:", objectPath, error.message);
}

/**
 * Finish a direct (signed) upload. Only fresh uploads are accepted: the object path must embed `id`,
 * no cms_media row may exist for that id or object, and the row is INSERTed (never upserted).
 * The declared mime is ignored in favour of the object extension.
 */
export async function completeSignedUpload(input: {
  id: string;
  name: string;
  url: string;
  type: MediaAsset["type"];
  size: number;
  folder?: string;
}): Promise<MediaAsset> {
  if (!isSupabaseConfigured()) throw new Error("Direct uploads require Supabase Storage.");
  if (!isAllowedCompletedMediaUrl(input.url, input.id)) throw new Error("Invalid media URL");
  const objectPath = storagePathFromPublicUrl(input.url);
  if (!objectPath || !MEDIA_OBJECT_RE.test(objectPath) || !objectPath.includes(`media-${input.id}.`)) {
    throw new Error("Invalid media URL");
  }
  const mime = MIME_BY_EXT[objectPath.split(".").pop()!.toLowerCase()];
  if (!mime || mediaKind(mime) !== input.type) throw new Error("Media type does not match the uploaded file");

  const supabase = await mediaSupabase();
  const { data: existing, error: lookupError } = await supabase
    .from("cms_media")
    .select("id")
    .or(`id.eq.${input.id},url.like.%${objectPath}`)
    .limit(1);
  if (lookupError) throw new Error(lookupError.message || "Failed to check media library");
  if (existing && existing.length > 0) throw new MediaConflictError();

  const storage = supabase.storage.from(MEDIA_BUCKET);
  const publicUrl = (path: string) => storage.getPublicUrl(path).data.publicUrl;
  let finalPath = objectPath;
  let finalMime = mime;
  let finalSize = input.size;

  if (input.type === "image") {
    let stripped: { buffer: Buffer; mime: string };
    try {
      stripped = await stripImageMetadata(await fetchCapped(publicUrl(objectPath), IMAGE_MAX), mime);
    } catch (error) {
      if (error instanceof MediaImageError) await removeObjectBestEffort(supabase, objectPath);
      throw error;
    }
    finalPath = renameForMime(objectPath, stripped.mime);
    finalMime = stripped.mime;
    finalSize = stripped.buffer.byteLength;
    const { error: uploadError } = await storage.upload(finalPath, stripped.buffer, {
      contentType: stripped.mime,
      upsert: finalPath === objectPath,
    });
    if (uploadError) throw new Error("Could not strip image metadata");
  } else {
    const head = await fetch(publicUrl(objectPath), { method: "HEAD" });
    if (!head.ok) throw new Error("Uploaded file not found");
    const length = Number(head.headers.get("content-length"));
    if (Number.isFinite(length) && length > 0) finalSize = length;
  }

  const now = new Date().toISOString();
  const asset: MediaAsset = {
    id: input.id,
    name: input.type === "image" ? renameForMime(input.name, finalMime) : input.name,
    url: publicUrl(finalPath),
    type: input.type,
    mimeType: finalMime,
    size: finalSize,
    folder: input.folder || FOLDER_WEBSITE_FILES,
    tags: input.type === "video" ? ["video", "upload"] : ["upload"],
    createdAt: now,
    updatedAt: now,
  };
  let saved: MediaAsset;
  try {
    saved = await registerMediaAsset(asset);
  } catch (error) {
    if (finalPath !== objectPath) await removeObjectBestEffort(supabase, finalPath);
    throw error;
  }
  if (finalPath !== objectPath) await removeObjectBestEffort(supabase, objectPath);
  return saved;
}

export async function createSignedMediaUpload(input: {
  mime: string;
  size: number;
  originalName?: string;
}) {
  const mime = input.mime.toLowerCase();
  const kind = mediaKind(mime);
  if (!kind) {
    throw new Error("Unsupported file type. Use JPEG/PNG/WebP/GIF or MP4/WebM.");
  }

  const max = maxBytesForKind(kind);
  if (input.size > max) {
    throw new Error(
      `File too large. Max ${kind === "video" ? "50MB" : "8MB"}.`
    );
  }

  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured for direct uploads.");
  }

  const supabase = await mediaSupabase();
  const { id, filename, objectPath } = buildObjectFilename(mime);

  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUploadUrl(objectPath);

  if (error || !data) {
    throw new Error(
      error?.message ||
        `Could not create upload URL. Ensure the "${MEDIA_BUCKET}" storage bucket exists.`
    );
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);

  return {
    id,
    filename,
    objectPath,
    publicUrl,
    signedUrl: data.signedUrl,
    token: data.token,
    kind,
    mimeType: mime,
    size: input.size,
    originalName: input.originalName || filename,
  };
}

/** Insert a new asset. Never overwrites: an existing id is a conflict. */
export async function registerMediaAsset(input: {
  id: string;
  name: string;
  url: string;
  type: MediaAsset["type"];
  mimeType: string;
  size: number;
  folder?: string;
  tags?: string[];
}) {
  if (!isAllowedCompletedMediaUrl(input.url, input.id)) {
    throw new Error("Invalid media URL");
  }

  const now = new Date().toISOString();
  const asset: MediaAsset = {
    id: input.id,
    name: input.name,
    url: input.url,
    type: input.type,
    mimeType: input.mimeType,
    size: input.size,
    folder: input.folder || FOLDER_WEBSITE_FILES,
    tags: input.tags ?? (input.type === "video" ? ["video", "upload"] : ["upload"]),
    createdAt: now,
    updatedAt: now,
  };

  if (isSupabaseConfigured()) {
    const supabase = await mediaSupabase();
    const { error } = await supabase.from("cms_media").insert({
      id: asset.id,
      name: asset.name,
      url: asset.url,
      type: asset.type,
      mime_type: asset.mimeType,
      size: asset.size,
      folder: asset.folder,
      metadata: { tags: asset.tags },
      created_at: asset.createdAt,
      updated_at: asset.updatedAt,
    });

    if (error) {
      if (error.code === "23505") throw new MediaConflictError();
      throw new Error(
        error.message || "Failed to save media asset to the database"
      );
    }
  } else if (getMediaAssets().some((a) => a.id === asset.id)) {
    throw new MediaConflictError();
  }

  return saveMediaAsset(asset);
}

export async function storeMediaLocally(input: {
  file: File;
  mime: string;
  kind: MediaAsset["type"];
  folder?: string;
  tags?: string[];
}) {
  assertLocalDiskWritable();

  if (input.file.size > SERVERLESS_BODY_MAX) {
    throw new Error(
      "File too large for local upload path. Configure Supabase Storage or use a file under 4MB."
    );
  }

  const original = Buffer.from(await input.file.arrayBuffer());
  const stripped = await stripImageMetadata(original, input.mime);
  const { id, filename } = buildObjectFilename(stripped.mime);
  await mkdir(uploadsRoot(), { recursive: true });
  await writeFile(resolveLocalUploadPath(filename), stripped.buffer);

  return registerMediaAsset({
    id,
    name: renameForMime(path.basename(input.file.name || filename), stripped.mime),
    url: `/uploads/${filename}`,
    type: input.kind,
    mimeType: stripped.mime,
    size: stripped.buffer.byteLength,
    folder: input.folder,
    tags: input.tags,
  });
}

export async function storeMediaViaSupabaseServer(input: {
  file: File;
  mime: string;
  kind: MediaAsset["type"];
  folder?: string;
  tags?: string[];
}) {
  // Keep under platform body limits when proxying through the Next.js route.
  if (input.file.size > SERVERLESS_BODY_MAX) {
    throw new Error(
      "File too large for server upload. Use direct storage upload (retry) or keep under 4MB."
    );
  }

  const supabase = await mediaSupabase();
  const original = Buffer.from(await input.file.arrayBuffer());
  const stripped = await stripImageMetadata(original, input.mime);
  const { id, filename, objectPath } = buildObjectFilename(stripped.mime);

  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(objectPath, stripped.buffer, {
      contentType: stripped.mime,
      upsert: false,
    });

  if (error) {
    throw new Error(
      error.message ||
        `Upload failed. Ensure the "${MEDIA_BUCKET}" storage bucket exists.`
    );
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);

  return registerMediaAsset({
    id,
    name: renameForMime(path.basename(input.file.name || filename), stripped.mime),
    url: publicUrl,
    type: input.kind,
    mimeType: stripped.mime,
    size: stripped.buffer.byteLength,
    folder: input.folder,
    tags: input.tags,
  });
}

function storagePathFromPublicUrl(url: string): string | null {
  const marker = `/object/public/${MEDIA_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx >= 0) {
    return decodeURIComponent(url.slice(idx + marker.length).split("?")[0]);
  }
  if (url.startsWith("/uploads/")) {
    return url.replace(/^\//, "");
  }
  return null;
}

/** Object path comes from the stored asset row (by id), never from client input. */
export async function removeMediaAsset(input: { id: string }): Promise<boolean> {
  const cached = getMediaAssets().find((a) => a.id === input.id);
  const removed = deleteMediaAsset(input.id);

  if (isSupabaseConfigured()) {
    const supabase = await mediaSupabase();
    const { data: row, error: readError } = await supabase
      .from("cms_media")
      .select("url")
      .eq("id", input.id)
      .maybeSingle();
    if (readError) {
      throw new Error(readError.message || "Failed to read media from database");
    }

    const { error: dbError } = await supabase
      .from("cms_media")
      .delete()
      .eq("id", input.id);

    if (dbError) {
      throw new Error(dbError.message || "Failed to delete media from database");
    }

    const objectPath = row?.url ? storagePathFromPublicUrl(row.url as string) : null;
    if (objectPath && MEDIA_OBJECT_RE.test(objectPath)) {
      const { error: storageError } = await supabase.storage
        .from(MEDIA_BUCKET)
        .remove([objectPath]);
      if (storageError) {
        console.error("Supabase storage delete failed:", storageError.message);
      }
    }
    return true;
  }

  if (cached?.url.startsWith("/uploads/")) {
    try {
      const { unlink } = await import("node:fs/promises");
      await unlink(resolveLocalUploadPath(path.basename(cached.url)));
    } catch {
      // File may already be gone.
    }
  }

  return removed;
}
