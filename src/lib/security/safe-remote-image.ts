import {
  RemoteFetchError,
  createTransport,
  fetchRemote,
  isPrivateAddress,
  timeoutError,
  type LookupAll,
  type RemoteFetchDeps,
  type ResolvedAddress,
  type Transport,
  type TransportResponse,
} from "@/lib/security/safe-remote-fetch";

/**
 * SSRF-safe download of an admin-supplied image URL (see safe-remote-fetch for the network
 * rules). The response must be an allowed image type under the size cap, identity-encoded.
 */

export const REMOTE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const REMOTE_IMAGE_MAX_REDIRECTS = 3;
export const REMOTE_IMAGE_TIMEOUT_MS = 15_000;
export const REMOTE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export class RemoteImageError extends RemoteFetchError {
  constructor(message: string) {
    super(message);
    this.name = "RemoteImageError";
  }
}

// Re-exported so existing callers and tests keep a single import path.
export { createTransport, isPrivateAddress };
export type { LookupAll, ResolvedAddress, Transport, TransportResponse };
export type RemoteImageDeps = RemoteFetchDeps;
export type RemoteImage = { buffer: Buffer; mime: string; finalUrl: string };

/** Content sniffing so a mislabeled body (HTML, SVG, scripts) is refused. */
export function sniffImageMime(buf: Uint8Array): (typeof REMOTE_IMAGE_TYPES)[number] | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function fetchRemoteImage(rawUrl: string, deps: RemoteImageDeps = {}): Promise<RemoteImage> {
  const maxBytes = deps.maxBytes ?? REMOTE_IMAGE_MAX_BYTES;
  const tooLarge = () => new RemoteImageError(`The image is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  try {
    return await fetchRemote(
      rawUrl,
      { ...deps, maxRedirects: deps.maxRedirects ?? REMOTE_IMAGE_MAX_REDIRECTS },
      REMOTE_IMAGE_TIMEOUT_MS,
      {
        accept: REMOTE_IMAGE_TYPES.join(", "),
        userAgent: "OboyaCMS-ImageImport/1.0",
        handle: async (response, url, signal) => {
          const encoding = (response.headers["content-encoding"] ?? "identity").toLowerCase();
          if (encoding !== "identity") throw new RemoteImageError("Compressed image responses are not accepted.");
          const declared = (response.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
          if (!(REMOTE_IMAGE_TYPES as readonly string[]).includes(declared)) {
            throw new RemoteImageError("The URL does not point to a JPEG, PNG or WebP image.");
          }
          const length = Number(response.headers["content-length"]);
          if (Number.isFinite(length) && length > maxBytes) throw tooLarge();

          const chunks: Uint8Array[] = [];
          let total = 0;
          // Injected transports may not honour the signal, so also close the body when it fires.
          const onAbort = () => response.close();
          signal.addEventListener("abort", onAbort, { once: true });
          try {
            for await (const chunk of response.body) {
              total += chunk.byteLength;
              if (total > maxBytes) throw tooLarge();
              chunks.push(chunk);
            }
          } catch (error) {
            if (error instanceof RemoteFetchError) throw error;
            throw new RemoteImageError("The image download was interrupted or timed out.");
          } finally {
            signal.removeEventListener("abort", onAbort);
          }
          if (signal.aborted) throw timeoutError();

          const buffer = Buffer.concat(chunks);
          const sniffed = sniffImageMime(buffer);
          if (!sniffed || sniffed !== declared) {
            throw new RemoteImageError("The downloaded file is not the image type the host reported.");
          }
          return { buffer, mime: sniffed, finalUrl: url.toString() };
        },
      }
    );
  } catch (error) {
    // Core errors surface as RemoteImageError so the import route keeps one catch.
    if (error instanceof RemoteFetchError && !(error instanceof RemoteImageError)) {
      throw new RemoteImageError(error.message);
    }
    throw error;
  }
}
