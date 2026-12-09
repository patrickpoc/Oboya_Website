import { describe, expect, it } from "vitest";
import { safeAccountNext } from "@/lib/security/account-next";

describe("safeAccountNext", () => {
  it("accepts locale-prefixed account/checkout/shop paths", () => {
    expect(safeAccountNext("/en/account/orders?tab=history", "en")).toBe("/en/account/orders?tab=history");
    expect(safeAccountNext("/pt-BR/checkout", "en")).toBe("/pt-BR/checkout");
    expect(safeAccountNext("/es/shop/p/abc#x", "es")).toBe("/es/shop/p/abc#x");
  });
  it("prefixes the locale when missing", () => {
    expect(safeAccountNext("/checkout", "zh-CN")).toBe("/zh-CN/checkout");
  });
  it("falls back for open-redirect and traversal attempts", () => {
    for (const bad of [
      "https://evil.com", "//evil.com", "/\\evil.com", "/en/account@evil.com", "/en/account/../admin",
      "/en/account/%2e%2e/admin", "/en/%2F%2Fevil.com", "/admin/dashboard", "/en/admin", "/en/account\n/x",
      "javascript:alert(1)", "/en/account/login", "/accountx", "/en/accounts", "/xx/account", "",
    ]) {
      expect(safeAccountNext(bad, "en"), bad).toBe("/en/account");
    }
    expect(safeAccountNext(null, "pt-BR")).toBe("/pt-BR/account");
    expect(safeAccountNext("/en/account/" + "a".repeat(600), "en")).toBe("/en/account");
  });
  it("uses default locale for unknown locale arg", () => {
    expect(safeAccountNext(null, "fr")).toBe("/en/account");
  });
});
