import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let guard: unknown = { user: { id: "u1" } };
let mediaGuard: unknown = { user: { id: "u1" } };
const cmsGuard = vi.fn(async (module: unknown) => (module === "media" ? mediaGuard : guard));
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard }));

const importRemoteImageToLibrary = vi.fn();
vi.mock("@/lib/cms/server/media-import-url.server", () => ({
  importRemoteImageToLibrary: (...a: unknown[]) => importRemoteImageToLibrary(...a),
  ImportBrakeError: class ImportBrakeError extends Error {},
}));
vi.mock("@/lib/cms/server/media-upload.server", () => ({ MediaImageError: class MediaImageError extends Error {} }));
let posts: unknown[] = [];
vi.mock("@/lib/cms/server/blog-posts.server", () => ({ readBlogPostsStrict: async () => posts }));

const fetchRemoteHtml = vi.fn();
vi.mock("@/lib/security/safe-remote-fetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security/safe-remote-fetch")>()),
  fetchRemoteHtml: (...a: unknown[]) => fetchRemoteHtml(...a),
}));

import { RemoteFetchError } from "@/lib/security/safe-remote-fetch";
import { RemoteImageError } from "@/lib/security/safe-remote-image";
import { resetInMemoryRateLimitsForTests } from "@/lib/security/rate-limit";

const HTML = `<html lang="es"><head>
<meta property="og:title" content="Titulo &amp; mas"><meta property="og:description" content="Resumen <script>x</script>">
<meta property="og:image" content="/img/a.jpg"><meta property="og:site_name" content="Revista X">
<meta property="article:published_time" content="2026-04-20"></head><body>SECRET-BODY</body></html>`;

const post = async (body: unknown, raw = false) => {
  const { POST } = await import("../route");
  return POST(
    new Request("http://x/api/cms/blog-posts/preview-link", { method: "POST", body: raw ? (body as string) : JSON.stringify(body) })
  );
};

describe("POST /api/cms/blog-posts/preview-link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitsForTests();
    guard = { user: { id: "u1" } };
    mediaGuard = { user: { id: "u1" } };
    posts = [];
    fetchRemoteHtml.mockResolvedValue({ html: HTML, finalUrl: "https://news.example.com/a", truncated: false });
    importRemoteImageToLibrary.mockResolvedValue({ id: "asset-1", url: "https://p.supabase.co/storage/v1/object/public/cms-media/uploads/a.webp" });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("passes the auth response through (401/403) without fetching", async () => {
    guard = { response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    expect((await post({ url: "https://news.example.com/a" })).status).toBe(403);
    expect(cmsGuard).toHaveBeenCalledWith("blog", "edit");
    expect(fetchRemoteHtml).not.toHaveBeenCalled();
  });

  it("rejects bad bodies and non-https urls with 400", async () => {
    expect((await post("{nope", true)).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await post({ url: "http://news.example.com/a" })).status).toBe(400);
    expect((await post({ url: "https://u:p@news.example.com/a" })).status).toBe(400);
    expect(fetchRemoteHtml).not.toHaveBeenCalled();
  });

  it("returns plain metadata, the library image and never any HTML", async () => {
    const res = await post({ url: "https://news.example.com/a#x" });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("SECRET-BODY");
    expect(text).not.toContain("<script");
    const json = JSON.parse(text);
    expect(json).toMatchObject({
      finalUrl: "https://news.example.com/a",
      title: "Titulo & mas",
      siteName: "Revista X",
      publishedAt: "2026-04-20T00:00:00.000Z",
      language: "es",
      suggestedLocale: "es",
      image: { id: "asset-1" },
      imageSourceUrl: "https://news.example.com/img/a.jpg",
      imageError: null,
      duplicateOf: null,
    });
    expect(fetchRemoteHtml).toHaveBeenCalledWith("https://news.example.com/a", {});
    expect(importRemoteImageToLibrary).toHaveBeenCalledWith("https://news.example.com/img/a.jpg", { folder: "folder-website-files" });
  });

  it("does not import the image without media:create", async () => {
    mediaGuard = { response: Response.json({}, { status: 403 }) };
    const json = await (await post({ url: "https://news.example.com/a" })).json();
    expect(importRemoteImageToLibrary).not.toHaveBeenCalled();
    expect(json).toMatchObject({ image: null, imageImportAllowed: false, imageSourceUrl: "https://news.example.com/img/a.jpg" });
  });

  it("hides unexpected image errors behind a generic message", async () => {
    importRemoteImageToLibrary.mockRejectedValue(new Error("db password leak 10.0.0.1"));
    const json = await (await post({ url: "https://news.example.com/a" })).json();
    expect(json.imageError).toBe("The image could not be imported.");
  });

  it("keeps the preview when the image fails", async () => {
    importRemoteImageToLibrary.mockRejectedValue(new RemoteImageError("The URL does not point to a JPEG, PNG or WebP image."));
    const json = await (await post({ url: "https://news.example.com/a" })).json();
    expect(json.image).toBeNull();
    expect(json.imageError).toMatch(/JPEG/);
    expect(json.title).toBe("Titulo & mas");
  });

  it("flags a URL already used by an external post", async () => {
    posts = [{ id: "news-ext-1", slug: "dup", kind: "external", externalUrl: "https://news.example.com/a" }];
    expect((await (await post({ url: "https://news.example.com/a" })).json()).duplicateOf).toEqual({ id: "news-ext-1", slug: "dup" });
  });

  it("maps fetch refusals to 422 with a generic message", async () => {
    fetchRemoteHtml.mockRejectedValue(new RemoteFetchError("The host is not allowed."));
    const res = await post({ url: "https://127.0.0.1/a" });
    expect(res.status).toBe(422);
    expect(JSON.stringify(await res.json())).not.toMatch(/127|not allowed/);
  });

  it("maps unexpected errors to a generic 500", async () => {
    fetchRemoteHtml.mockRejectedValue(new Error("boom 10.0.0.1"));
    const res = await post({ url: "https://news.example.com/a" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("boom");
  });

  it("answers 429 with Retry-After on the 21st call in the window", async () => {
    for (let i = 0; i < 20; i += 1) expect((await post({ url: "https://news.example.com/a" })).status).toBe(200);
    const res = await post({ url: "https://news.example.com/a" });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
