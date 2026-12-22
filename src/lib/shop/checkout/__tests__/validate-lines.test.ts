import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const h = vi.hoisted(() => ({ products: [] as unknown[] }));
vi.mock("@/lib/cms/server/products.server", () => ({ readProducts: async () => h.products }));

import { validateLines } from "../validate-lines.server";

const product = (over: Record<string, unknown> = {}) => ({
  id: "P1", sku: "P1", status: "published", name: { en: "P" }, enabledCountries: { BR: true }, availability: { BR: true },
  moq: 5, price: 10, prices: { BRL: 10 }, saleMode: "stock", unlimitedStock: true, ...over,
});
const run = (items: unknown[]) => validateLines({ items, countryCode: "BR", currency: "BRL", source: "test" });

describe("validateLines error codes", () => {
  beforeEach(() => { h.products = [product()]; });
  it("returns product_unavailable with the id", async () => {
    expect(await run([{ productId: "NOPE", quantity: 1 }])).toMatchObject({ ok: false, error: "product_unavailable", sku: "NOPE" });
  });
  it("returns below_moq with the sku", async () => {
    expect(await run([{ productId: "P1", quantity: 2 }])).toMatchObject({ ok: false, error: "below_moq", sku: "P1" });
  });
  it("samples ignore MOQ", async () => {
    expect(await run([{ productId: "P1", quantity: 1, sample: true }])).toMatchObject({ ok: true });
  });
  it("returns qty_exceeds_stock", async () => {
    h.products = [product({ unlimitedStock: false, stockQuantity: 6 })];
    expect(await run([{ productId: "P1", quantity: 7 }])).toMatchObject({ ok: false, error: "qty_exceeds_stock", sku: "P1" });
  });
});
