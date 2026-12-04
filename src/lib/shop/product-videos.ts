import type { ProductVideo, ProductVideoKind } from "@/lib/shop/types";
import { isAllowlistedImageSrc } from "@/lib/shop/image-host";

export type ParsedVideoUrl =
  | { ok: true; kind: ProductVideoKind; url: string; embedUrl?: string }
  | { ok: false; error: string };

export const MAX_PRODUCT_VIDEOS = 6;
export const MAX_VIDEO_TITLE_LENGTH = 200;
export const MAX_VIDEO_ID_LENGTH = 64;
const VIDEO_FILE = /\.(mp4|webm|mov)$/i;
const UNSAFE_CHARS = /[\\\u0000-\u001f\u007f]/;

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{5,12}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);

export function youtubeEmbedUrl(id: string) {
  return `https://www.youtube-nocookie.com/embed/${id}`;
}

export function vimeoEmbedUrl(id: string) {
  return `https://player.vimeo.com/video/${id}`;
}

function parseHttps(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/**
 * Validates a product video URL. Only https is accepted. YouTube/Vimeo links
 * become canonical watch URLs plus an embed URL; anything else must be a file
 * on an allowlisted media host (project storage) or a site-relative path.
 */
export function parseVideoUrl(input: string): ParsedVideoUrl {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: false, error: "empty" };
  if (UNSAFE_CHARS.test(raw)) return { ok: false, error: "invalid_characters" };
  if (raw.startsWith("/")) {
    const path = raw.split(/[?#]/)[0];
    if (!(raw.startsWith("/uploads/") || raw.startsWith("/assets/")) || path.split("/").includes("..")) {
      return { ok: false, error: "path_not_allowed" };
    }
    if (!VIDEO_FILE.test(path)) return { ok: false, error: "video_extension_required" };
    return { ok: true, kind: "file", url: raw };
  }
  const url = parseHttps(raw);
  if (!url) return { ok: false, error: "https_required" };
  const host = url.hostname.toLowerCase();

  if (YT_HOSTS.has(host) || host === "youtu.be") {
    let id = "";
    if (host === "youtu.be") id = url.pathname.split("/")[1] ?? "";
    else if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
    else {
      const [, kind, vid] = url.pathname.split("/");
      if (kind === "embed" || kind === "shorts" || kind === "live") id = vid ?? "";
    }
    if (!YT_ID.test(id)) return { ok: false, error: "invalid_youtube" };
    return { ok: true, kind: "youtube", url: `https://www.youtube.com/watch?v=${id}`, embedUrl: youtubeEmbedUrl(id) };
  }

  if (host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com") {
    const id = url.pathname.split("/").filter(Boolean).find((part) => VIMEO_ID.test(part)) ?? "";
    if (!VIMEO_ID.test(id)) return { ok: false, error: "invalid_vimeo" };
    return { ok: true, kind: "vimeo", url: `https://vimeo.com/${id}`, embedUrl: vimeoEmbedUrl(id) };
  }

  if (isAllowlistedImageSrc(raw) && VIDEO_FILE.test(url.pathname)) {
    return { ok: true, kind: "file", url: url.toString() };
  }
  return { ok: false, error: "host_not_allowed" };
}

/** Embed URL for youtube/vimeo videos, null for files or bad URLs. */
export function getVideoEmbedUrl(video: Pick<ProductVideo, "kind" | "url">): string | null {
  if (video.kind === "file") return null;
  const parsed = parseVideoUrl(video.url);
  return parsed.ok && parsed.kind === video.kind ? parsed.embedUrl ?? null : null;
}

const LANGS = ["en", "pt-BR", "es", "zh-CN"] as const;

/** Drops invalid entries, re-canonicalizes URLs, caps at MAX_PRODUCT_VIDEOS. Safe for untrusted JSON. */
export function normalizeProductVideos(value: unknown): ProductVideo[] {
  if (!Array.isArray(value)) return [];
  const out: ProductVideo[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const parsed = parseVideoUrl(typeof row.url === "string" ? row.url : "");
    if (!parsed.ok) continue;
    const video: ProductVideo = {
      id:
        typeof row.id === "string" && row.id && row.id.length <= MAX_VIDEO_ID_LENGTH
          ? row.id
          : `video-${out.length}`,
      kind: parsed.kind,
      url: parsed.url,
    };
    if (row.title && typeof row.title === "object" && !Array.isArray(row.title)) {
      const t = row.title as Record<string, unknown>;
      const title: NonNullable<ProductVideo["title"]> = {};
      for (const lang of LANGS) if (typeof t[lang] === "string" && t[lang]) title[lang] = (t[lang] as string).slice(0, MAX_VIDEO_TITLE_LENGTH);
      if (Object.keys(title).length > 0) video.title = title;
    }
    if (typeof row.poster === "string" && row.poster.trim()) {
      const poster = row.poster.trim();
      if (isAllowlistedImageSrc(poster) && !poster.startsWith("data:")) video.poster = poster;
    }
    out.push(video);
    if (out.length >= MAX_PRODUCT_VIDEOS) break;
  }
  return out;
}
