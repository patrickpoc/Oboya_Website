import { describe, expect, it } from "vitest";
import {
  normalizeRelatedFilters,
  normalizeTaxonomy,
  productInCategory,
  productInSubcategory,
  withPrimaryFirst,
} from "@/lib/shop/product-taxonomy";
import { normalizeColorVariants } from "@/lib/shop/color-variants";

describe("normalizeTaxonomy", () => {
  it("builds lists from legacy single fields", () => {
    const p = normalizeTaxonomy({ categoryId: "a", subcategoryId: "x" });
    expect(p.categoryIds).toEqual(["a"]);
    expect(p.subcategoryIds).toEqual(["x"]);
  });
  it("primary missing from the list moves to front, dedups, syncs", () => {
    const p = normalizeTaxonomy({ categoryId: "z", categoryIds: ["b", "a", "b", ""], subcategoryId: "" });
    expect(p.categoryIds).toEqual(["z", "b", "a"]);
    expect(p.categoryId).toBe("z");
    expect(p.subcategoryIds).toEqual([]);
    expect(p.subcategoryId).toBe("");
  });
  it("withPrimaryFirst moves or adds the primary", () => {
    expect(withPrimaryFirst(["a", "b"], "b")).toEqual(["b", "a"]);
    expect(withPrimaryFirst(["a"], "c")).toEqual(["c", "a"]);
  });
  it("membership helpers", () => {
    const p = { categoryId: "a", subcategoryId: "x", categoryIds: ["a", "b"], subcategoryIds: ["x"] };
    expect(productInCategory(p, "b")).toBe(true);
    expect(productInCategory(p, "c")).toBe(false);
    expect(productInSubcategory({ categoryId: "", subcategoryId: "x" }, "x")).toBe(true);
  });
});

describe("normalizeRelatedFilters", () => {
  it("null/invalid = automatic", () => {
    expect(normalizeRelatedFilters(null)).toBeNull();
    expect(normalizeRelatedFilters({ mode: "x" })).toBeNull();
  });
  it("keeps custom lists only for custom mode", () => {
    expect(normalizeRelatedFilters({ mode: "off", categoryIds: ["a"] })).toEqual({ mode: "off" });
    expect(
      normalizeRelatedFilters({ mode: "custom", categoryIds: ["a", 1], filterOptionIds: { g: ["o"], h: [] } })
    ).toEqual({ mode: "custom", categoryIds: ["a"], subcategoryIds: [], filterOptionIds: { g: ["o"] } });
  });
});

describe("swatch normalization", () => {
  it("limits label to 2 chars and ignores it for color swatches", () => {
    const [a, b] = normalizeColorVariants([
      { id: "a", sku: "A", swatchType: "label", swatchLabel: " GGX " },
      { id: "b", sku: "B", swatchLabel: "P" },
    ]);
    expect(a.swatchType).toBe("label");
    expect(a.swatchLabel).toBe("GG");
    expect(b.swatchType).toBeUndefined();
    expect(b).not.toHaveProperty("swatchLabel");
  });
});
