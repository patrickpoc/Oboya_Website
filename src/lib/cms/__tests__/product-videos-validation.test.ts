import { describe, expect, it } from "vitest";
import { validateProductVideos } from "@/lib/cms/product-videos-validation";

const yt = { id: "a", kind: "youtube", url: "https://youtu.be/dQw4w9WgXcQ" };

describe("validateProductVideos", () => {
  it("accepts missing, empty and valid lists", () => {
    expect(validateProductVideos(undefined)).toBeNull();
    expect(validateProductVideos([])).toBeNull();
    expect(validateProductVideos([yt, { id: "b", kind: "vimeo", url: "https://vimeo.com/123456789" }])).toBeNull();
  });
  it("rejects non-arrays, bad urls and too many", () => {
    expect(validateProductVideos("x")).toMatch(/list/);
    expect(validateProductVideos([{ url: "http://youtu.be/dQw4w9WgXcQ" }])).toMatch(/Video 1/);
    expect(validateProductVideos([{ url: "https://evil.example/v.mp4" }])).toMatch(/Video 1/);
    expect(validateProductVideos([yt, null])).toMatch(/Video 2/);
    expect(validateProductVideos(Array(7).fill(yt))).toMatch(/At most/);
  });
  it("rejects backslashes, control chars, wrong paths and non-video files", () => {
    for (const url of ["/uploads/\\evil.mp4", "/uploads/a\n.mp4", "/foo/a.mp4", "/uploads/a.png", "/uploads/../x.mp4", "//evil.com/a.mp4"]) {
      expect(validateProductVideos([{ url }]), url).toMatch(/Video 1/);
    }
    expect(validateProductVideos([{ url: "/uploads/a.mp4" }])).toBeNull();
  });
  it("caps title and id length", () => {
    expect(validateProductVideos([{ ...yt, title: { en: "x".repeat(201) } }])).toMatch(/title/);
    expect(validateProductVideos([{ ...yt, id: "i".repeat(65) }])).toMatch(/id/);
  });
});
