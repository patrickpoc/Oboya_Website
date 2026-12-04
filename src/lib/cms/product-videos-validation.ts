import {
  MAX_PRODUCT_VIDEOS,
  MAX_VIDEO_ID_LENGTH,
  MAX_VIDEO_TITLE_LENGTH,
  parseVideoUrl,
} from "@/lib/shop/product-videos";

export { MAX_PRODUCT_VIDEOS };

/** Returns an error message when `videos` is not a valid list, otherwise null. Undefined = untouched. */
export function validateProductVideos(videos: unknown): string | null {
  if (videos === undefined || videos === null) return null;
  if (!Array.isArray(videos)) return "Videos must be a list.";
  if (videos.length > MAX_PRODUCT_VIDEOS) return `At most ${MAX_PRODUCT_VIDEOS} videos per product.`;
  for (const [index, item] of videos.entries()) {
    const row = item && typeof item === "object" ? (item as { url?: unknown; id?: unknown; title?: unknown }) : {};
    const parsed = parseVideoUrl(typeof row.url === "string" ? row.url : "");
    if (!parsed.ok) return `Video ${index + 1}: invalid URL (${parsed.error}).`;
    if (row.id !== undefined && (typeof row.id !== "string" || row.id.length > MAX_VIDEO_ID_LENGTH)) {
      return `Video ${index + 1}: id is too long.`;
    }
    if (row.title && typeof row.title === "object") {
      for (const value of Object.values(row.title as Record<string, unknown>)) {
        if (typeof value === "string" && value.length > MAX_VIDEO_TITLE_LENGTH) {
          return `Video ${index + 1}: title is too long (max ${MAX_VIDEO_TITLE_LENGTH}).`;
        }
      }
    }
  }
  return null;
}
