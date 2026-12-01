import { BlockList, isIP } from "node:net";
import { lookup as dnsLookup } from "node:dns/promises";
import https from "node:https";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * SSRF-safe outbound fetch shared by the image import and the link preview.
 *
 * Rules: https only, port 443, no credentials, every resolved address must be
 * public, the connection is pinned to the validated address (no DNS rebinding
 * between check and connect), redirects are followed manually (max 3) and
 * re-validated per hop, one deadline for the whole call. Callers decide what a
 * 200 response body must look like (`handle`).
 */

export const REMOTE_FETCH_MAX_REDIRECTS = 3;

export class RemoteFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RemoteFetchError";
  }
}

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedV4.addSubnet(net, prefix, "ipv4");
}

/** IPv6: only global unicast (2000::/3) is allowed, minus special-purpose ranges inside it. */
const allowedV6 = new BlockList();
allowedV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
for (const [net, prefix] of [
  ["2001::", 23], // IETF protocol assignments, Teredo
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4 (embeds an IPv4 address)
  ["3fff::", 20], // documentation
] as const) {
  blockedV6.addSubnet(net, prefix, "ipv6");
}

/** True when the literal is not a public, routable unicast address. */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return blockedV4.check(address, "ipv4");
  if (kind === 6) {
    // ::ffff:a.b.c.d and other non-2000::/3 forms (loopback, ULA, link-local, mapped) are refused.
    return !allowedV6.check(address, "ipv6") || blockedV6.check(address, "ipv6");
  }
  return true;
}

export type ResolvedAddress = { address: string; family: 4 | 6 };
export type LookupAll = (hostname: string) => Promise<ResolvedAddress[]>;

export type TransportResponse = {
  status: number;
  headers: Record<string, string | undefined>;
  body: AsyncIterable<Uint8Array>;
  close: () => void;
};
export type Transport = (request: {
  url: URL;
  /** Validated addresses; the connection may only use these. */
  addresses: ResolvedAddress[];
  /** Fires when the whole fetch (DNS, every hop, headers, body) runs out of time. */
  signal: AbortSignal;
  accept: string;
  userAgent: string;
}) => Promise<TransportResponse>;

export type RemoteFetchDeps = {
  lookup?: LookupAll;
  transport?: Transport;
  /** Test seam: addresses for which the private-range refusal is waived. */
  allowAddress?: (address: string) => boolean;
  /** Body cap; each caller supplies its own default. */
  maxBytes?: number;
  maxRedirects?: number;
  timeoutMs?: number;
};

export const timeoutError = () => new RemoteFetchError("The request timed out.");

const stripBrackets = (host: string) => host.replace(/^\[|\]$/g, "");

const defaultLookup: LookupAll = async (hostname) => {
  const records = await dnsLookup(hostname, { all: true, verbatim: true });
  return records.map((r) => ({ address: r.address, family: r.family === 6 ? 6 : 4 }));
};

/** Rejects with the timeout error when `signal` fires before `promise` settles. */
export function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(timeoutError());
    const onAbort = () => reject(timeoutError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * Connects to the already-validated addresses only; Host/SNI stay the original hostname.
 * `port` / `ca` exist for tests that talk to a local TLS server; production uses the defaults
 * (443, system trust store, certificate verification always on).
 */
export function createTransport(options: { port?: number; ca?: string | Buffer } = {}): Transport {
  return ({ url, addresses, signal, accept, userAgent }) =>
    new Promise((resolve, reject) => {
      const host = stripBrackets(url.hostname);
      const req = https.request(
        {
          protocol: "https:",
          hostname: host,
          port: options.port ?? 443,
          path: `${url.pathname}${url.search}`,
          method: "GET",
          agent: false,
          rejectUnauthorized: true,
          ca: options.ca,
          signal,
          servername: isIP(host) ? undefined : host,
          headers: {
            Host: url.host,
            Accept: accept,
            "Accept-Encoding": "identity",
            "User-Agent": userAgent,
          },
          // All validated records are offered so a host without IPv6 egress can fall back to IPv4.
          lookup: (_host, opts, cb) => {
            if ((opts as { all?: boolean })?.all) {
              (cb as unknown as (e: null, a: unknown[]) => void)(
                null,
                addresses.map((a) => ({ address: a.address, family: a.family }))
              );
            } else {
              cb(null, addresses[0]!.address, addresses[0]!.family);
            }
          },
        },
        (res) => {
          const headers: Record<string, string | undefined> = {};
          for (const [key, value] of Object.entries(res.headers)) {
            headers[key.toLowerCase()] = Array.isArray(value) ? value[0] : value;
          }
          resolve({
            status: res.statusCode ?? 0,
            headers,
            body: res,
            close: () => res.destroy(),
          });
        }
      );
      req.on("error", (error) =>
        reject(
          error instanceof RemoteFetchError
            ? error
            : signal.aborted
              ? timeoutError()
              : new RemoteFetchError("Could not reach the host.")
        )
      );
      req.end();
    });
}

const defaultTransport = createTransport();

const privateCheck = (allow?: (address: string) => boolean) => (address: string) =>
  !allow?.(address) && isPrivateAddress(address);

export function parseSafeUrl(raw: string, isPrivate: (address: string) => boolean, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    throw new RemoteFetchError("The URL is not valid.");
  }
  if (url.protocol !== "https:") throw new RemoteFetchError("Only https:// URLs are allowed.");
  if (url.username || url.password) throw new RemoteFetchError("URLs with credentials are not allowed.");
  if (url.port && url.port !== "443") throw new RemoteFetchError("Only the default https port is allowed.");
  const host = stripBrackets(url.hostname).toLowerCase();
  if (!host) throw new RemoteFetchError("The URL is not valid.");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new RemoteFetchError("The host is not allowed.");
  }
  if (isIP(host) && isPrivate(host)) throw new RemoteFetchError("The host is not allowed.");
  return url;
}

export async function resolvePublicAddresses(
  url: URL,
  lookup: LookupAll,
  isPrivate: (address: string) => boolean,
  signal: AbortSignal
): Promise<ResolvedAddress[]> {
  const host = stripBrackets(url.hostname);
  const kind = isIP(host);
  if (kind) return [{ address: host, family: kind === 6 ? 6 : 4 }];
  let records: ResolvedAddress[];
  try {
    records = await raceAbort(lookup(host), signal);
  } catch (error) {
    if (error instanceof RemoteFetchError) throw error;
    throw new RemoteFetchError("The host could not be resolved.");
  }
  if (records.length === 0) throw new RemoteFetchError("The host could not be resolved.");
  // One private record is enough to refuse: a mixed answer is a rebinding signal.
  if (records.some((r) => isPrivate(r.address))) {
    throw new RemoteFetchError("The host is not allowed.");
  }
  return records;
}


export type FetchRemoteOptions<T> = {
  accept: string;
  userAgent: string;
  /** Receives the final 200 response; the core closes it afterwards. */
  handle: (response: TransportResponse, url: URL, signal: AbortSignal) => Promise<T>;
};

/** Follows redirects safely and hands the final 200 response to `handle`. */
export async function fetchRemote<T>(
  rawUrl: string,
  deps: RemoteFetchDeps,
  defaultTimeoutMs: number,
  options: FetchRemoteOptions<T>
): Promise<T> {
  const lookup = deps.lookup ?? defaultLookup;
  const transport = deps.transport ?? defaultTransport;
  const maxRedirects = deps.maxRedirects ?? REMOTE_FETCH_MAX_REDIRECTS;
  const isPrivate = privateCheck(deps.allowAddress);

  // One budget for the whole call: DNS, connect, headers, body and every redirect hop.
  const signal = AbortSignal.timeout(deps.timeoutMs ?? defaultTimeoutMs);

  let url = parseSafeUrl(rawUrl.trim(), isPrivate);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const addresses = await resolvePublicAddresses(url, lookup, isPrivate, signal);
    const response = await raceAbort(
      transport({ url, addresses, signal, accept: options.accept, userAgent: options.userAgent }),
      signal
    );
    try {
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.location;
        if (!location) throw new RemoteFetchError("The host sent an invalid redirect.");
        if (hop === maxRedirects) throw new RemoteFetchError("Too many redirects.");
        url = parseSafeUrl(location, isPrivate, url);
        continue;
      }
      if (response.status !== 200) {
        throw new RemoteFetchError(`The host answered HTTP ${response.status}.`);
      }
      return await options.handle(response, url, signal);
    } finally {
      response.close();
    }
  }
  throw new RemoteFetchError("Too many redirects.");
}

export const REMOTE_HTML_MAX_BYTES = 2 * 1024 * 1024;
export const REMOTE_HTML_TIMEOUT_MS = 10_000;
export const REMOTE_HTML_USER_AGENT = "OboyaCMS-LinkPreview/1.0 (+https://www.oboya-horticulture.com)";
const HTML_TYPES = ["text/html", "application/xhtml+xml"];
const HEAD_END = /<\/head\s*>/i;

export type RemoteHtml = { html: string; finalUrl: string; truncated: boolean };

function decompressorFor(encoding: string) {
  if (encoding === "gzip" || encoding === "x-gzip") return createGunzip();
  if (encoding === "deflate") return createInflate();
  if (encoding === "br") return createBrotliDecompress();
  return null;
}

function decodeHtml(bytes: Buffer, contentType: string): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString("latin1"))?.[1];
  const label = (fromHeader ?? fromMeta ?? "utf-8").toLowerCase();
  const allowed = ["utf-8", "utf8", "iso-8859-1", "latin1", "windows-1252", "us-ascii"];
  try {
    return new TextDecoder(allowed.includes(label) ? label : "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/**
 * Fetches an HTML page for metadata extraction. Reads until `</head>` or the byte cap
 * (counted after decompression), then keeps the prefix: the meta tags live in the head.
 */
export async function fetchRemoteHtml(rawUrl: string, deps: RemoteFetchDeps = {}): Promise<RemoteHtml> {
  const maxBytes = deps.maxBytes ?? REMOTE_HTML_MAX_BYTES;
  return fetchRemote(rawUrl, deps, REMOTE_HTML_TIMEOUT_MS, {
    accept: "text/html,application/xhtml+xml",
    userAgent: REMOTE_HTML_USER_AGENT,
    handle: async (response, url, signal) => {
      const contentType = response.headers["content-type"] ?? "";
      const declared = contentType.split(";")[0]!.trim().toLowerCase();
      if (!HTML_TYPES.includes(declared)) throw new RemoteFetchError("The URL does not point to a web page.");
      const encoding = (response.headers["content-encoding"] ?? "identity").trim().toLowerCase();
      const decompressor = encoding === "identity" ? null : decompressorFor(encoding);
      if (encoding !== "identity" && !decompressor) {
        throw new RemoteFetchError("This response encoding is not accepted.");
      }

      // Injected transports may not honour the signal, so also close the body when it fires.
      const onAbort = () => {
        response.close();
        decompressor?.destroy();
      };
      signal.addEventListener("abort", onAbort, { once: true });
      const chunks: Buffer[] = [];
      let total = 0;
      let tail = "";
      let truncated = false;
      const read = async () => {
        const source: AsyncIterable<Uint8Array> = decompressor
          ? Readable.from(response.body).pipe(decompressor)
          : response.body;
        for await (const raw of source) {
          let chunk = Buffer.from(raw);
          if (total + chunk.length > maxBytes) {
            chunk = chunk.subarray(0, maxBytes - total);
            truncated = true;
          }
          chunks.push(chunk);
          total += chunk.length;
          const text = tail + chunk.toString("latin1");
          if (HEAD_END.test(text) || truncated) break;
          tail = text.slice(-16);
        }
      };
      try {
        // A transport that ignores the signal must still not hang the call.
        await raceAbort(read(), signal);
      } catch {
        if (signal.aborted) throw timeoutError();
        throw new RemoteFetchError("The page download was interrupted.");
      } finally {
        signal.removeEventListener("abort", onAbort);
        decompressor?.destroy();
      }
      if (signal.aborted) throw timeoutError();
      return { html: decodeHtml(Buffer.concat(chunks), contentType), finalUrl: url.toString(), truncated };
    },
  });
}
