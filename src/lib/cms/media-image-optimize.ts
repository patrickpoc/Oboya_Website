import sharp, { type Metadata } from "sharp";

/** Upload pipeline settings. Mirrored in scripts/recompress-media.mjs — keep in sync. */
export const OPTIMIZE_MAX_EDGE = 2000;
export const OPTIMIZE_WEBP_QUALITY = 82;
/** Decoded-pixel cap: stops a small, highly compressed file from expanding into gigabytes. */
export const OPTIMIZE_MAX_INPUT_PIXELS = 40_000_000;

const RASTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
/** sharp `metadata().format` expected for each declared mime. */
const FORMAT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export type OptimizedImage = {
  buffer: Buffer;
  mime: string;
  /** False when the input was passed through untouched (svg/unknown). */
  transformed: boolean;
};

export class ImageDecodeError extends Error {
  constructor() {
    super("The image could not be decoded.");
    this.name = "ImageDecodeError";
  }
}

/** Swap a filename's extension for the one matching `mime` (keeps the stem). */
export function renameForMime(filename: string, mime: string): string {
  const ext = mime === "image/webp" ? "webp" : mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : null;
  if (!ext) return filename;
  const stem = filename.replace(/\.[^./\\]+$/, "");
  return `${stem || "image"}.${ext}`;
}

/**
 * Auto-rotate (EXIF), resize to OPTIMIZE_MAX_EDGE long edge, strip metadata and encode WebP.
 * PNG is kept only when it has alpha and the WebP would be larger. Animated WebP/GIF are re-encoded as animated WebP. Other types (svg) pass through.
 * The decoded format must match the declared mime, else ImageDecodeError.
 */
export async function optimizeRasterImage(input: Buffer, mime: string): Promise<OptimizedImage> {
  const type = mime.toLowerCase();
  if (!RASTER_TYPES.has(type)) return { buffer: input, mime: type, transformed: false };

  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: OPTIMIZE_MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new ImageDecodeError();
  }
  if (meta.format !== FORMAT_BY_MIME[type]) throw new ImageDecodeError();

  try {
    if ((meta.pages ?? 1) > 1) {
      const animated = await sharp(input, { animated: true, limitInputPixels: OPTIMIZE_MAX_INPUT_PIXELS })
        .webp({ quality: OPTIMIZE_WEBP_QUALITY, effort: 4 })
        .toBuffer();
      return { buffer: animated, mime: "image/webp", transformed: true };
    }
    const base = () =>
      sharp(input, { limitInputPixels: OPTIMIZE_MAX_INPUT_PIXELS })
        .rotate()
        .resize({
          width: OPTIMIZE_MAX_EDGE,
          height: OPTIMIZE_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        });
    const webp = await base().webp({ quality: OPTIMIZE_WEBP_QUALITY, effort: 4 }).toBuffer();
    if (type === "image/png" && meta.hasAlpha) {
      const png = await base().png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      if (png.byteLength < webp.byteLength) {
        return { buffer: png, mime: "image/png", transformed: true };
      }
    }
    return { buffer: webp, mime: "image/webp", transformed: true };
  } catch {
    throw new ImageDecodeError();
  }
}
