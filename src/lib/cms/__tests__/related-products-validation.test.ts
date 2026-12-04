import { describe, expect, it } from "vitest";
import { checkRelatedProducts } from "@/lib/cms/related-products-validation";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

function cms(overrides: Partial<CmsProduct>): CmsProduct {
  return { id: "self", sku: "SELF", relatedProductIds: [], relatedFilters: null, ...overrides } as CmsProduct;
}

describe("checkRelatedProducts", () => {
  it("normalizes ids and filters", () => {
    const { product, error } = checkRelatedProducts(
      cms({ relatedProductIds: [" a ", "a", "self", ""], relatedFilters: { mode: "nope" } as never }),
      new Set(["a"])
    );
    expect(error).toBeUndefined();
    expect(product.relatedProductIds).toEqual(["a"]);
    expect(product.relatedFilters).toBeNull();
  });

  it("rejects more than 24 ids", () => {
    const ids = Array.from({ length: 25 }, (_, i) => `p${i}`);
    expect(checkRelatedProducts(cms({ relatedProductIds: ids }), new Set(ids)).error).toMatch(/24/);
  });

  it("rejects unknown ids unless they were already stored", () => {
    expect(checkRelatedProducts(cms({ relatedProductIds: ["ghost"] }), new Set(["a"])).error).toMatch(
      /ghost/
    );
    expect(
      checkRelatedProducts(cms({ relatedProductIds: ["ghost"] }), new Set(["a"]), {
        relatedProductIds: ["ghost"],
      }).error
    ).toBeUndefined();
  });

  it("skips the existence check when no lookup was provided", () => {
    expect(checkRelatedProducts(cms({ relatedProductIds: ["x"] }), null).error).toBeUndefined();
  });
});
