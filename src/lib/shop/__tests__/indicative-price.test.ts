import { describe, expect, it } from "vitest";
import { getIndicativePrice } from "@/lib/shop/indicative-price";

const base = { saleMode: "stock", unlimitedStock: true, prices: { USD: 5 } } as never;

describe("getIndicativePrice", () => {
  it("returns the base price", () => {
    expect(getIndicativePrice(base, "USD")).toBe(5);
  });
  it("picks the lowest across variants", () => {
    const p = { ...(base as object), colorVariants: [{ id: "a", prices: { USD: 3.5 } }, { id: "b", prices: { USD: 9 } }] } as never;
    expect(getIndicativePrice(p, "USD")).toBe(3.5);
  });
  it("hides quote-only products", () => {
    expect(getIndicativePrice({ ...(base as object), saleMode: "quote" } as never, "USD")).toBeNull();
  });
  it("hides limited products without stock (effective quote)", () => {
    expect(getIndicativePrice({ ...(base as object), unlimitedStock: false, stockQuantity: 0 } as never, "USD")).toBeNull();
  });
  it("returns null without a price in the currency", () => {
    expect(getIndicativePrice(base, "EUR")).toBeNull();
  });
});
