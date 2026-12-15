import { describe, expect, it } from "vitest";
import { parseQuickOrder, resolveQuickOrder } from "@/lib/shop/quick-order";
import type { ShopProduct } from "@/lib/shop/types";

describe("parseQuickOrder", () => {
  it("parses comma, tab, space and x separators, defaulting to 1", () => {
    expect(parseQuickOrder("A-1, 500\nB-2\t20\n\nC-3 x 7\nD-4 9\nE-5")).toEqual([
      { sku: "A-1", quantity: 500 },
      { sku: "B-2", quantity: 20 },
      { sku: "C-3", quantity: 7 },
      { sku: "D-4", quantity: 9 },
      { sku: "E-5", quantity: 1 },
    ]);
  });

  it("caps the number of lines", () => {
    const text = Array.from({ length: 80 }, (_, i) => `S${i},1`).join("\n");
    expect(parseQuickOrder(text)).toHaveLength(50);
  });
});

describe("resolveQuickOrder", () => {
  const products = [
    {
      id: "p1",
      sku: "P-100",
      moq: 100,
      images: [],
      prices: {},
      colorVariants: [{ id: "v1", sku: "P-100-RED", sortOrder: 1, moq: 50, images: [], prices: {} }],
    },
  ] as unknown as ShopProduct[];

  it("matches product and variant SKUs case-insensitively and warns below MOQ", () => {
    const { matched, unmatched } = resolveQuickOrder(
      [
        { sku: "p-100", quantity: 10 },
        { sku: "P-100-RED", quantity: 500 },
        { sku: "NOPE", quantity: 1 },
      ],
      products
    );
    expect(matched).toHaveLength(2);
    expect(matched[0]).toMatchObject({ productId: "p1", variantId: null, belowMoq: true });
    expect(matched[1]).toMatchObject({ productId: "p1", variantId: "v1", belowMoq: false });
    expect(unmatched).toEqual(["NOPE"]);
  });
});
