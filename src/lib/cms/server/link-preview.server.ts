import "server-only";

import { parseLinkMetadata } from "@/lib/cms/link-metadata";
import { FOLDER_WEBSITE_FILES } from "@/lib/cms/media-folder-ids";
import { mapHtmlLangToLocale, normalizeExternalUrl } from "@/lib/cms/news-external";
import { readBlogPostsStrict } from "@/lib/cms/server/blog-posts.server";
import { ImportBrakeError, importRemoteImageToLibrary } from "@/lib/cms/server/media-import-url.server";
import { MediaImageError } from "@/lib/cms/server/media-upload.server";
import type { CmsLocale } from "@/lib/cms/types";
import { RemoteImageError } from "@/lib/security/safe-remote-image";
import { fetchRemoteHtml, type RemoteFetchDeps } from "@/lib/security/safe-remote-fetch";

export type LinkPreview = {
  finalUrl: string;
  title: string;
  description: string;
  siteName: string;
  publishedAt: string | null;
  language: string | null;
  suggestedLocale: CmsLocale | null;
  image: { url: string; id: string } | null;
  imageSourceUrl: string | null;
  imageError: string | null;
  /** False when the caller may not import media: the image must be added manually. */
  imageImportAllowed: boolean;
  duplicateOf: { id: string; slug: string } | null;
};

/**
 * Fetches the page (SSRF-guarded), extracts plain-text metadata and copies the og:image into
 * the media library. Never returns HTML. A failed image does not fail the preview.
 */
export async function buildLinkPreview(
  url: string,
  options: { canImportImage?: boolean; deps?: RemoteFetchDeps } = {}
): Promise<LinkPreview> {
  const { canImportImage = false, deps = {} } = options;
  const page = await fetchRemoteHtml(url, deps);
  const meta = parseLinkMetadata(page.html, page.finalUrl);

  let image: LinkPreview["image"] = null;
  let imageError: string | null = null;
  if (meta.imageUrl && canImportImage) {
    try {
      const asset = await importRemoteImageToLibrary(meta.imageUrl, { folder: FOLDER_WEBSITE_FILES });
      image = { url: asset.url, id: asset.id };
    } catch (error) {
      if (error instanceof ImportBrakeError || error instanceof RemoteImageError || error instanceof MediaImageError) {
        imageError = error.message;
      } else {
        console.error("Link preview image import failed:", error instanceof Error ? error.message : error);
        imageError = "The image could not be imported.";
      }
    }
  }

  const keys = new Set([normalizeExternalUrl(url), normalizeExternalUrl(page.finalUrl)]);
  let duplicateOf: LinkPreview["duplicateOf"] = null;
  try {
    const existing = (await readBlogPostsStrict()).find(
      (p) => p.kind === "external" && p.externalUrl && keys.has(normalizeExternalUrl(p.externalUrl))
    );
    if (existing) duplicateOf = { id: existing.id, slug: existing.slug };
  } catch {
    // The duplicate hint is best effort.
  }

  return {
    finalUrl: page.finalUrl,
    title: meta.title,
    description: meta.description,
    siteName: meta.siteName,
    publishedAt: meta.publishedAt,
    language: meta.language,
    suggestedLocale: mapHtmlLangToLocale(meta.language),
    image,
    imageSourceUrl: meta.imageUrl,
    imageError,
    imageImportAllowed: canImportImage,
    duplicateOf,
  };
}
