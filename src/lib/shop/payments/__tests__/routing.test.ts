import { describe, expect, it } from "vitest";
import { resolveCartRouting } from "../routing";
import type { PayableLine, PaymentAccount, SkuRoute } from "../types";

const account = (over: Partial<PaymentAccount>): PaymentAccount => ({
  id: "a", slug: "mp-br-recycling", gateway: "mercadopago", countryCode: "BR", currency: "BRL", legalEntityName: "Recycling",
  isDefault: true, isMixedCartAccount: true, enabled: true, environment: "test", secretRef: "MP_BR_RECYCLING",
  statementDescriptor: "", settings: {}, configured: true, ...over,
});
const recycling = account({});
const ecovaso = account({ id: "b", slug: "mp-br-ecovaso", legalEntityName: "Ecovaso", isDefault: false, isMixedCartAccount: false });
const line = (sku: string, over: Partial<PayableLine> = {}): PayableLine => ({
  productId: sku, sku, quantity: 1, saleMode: "stock", unitPrice: 100, ...over,
});
const base = { gateway: "mercadopago" as const, countryCode: "BR" };
const route = (over: Partial<SkuRoute>): SkuRoute => ({ accountId: "b", matchType: "sku", matchValue: "ECO", priority: 0, ...over });

describe("resolveCartRouting", () => {
  it("sends unrouted SKUs to the default account", () => {
    const r = resolveCartRouting({ ...base, lines: [line("X")], accounts: [recycling, ecovaso], routes: [] });
    expect(r.ok && r.payee.slug).toBe("mp-br-recycling");
    expect(r.ok && r.mixed).toBe(false);
  });

  it("pays an all-Ecovaso cart in Ecovaso when it is usable", () => {
    const r = resolveCartRouting({ ...base, lines: [line("ECO")], accounts: [recycling, ecovaso], routes: [route({})] });
    expect(r.ok && r.payee.slug).toBe("mp-br-ecovaso");
  });

  it("mixed carts pay in the mixed-cart account with a per-entity allocation", () => {
    const r = resolveCartRouting({ ...base, lines: [line("ECO", { unitPrice: 100 }), line("X", { unitPrice: 300 })], accounts: [recycling, ecovaso], routes: [route({})] });
    if (!r.ok) throw new Error("expected ok");
    expect(r.payee.slug).toBe("mp-br-recycling");
    expect(r.mixed).toBe(true);
    expect(r.allocation.total).toBe(400);
    expect(r.allocation.entities).toEqual([
      { accountSlug: "mp-br-ecovaso", legalEntityName: "Ecovaso", amount: 100, percent: 25, skus: ["ECO"] },
      { accountSlug: "mp-br-recycling", legalEntityName: "Recycling", amount: 300, percent: 75, skus: ["X"] },
    ]);
  });

  it("a SKU routed to a disabled account falls back to default but keeps the owner's share", () => {
    const off = { ...ecovaso, enabled: false, configured: false };
    const r = resolveCartRouting({ ...base, lines: [line("ECO")], accounts: [recycling, off], routes: [route({})] });
    if (!r.ok) throw new Error("expected ok");
    expect(r.payee.slug).toBe("mp-br-recycling");
    expect(r.mixed).toBe(true);
    expect(r.allocation.entities[0].accountSlug).toBe("mp-br-ecovaso");
  });

  it("prefers variant over sku over product rules", () => {
    const other = account({ id: "c", slug: "mp-br-other", isDefault: false, isMixedCartAccount: false });
    const routes = [
      route({ accountId: "b", matchType: "product", matchValue: "P" }),
      route({ accountId: "c", matchType: "variant", matchValue: "P-RED" }),
    ];
    const r = resolveCartRouting({
      ...base, lines: [line("P-RED", { productId: "P", variantId: "v1" })], accounts: [recycling, ecovaso, other], routes,
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.allocation.entities[0].accountSlug).toBe("mp-br-other");
  });

  it("ignores rules pointing to another country and reports them", () => {
    const ar = account({ id: "z", slug: "mp-ar", countryCode: "AR", currency: "ARS", isDefault: true });
    const r = resolveCartRouting({ ...base, lines: [line("ECO")], accounts: [recycling, ar], routes: [route({ accountId: "z" })] });
    if (!r.ok) throw new Error("expected ok");
    expect(r.payee.slug).toBe("mp-br-recycling");
    expect(r.ignoredRules).toHaveLength(1);
  });

  it("fails when the market has no usable default", () => {
    expect(resolveCartRouting({ ...base, countryCode: "AR", lines: [line("X")], accounts: [recycling], routes: [] })).toEqual({ ok: false, reason: "market_not_supported" });
    expect(resolveCartRouting({ ...base, lines: [line("X")], accounts: [{ ...recycling, configured: false }], routes: [] }).ok).toBe(false);
  });
});
