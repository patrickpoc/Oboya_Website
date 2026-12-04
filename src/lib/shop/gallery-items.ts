import { getVideoEmbedUrl, parseVideoUrl } from "@/lib/shop/product-videos";
import type { ProductVideo } from "@/lib/shop/types";

export type GalleryItem =
  | { type: "image"; src: string }
  | {
      type: "video";
      id: string;
      kind: ProductVideo["kind"];
      /** Playable file URL (kind "file") or embed URL (youtube/vimeo). */
      src: string;
      title: string;
      /** Thumbnail image; null renders a neutral placeholder. */
      thumb: string | null;
    };

function youtubeId(url: string): string | null {
  const id = new URL(url).searchParams.get("v");
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** Images first (already colour-filtered by the caller), then every valid video. */
export function buildGalleryItems(images: string[], videos: ProductVideo[] | undefined, locale: string): GalleryItem[] {
  const items: GalleryItem[] = images.map((src) => ({ type: "image", src }));
  for (const video of videos ?? []) {
    const parsed = parseVideoUrl(video.url);
    if (!parsed.ok || parsed.kind !== video.kind) continue;
    const src = video.kind === "file" ? parsed.url : getVideoEmbedUrl(video);
    if (!src) continue;
    const ytId = video.kind === "youtube" ? youtubeId(parsed.url) : null;
    const t = video.title;
    items.push({
      type: "video",
      id: video.id,
      kind: video.kind,
      src,
      title: (t?.[locale as keyof typeof t] || t?.en || "").trim(),
      thumb: video.poster?.trim() || (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null),
    });
  }
  return items;
}
