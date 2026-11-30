import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const createServiceClient = vi.fn();
let serviceConfigured = true;
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => createServiceClient(),
  isServiceRoleConfigured: () => serviceConfigured,
}));

let dbError: { code: string } | null = null;
const query = {
  select: () => query,
  order: () => query,
  limit: () => query,
  gte: () => query,
  or: () => query,
  then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve(
      dbError
        ? { data: null, error: dbError }
        : { data: [{ id: "p1", updated_at: "2026-11-30T12:00:00.123456+00:00", images: [] }], error: null }
    ).then(res, rej),
};
createServiceClient.mockImplementation(() => ({ from: () => query }));

import { GET } from "../route";
import { resetInMemoryRateLimitsForTests } from "@/lib/security/rate-limit";
import { signCatalogRequest } from "@/lib/security/signed-request";
import { encodeCursor } from "@/lib/cms/server/products/catalog-export.server";

const SECRET = "k".repeat(40);
const PATH = "/api/integrations/crm/products";
const now = () => Math.floor(Date.now() / 1000);

function call(search = "", opts: { sign?: string; t?: number; header?: string | null } = {}) {
  const header =
    opts.header !== undefined
      ? opts.header
      : signCatalogRequest(SECRET, `${opts.sign ?? PATH + search}`, opts.t ?? now());
  return GET(
    new Request(`https://site.test${PATH}${search}`, {
      headers: header ? { "x-oboya-signature": header } : {},
    })
  );
}

beforeEach(() => {
  process.env.CRM_CATALOG_SECRET = SECRET;
  delete process.env.INBOUND_LEADS_SECRET;
  serviceConfigured = true;
  dbError = null;
  createServiceClient.mockClear();
  resetInMemoryRateLimitsForTests();
});

describe("GET /api/integrations/crm/products", () => {
  it.each([undefined, "short", "same"])("503 without usable secret (%s)", async (v) => {
    if (v === undefined) delete process.env.CRM_CATALOG_SECRET;
    else if (v === "short") process.env.CRM_CATALOG_SECRET = "short";
    else process.env.INBOUND_LEADS_SECRET = SECRET;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it("200 with valid signature, no-store, items and nextCursor", async () => {
    const res = await call("?limit=10");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.items).toHaveLength(1);
    expect(body.nextCursor).toBeNull();
  });

  it("window: 299s ok, 301s 401", async () => {
    expect((await call("", { t: now() - 299 })).status).toBe(200);
    expect((await call("", { t: now() + 301 })).status).toBe(401);
  });

  it("identical 401 body for all auth failures, no db access", async () => {
    const hex = "a".repeat(64);
    const bodies: string[] = [];
    for (const r of [
      await call("", { header: null }),
      await call("", { header: "garbage" }),
      await call("", { header: `v1=${hex},t=${now()}` }),
      await call("", { header: `t=${now()},v1=${hex}` }),
      await call("?limit=11", { sign: `${PATH}?limit=10` }),
      await call("", { sign: "/other" }),
    ]) {
      expect(r.status).toBe(401);
      bodies.push(await r.text());
    }
    expect(new Set(bodies)).toEqual(new Set(['{"error":"unauthorized"}']));
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it("auth is checked before validation", async () => {
    expect((await call("?cursor=%25%25", { header: null })).status).toBe(401);
  });

  it.each(["?limit=0", "?limit=201", "?limit=-1", "?limit=abc", "?limit=1.5", "?cursor=!!", "?limit=1&limit=2"])(
    "400 for %s",
    async (search) => {
      const res = await call(search);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_request" });
    }
  );

  it("accepts a valid cursor and limit bounds", async () => {
    const cursor = encodeCursor({ u: "2026-11-30T12:00:00.123456+00:00", i: "p1" });
    expect((await call(`?cursor=${cursor}&limit=200`)).status).toBe(200);
    expect((await call("?limit=1")).status).toBe(200);
  });

  it("500 without database message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    dbError = { code: "XX000" };
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal_error" });
  });

  it("429 with Retry-After on the 121st authenticated call", async () => {
    for (let n = 0; n < 120; n++) expect((await call()).status).toBe(200);
    const res = await call();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
