import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  parseSignatureHeader,
  signCatalogRequest,
  verifyCatalogSignature,
} from "../signed-request";

const secret = "s".repeat(32);
const now = 1_800_000_000;
const check = (header: string | null, search = "?limit=10", pathname = "/api/integrations/crm/products", n = now) =>
  verifyCatalogSignature({ header, secret, pathname, search, nowSeconds: n });

describe("signed-request", () => {
  it("signs t.GET.pathname+search with HMAC-SHA256", () => {
    const header = signCatalogRequest(secret, "/p?limit=10", now);
    const hex = createHmac("sha256", secret).update(`${now}.GET./p?limit=10`).digest("hex");
    expect(header).toBe(`t=${now},v1=${hex}`);
  });

  it("accepts valid, with and without query", () => {
    expect(check(signCatalogRequest(secret, "/api/integrations/crm/products?limit=10", now))).toBe(true);
    expect(check(signCatalogRequest(secret, "/api/integrations/crm/products", now), "")).toBe(true);
  });

  it("enforces the 300s window", () => {
    const sign = (t: number) => signCatalogRequest(secret, "/api/integrations/crm/products?limit=10", t);
    expect(check(sign(now - 299))).toBe(true);
    expect(check(sign(now + 299))).toBe(true);
    expect(check(sign(now - 301))).toBe(false);
    expect(check(sign(now + 301))).toBe(false);
  });

  it("rejects wrong signature, other query/path, wrong secret", () => {
    const good = signCatalogRequest(secret, "/api/integrations/crm/products?limit=10", now);
    expect(check(good, "?limit=11")).toBe(false);
    expect(check(good, "?limit=10", "/other")).toBe(false);
    expect(check(good.slice(0, -1) + (good.endsWith("0") ? "1" : "0"))).toBe(false);
    expect(
      verifyCatalogSignature({ header: good, secret: "x".repeat(32), pathname: "/api/integrations/crm/products", search: "?limit=10", nowSeconds: now })
    ).toBe(false);
  });

  it("rejects malformed headers without throwing", () => {
    const hex = "a".repeat(64);
    for (const h of [null, "", `v1=${hex},t=${now}`, `t=abc,v1=${hex}`, `t=${now},v1=${"a".repeat(63)}`, `t=${now},v1=${"a".repeat(66)}`, `t=${now},v1=${hex},x=1`, `t=${now},v1=${"A".repeat(64)}`]) {
      expect(parseSignatureHeader(h)).toBeNull();
      expect(check(h)).toBe(false);
    }
  });
});
