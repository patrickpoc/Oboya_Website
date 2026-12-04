import { describe, expect, it } from "vitest";
import { getVideoEmbedUrl, normalizeProductVideos, parseVideoUrl } from "@/lib/shop/product-videos";

describe("parseVideoUrl", () => {
  it("rejects empty, http and non-allowlisted hosts", () => {
    expect(parseVideoUrl("")).toMatchObject({ ok: false });
    expect(parseVideoUrl("http://youtube.com/watch?v=dQw4w9WgXcQ")).toMatchObject({ ok: false });
    expect(parseVideoUrl("https://evil.example/video.mp4")).toMatchObject({ ok: false, error: "host_not_allowed" });
    expect(parseVideoUrl("javascript:alert(1)")).toMatchObject({ ok: false });
  });
  it("canonicalizes youtube variants", () => {
    for (const u of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3",
      "https://youtu.be/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    ]) {
      expect(parseVideoUrl(u)).toEqual({
        ok: true,
        kind: "youtube",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      });
    }
    expect(parseVideoUrl("https://youtube.com/watch?v=bad")).toMatchObject({ ok: false });
  });
  it("canonicalizes vimeo", () => {
    expect(parseVideoUrl("https://vimeo.com/123456789")).toMatchObject({
      kind: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456789",
    });
    expect(parseVideoUrl("https://vimeo.com/channels/staffpicks")).toMatchObject({ ok: false });
  });
  it("accepts site-relative files", () => {
    expect(parseVideoUrl("/uploads/a.mp4")).toEqual({ ok: true, kind: "file", url: "/uploads/a.mp4" });
    expect(parseVideoUrl("//evil.com/a.mp4")).toMatchObject({ ok: false });
  });
});

describe("normalizeProductVideos", () => {
  it("drops invalid entries and keeps valid ones", () => {
    const list = normalizeProductVideos([
      { id: "1", kind: "file", url: "https://youtu.be/dQw4w9WgXcQ", title: { en: "Demo", fr: "x" } },
      { id: "2", kind: "file", url: "https://evil.example/a.mp4" },
      "junk",
    ]);
    expect(list).toEqual([
      { id: "1", kind: "youtube", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: { en: "Demo" } },
    ]);
    expect(normalizeProductVideos("x")).toEqual([]);
  });
  it("embed url only for youtube/vimeo", () => {
    expect(getVideoEmbedUrl({ kind: "file", url: "/a.mp4" })).toBeNull();
    expect(getVideoEmbedUrl({ kind: "vimeo", url: "https://vimeo.com/123456789" })).toBe(
      "https://player.vimeo.com/video/123456789"
    );
  });
});
