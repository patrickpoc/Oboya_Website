import { describe, expect, it } from "vitest";
import { buildGalleryItems } from "@/lib/shop/gallery-items";
import type { ProductVideo } from "@/lib/shop/types";

const yt: ProductVideo = { id: "y", kind: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", title: { en: "Demo", "pt-BR": "Demonstracao" } };
const vimeo: ProductVideo = { id: "v", kind: "vimeo", url: "https://vimeo.com/123456789" };
const file: ProductVideo = { id: "f", kind: "file", url: "/uploads/a.mp4", poster: "/uploads/a.webp" };

describe("buildGalleryItems", () => {
  it("puts images first then videos with embed urls and thumbs", () => {
    const items = buildGalleryItems(["/a.webp"], [yt, vimeo, file], "pt-BR");
    expect(items.map((i) => i.type)).toEqual(["image", "video", "video", "video"]);
    expect(items[1]).toMatchObject({
      src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      title: "Demonstracao",
      thumb: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    });
    expect(items[2]).toMatchObject({ src: "https://player.vimeo.com/video/123456789", thumb: null, title: "" });
    expect(items[3]).toMatchObject({ src: "/uploads/a.mp4", thumb: "/uploads/a.webp" });
  });
  it("skips invalid videos and handles none", () => {
    expect(buildGalleryItems(["/a"], undefined, "en")).toHaveLength(1);
    expect(buildGalleryItems([], [{ id: "x", kind: "file", url: "http://evil/x.mp4" }], "en")).toEqual([]);
    expect(buildGalleryItems([], [{ id: "x", kind: "vimeo", url: "https://youtu.be/dQw4w9WgXcQ" }], "en")).toEqual([]);
  });
});
