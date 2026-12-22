import { describe, expect, it } from "vitest";
import { parseAccountPatch, parseRouteInput, patchNeedsSuperAdmin, resolveRouteValue } from "../validation";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

describe("parseAccountPatch", () => {
  it("accepts a valid patch and normalizes settings", () => {
    const r = parseAccountPatch({
      enabled: true, environment: "live", statement_descriptor: " OBOYA ", is_default: true,
      settings: { installments_max: 6, excluded_payment_types: ["ticket", "ticket"], boleto_expiration_days: 3 },
    });
    expect(r).toEqual({ ok: true, value: expect.objectContaining({
      enabled: true, environment: "live", statement_descriptor: "OBOYA", is_default: true,
      settings: { installments_max: 6, boleto_expiration_days: 3, excluded_payment_types: ["ticket"] },
    }) });
  });
  it.each([
    [{ statement_descriptor: "THIS IS TOO LONG" }],
    [{ environment: "prod" }],
    [{ is_default: false }],
    [{ settings: { installments_max: 13 } }],
    [{ settings: { excluded_payment_types: ["crypto"] } }],
    [{ enabled: "yes" }],
    [{}],
    [null],
  ])("rejects %j", (body) => {
    expect(parseAccountPatch(body).ok).toBe(false);
  });
  it("ignores unknown keys such as secrets", () => {
    const r = parseAccountPatch({ enabled: false, access_token: "x", secret_ref: "OTHER" });
    expect(r).toEqual({ ok: true, value: { enabled: false } });
  });
});

describe("parseRouteInput", () => {
  it("splits and dedupes bulk text", () => {
    const r = parseRouteInput({ accountId: ACCOUNT, bulk: "A1\nA2, A1;A3\t\n" });
    expect(r.ok && r.value.values).toEqual(["A1", "A2", "A3"]);
  });
  it("rejects bad account, empty list and oversize bulk", () => {
    expect(parseRouteInput({ accountId: "x", value: "A" }).ok).toBe(false);
    expect(parseRouteInput({ accountId: ACCOUNT, bulk: " , " }).ok).toBe(false);
    expect(parseRouteInput({ accountId: ACCOUNT, values: Array.from({ length: 501 }, (_, i) => `S${i}`) }).ok).toBe(false);
    expect(parseRouteInput({ accountId: ACCOUNT, value: "A", matchType: "nope" }).ok).toBe(false);
  });
});

describe("resolveRouteValue", () => {
  const catalog = {
    bySku: new Map([
      ["abc-1", { productId: "p1", variantId: null, sku: "ABC-1" }],
      ["abc-1-red", { productId: "p1", variantId: "v1", sku: "ABC-1-RED" }],
    ]),
    productIds: new Set(["p1"]),
  };
  it("auto-detects parent vs variant and canonicalizes case", () => {
    expect(resolveRouteValue("auto", "abc-1", catalog)).toEqual({ ok: true, value: { matchType: "sku", matchValue: "ABC-1" } });
    expect(resolveRouteValue("auto", "ABC-1-red", catalog)).toEqual({ ok: true, value: { matchType: "variant", matchValue: "ABC-1-RED" } });
  });
  it("validates against the catalogue", () => {
    expect(resolveRouteValue("auto", "nope", catalog)).toEqual({ ok: false, error: "unknown_sku" });
    expect(resolveRouteValue("variant", "ABC-1", catalog)).toEqual({ ok: false, error: "wrong_type" });
    expect(resolveRouteValue("product", "p1", catalog).ok).toBe(true);
    expect(resolveRouteValue("product", "zzz", catalog)).toEqual({ ok: false, error: "unknown_product" });
  });
});

describe("patchNeedsSuperAdmin", () => {
  it("gates going live and enabling a live account", () => {
    expect(patchNeedsSuperAdmin({ environment: "live" }, "test")).toBe(true);
    expect(patchNeedsSuperAdmin({ enabled: true }, "live")).toBe(true);
    expect(patchNeedsSuperAdmin({ enabled: true }, "test")).toBe(false);
    expect(patchNeedsSuperAdmin({ enabled: false }, "live")).toBe(false);
    expect(patchNeedsSuperAdmin({ environment: "test" }, "live")).toBe(false);
  });
});
