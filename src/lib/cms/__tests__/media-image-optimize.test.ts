import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  OPTIMIZE_MAX_EDGE,
  ImageDecodeError,
  optimizeRasterImage,
  renameForMime,
} from "@/lib/cms/media-image-optimize";

function noisy(width: number, height: number, channels: 3 | 4) {
  const data = Buffer.alloc(width * height * channels);
  for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761) % 251;
  return sharp(data, { raw: { width, height, channels } });
}

describe("optimizeRasterImage", () => {
  it("resizes large JPEGs to the max edge and encodes WebP without metadata", async () => {
    const input = await noisy(3000, 1500, 3)
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: "secret" } } })
      .toBuffer();
    const out = await optimizeRasterImage(input, "image/jpeg");
    expect(out.mime).toBe("image/webp");
    expect(out.transformed).toBe(true);
    const meta = await sharp(out.buffer).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(OPTIMIZE_MAX_EDGE);
    expect(meta.height).toBe(1000);
    expect(meta.exif).toBeUndefined();
  });

  it("applies EXIF orientation", async () => {
    const input = await noisy(400, 200, 3).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const meta = await sharp((await optimizeRasterImage(input, "image/jpeg")).buffer).metadata();
    expect([meta.width, meta.height]).toEqual([200, 400]);
  });

  it("does not enlarge small images", async () => {
    const input = await noisy(300, 200, 3).png().toBuffer();
    const meta = await sharp((await optimizeRasterImage(input, "image/png")).buffer).metadata();
    expect([meta.width, meta.height]).toEqual([300, 200]);
  });

  it("keeps alpha (WebP or PNG, whichever is smaller)", async () => {
    const input = await noisy(200, 200, 4).png().toBuffer();
    const out = await optimizeRasterImage(input, "image/png");
    expect(["image/webp", "image/png"]).toContain(out.mime);
    expect((await sharp(out.buffer).metadata()).hasAlpha).toBe(true);
  });

  it("passes SVG through untouched", async () => {
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>");
    expect((await optimizeRasterImage(svg, "image/svg+xml")).buffer).toBe(svg);
  });

  it("re-encodes animated GIF/WebP as animated WebP without metadata", async () => {
    const frame = (v: number) => Buffer.alloc(10 * 10 * 3, v);
    const raw = Buffer.concat([frame(10), frame(120), frame(240)]);
    const gif = await sharp(raw, { raw: { width: 10, height: 30, channels: 3, pageHeight: 10 } as never })
      .gif()
      .toBuffer();
    const gifPages = (await sharp(gif).metadata()).pages ?? 1;
    expect(gifPages).toBeGreaterThan(1);
    const out = await optimizeRasterImage(gif, "image/gif");
    expect(out.mime).toBe("image/webp");
    expect((await sharp(out.buffer).metadata()).pages).toBe(gifPages);
    const again = await optimizeRasterImage(out.buffer, "image/webp");
    expect((await sharp(again.buffer).metadata()).pages).toBe(gifPages);
  });

  it("rejects when the content does not match the declared mime", async () => {
    const png = await noisy(20, 20, 3).png().toBuffer();
    await expect(optimizeRasterImage(png, "image/jpeg")).rejects.toBeInstanceOf(ImageDecodeError);
    const tiff = await noisy(20, 20, 3).tiff().toBuffer();
    await expect(optimizeRasterImage(tiff, "image/png")).rejects.toBeInstanceOf(ImageDecodeError);
  });

  it("rejects undecodable input", async () => {
    await expect(optimizeRasterImage(Buffer.from("nope"), "image/jpeg")).rejects.toBeInstanceOf(ImageDecodeError);
  });
});

describe("renameForMime", () => {
  it("keeps the stem and swaps the extension", () => {
    expect(renameForMime("Photo.Final.JPG", "image/webp")).toBe("Photo.Final.webp");
    expect(renameForMime("uploads/media-1.png", "image/webp")).toBe("uploads/media-1.webp");
    expect(renameForMime("noext", "image/webp")).toBe("noext.webp");
    expect(renameForMime("a.gif", "image/gif")).toBe("a.gif");
  });
});
