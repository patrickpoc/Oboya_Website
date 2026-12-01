import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fetchRemoteHtml, type Transport, type TransportResponse } from "@/lib/security/safe-remote-fetch";

const PUBLIC = [{ address: "93.184.216.34", family: 4 as const }];
const lookupPublic = async () => PUBLIC;
const enc = (s: string) => Buffer.from(s);

function response(init: { status?: number; headers?: Record<string, string>; chunks?: Uint8Array[] }): TransportResponse {
  const chunks = init.chunks ?? [];
  return {
    status: init.status ?? 200,
    headers: init.headers ?? { "content-type": "text/html; charset=utf-8" },
    body: (async function* () {
      for (const chunk of chunks) yield chunk;
    })(),
    close: () => {},
  };
}

function scripted(responses: TransportResponse[]) {
  const calls: string[] = [];
  const transport: Transport = async ({ url, addresses }) => {
    calls.push(`${url.href}@${addresses[0]!.address}`);
    const next = responses.shift();
    if (!next) throw new Error("unexpected connection");
    return next;
  };
  return { transport, calls };
}

const PAGE = '<html><head><title>Hi</title></head><body>x</body></html>';

describe("fetchRemoteHtml", () => {
  it("returns the page and stops reading at </head>", async () => {
    const { transport } = scripted([
      response({ chunks: [enc("<html><head><title>Hi</title></head>"), enc("<body>" + "x".repeat(100) + "</body>")] }),
    ]);
    const r = await fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport });
    expect(r.html).toContain("<title>Hi</title>");
    expect(r.html).not.toContain("xxxx");
    expect(r.truncated).toBe(false);
  });

  it.each([
    ["http://news.example.com/a", /https/],
    ["https://news.example.com:8443/a", /port/],
    ["https://127.0.0.1/a", /not allowed/],
    ["https://localhost/a", /not allowed/],
    ["https://user:pw@news.example.com/a", /credentials/],
  ])("rejects %s before connecting", async (url, message) => {
    const { transport, calls } = scripted([]);
    await expect(fetchRemoteHtml(url, { lookup: lookupPublic, transport })).rejects.toThrow(message);
    expect(calls).toHaveLength(0);
  });

  it("rejects a host with a private address mixed in (rebinding)", async () => {
    const { transport, calls } = scripted([]);
    const lookup = async () => [...PUBLIC, { address: "10.0.0.5", family: 4 as const }];
    await expect(fetchRemoteHtml("https://news.example.com/a", { lookup, transport })).rejects.toThrow(/not allowed/);
    expect(calls).toHaveLength(0);
  });

  it("rejects a redirect to a private address", async () => {
    const { transport, calls } = scripted([
      response({ status: 302, headers: { location: "https://192.168.1.1/x" } }),
    ]);
    await expect(fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport })).rejects.toThrow(
      /not allowed/
    );
    expect(calls).toHaveLength(1);
  });

  it("rejects a content type that is not HTML", async () => {
    const { transport } = scripted([response({ headers: { "content-type": "application/json" }, chunks: [enc("{}")] })]);
    await expect(fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport })).rejects.toThrow(
      /web page/
    );
  });

  it("rejects an unknown content encoding", async () => {
    const { transport } = scripted([
      response({ headers: { "content-type": "text/html", "content-encoding": "compress" }, chunks: [enc(PAGE)] }),
    ]);
    await expect(fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport })).rejects.toThrow(
      /encoding/
    );
  });

  it("decompresses gzip and counts decompressed bytes against the cap (zip bomb)", async () => {
    const bomb = gzipSync(Buffer.from("<html><head>" + "a".repeat(5 * 1024 * 1024)));
    const { transport } = scripted([
      response({ headers: { "content-type": "text/html", "content-encoding": "gzip" }, chunks: [bomb] }),
    ]);
    const r = await fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport });
    expect(r.truncated).toBe(true);
    expect(r.html.length).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("decompresses a normal gzip page", async () => {
    const { transport } = scripted([
      response({ headers: { "content-type": "text/html", "content-encoding": "gzip" }, chunks: [gzipSync(enc(PAGE))] }),
    ]);
    const r = await fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport });
    expect(r.html).toContain("<title>Hi</title>");
  });

  it("keeps the prefix when the cap is hit before </head>", async () => {
    const { transport } = scripted([response({ chunks: [enc("<html><head>" + "m".repeat(5000))] })]);
    const r = await fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport, maxBytes: 1000 });
    expect(r.truncated).toBe(true);
    expect(r.html.length).toBe(1000);
  });

  it("decodes iso-8859-1 pages", async () => {
    const body = Buffer.concat([enc("<html><head><title>A"), Buffer.from([0xe7, 0xe3]), enc("o</title></head>")]);
    const { transport } = scripted([
      response({ headers: { "content-type": "text/html; charset=iso-8859-1" }, chunks: [body] }),
    ]);
    const r = await fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport });
    expect(r.html).toContain("Ação");
  });

  it("times out a stalled body", async () => {
    const transport: Transport = async () => ({
      status: 200,
      headers: { "content-type": "text/html" },
      body: (async function* () {
        yield enc("<html><head>");
        await new Promise(() => {});
      })(),
      close: () => {},
    });
    await expect(
      fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport, timeoutMs: 50 })
    ).rejects.toThrow(/timed out|interrupted/);
  });

  it("rejects non-200 answers", async () => {
    const { transport } = scripted([response({ status: 403 })]);
    await expect(fetchRemoteHtml("https://news.example.com/a", { lookup: lookupPublic, transport })).rejects.toThrow(
      /HTTP 403/
    );
  });
});
