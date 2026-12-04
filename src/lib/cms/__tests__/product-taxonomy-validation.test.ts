import { describe, expect, it } from "vitest";
import { checkProductTaxonomy } from "@/lib/cms/product-taxonomy-validation";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { ShopCategory } from "@/lib/shop/types";

const categories: ShopCategory[] = [
  { id: "c1", name: "C1", subcategories: [{ id: "s1", name: "S1" }] },
  { id: "c2", name: "C2", subcategories: [{ id: "s2", name: "S2" }] },
];
const product = (over: Partial<CmsProduct>) => ({ id: "p", ...over }) as CmsProduct;

describe("checkProductTaxonomy", () => {
  it("normalizes lists and syncs the primary fields", () => {
    const r = checkProductTaxonomy(product({ categoryIds: ["c2", "c1"], subcategoryIds: ["s2"] }), categories);
    expect(r.error).toBeUndefined();
    expect(r.product).toMatchObject({ categoryId: "c2", subcategoryId: "s2" });
  });
  it("accepts legacy single fields", () => {
    expect(checkProductTaxonomy(product({ categoryId: "c1", subcategoryId: "s1" }), categories).product.categoryIds).toEqual(["c1"]);
  });
  it("requires a category", () => {
    expect(checkProductTaxonomy(product({ status: "draft" }), categories).error).toMatch(/category is required/);
  });
  it("allows a draft without subcategory but not a newly published one", () => {
    expect(checkProductTaxonomy(product({ categoryIds: ["c1"], status: "draft" }), categories).error).toBeUndefined();
    expect(checkProductTaxonomy(product({ categoryIds: ["c1"], status: "published" }), categories).error).toMatch(/subcategory/);
  });
  it("tolerates a stored empty subcategory when the taxonomy is unchanged", () => {
    const prev = { categoryIds: ["c1"], subcategoryIds: [] as string[] };
    expect(checkProductTaxonomy(product({ ...prev, status: "published" }), categories, prev).error).toBeUndefined();
  });
  it("truncates long ids in errors", () => {
    const r = checkProductTaxonomy(product({ categoryIds: ["z".repeat(200)] }), categories);
    expect(r.error!.length).toBeLessThan(100);
  });
  it("rejects unknown ids unless already stored", () => {
    const p = product({ categoryIds: ["zz"], subcategoryIds: ["s1"] });
    expect(checkProductTaxonomy(p, categories).error).toMatch(/Unknown category/);
    expect(checkProductTaxonomy(p, categories, { categoryIds: ["zz"] }).error).toBeUndefined();
  });
});
