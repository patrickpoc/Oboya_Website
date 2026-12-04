import { describe, expect, it } from "vitest";
import {
  matchesCustomRelatedFilters,
  normalizeRelatedProductIds,
  resolveRelatedProductList,
  resolveRelatedProducts,
} from "@/lib/shop/related-products";
import type { ShopProduct } from "@/lib/shop/types";

function product(overrides: Partial<ShopProduct> & { id: string }): ShopProduct {
  return {
    sku: overrides.id.toUpperCase(),
    moq: 1,
    categoryId: "pots",
    subcategoryId: "containers",
    categoryIds: ["pots"],
    subcategoryIds: ["containers"],
    images: [],
    imageColorIds: [],
    tags: [],
    availability: { BR: true },
    enabledCountries: { BR: true },
    prices: { USD: 10 },
    application: [],
    cultures: [],
    certifications: [],
    countryOfOrigin: "BR",
    stockStatus: "in_stock",
    stockQuantity: null,
    unlimitedStock: true,
    specs: [],
    documents: [],
    relatedProductIds: [],
    videos: [],
    relatedFilters: null,
    defaultColor: "",
    defaultColorName: { en: "" },
    colorVariants: [],
    ...overrides,
  };
}

type Cms = ShopProduct & { status?: string; deletedAt?: string | null };

function published(overrides: Partial<Cms> & { id: string }): ShopProduct {
  return { ...product(overrides), status: "published" } as ShopProduct;
}

const ids = (list: { product: ShopProduct }[]) => list.map((entry) => entry.product.id);

describe("resolveRelatedProducts", () => {
  const self = product({ id: "self", relatedProductIds: ["m2", "m1", "m2", "self", "ghost", "draft"] });
  const m1 = published({ id: "m1", categoryId: "other", categoryIds: ["other"], subcategoryId: "x", subcategoryIds: ["x"] });
  const m2 = published({ id: "m2", categoryId: "other", categoryIds: ["other"], subcategoryId: "y", subcategoryIds: ["y"] });
  const draft = { ...published({ id: "draft" }), status: "draft" } as ShopProduct;
  const trashed = { ...published({ id: "trashed" }), deletedAt: "2025-01-01" } as ShopProduct;
  const sameSub = published({ id: "same-sub", boost: 0 });
  const sameSubBoost = published({ id: "same-sub-boost", boost: 50 });
  const sameSubQuote = published({ id: "same-sub-quote", saleMode: "quote", prices: {} });
  const sameSubNoPrice = published({ id: "same-sub-noprice", prices: {} });
  const sameCat = published({ id: "same-cat", subcategoryIds: ["trays"], subcategoryId: "trays" });
  const unrelated = published({ id: "unrelated", categoryId: "other", categoryIds: ["other"], subcategoryId: "z", subcategoryIds: ["z"] });
  const all = [unrelated, sameCat, sameSubQuote, sameSubNoPrice, sameSub, sameSubBoost, trashed, draft, m1, m2, self];

  it("puts manual ids first in saved order, skipping self, duplicates, drafts and unknown ids", () => {
    const result = resolveRelatedProducts(self, all);
    expect(ids(result).slice(0, 2)).toEqual(["m2", "m1"]);
    expect(result[0].source).toBe("manual");
    expect(result[1].source).toBe("manual");
    expect(ids(result)).not.toContain("self");
    expect(ids(result)).not.toContain("draft");
    expect(ids(result)).not.toContain("trashed");
    expect(new Set(ids(result)).size).toBe(result.length);
  });

  it("fills with automatic items: same subcategory (boost, priced, unpriced, quote) then same category", () => {
    const result = resolveRelatedProducts(self, all);
    expect(ids(result)).toEqual([
      "m2",
      "m1",
      "same-sub-boost",
      "same-sub",
      "same-sub-noprice",
      "same-sub-quote",
      "same-cat",
    ]);
    expect(result.slice(2).every((entry) => entry.source === "auto")).toBe(true);
  });

  it("is deterministic regardless of input order", () => {
    const a = ids(resolveRelatedProducts(self, all));
    const b = ids(resolveRelatedProducts(self, [...all].reverse()));
    expect(a).toEqual(b);
  });

  it("respects the limit, manual before auto", () => {
    expect(ids(resolveRelatedProducts(self, all, { limit: 3 }))).toEqual(["m2", "m1", "same-sub-boost"]);
    expect(ids(resolveRelatedProducts(self, all, { limit: 1 }))).toEqual(["m2"]);
    expect(resolveRelatedProducts(self, all, { limit: 0 })).toEqual([]);
  });

  it("never lists a manual pick twice as automatic", () => {
    const p = product({ id: "self", relatedProductIds: ["same-sub"] });
    const result = ids(resolveRelatedProducts(p, all));
    expect(result.filter((id) => id === "same-sub")).toHaveLength(1);
    expect(result[0]).toBe("same-sub");
  });

  it("mode off returns only manual picks", () => {
    const p = product({ id: "self", relatedProductIds: ["m1"], relatedFilters: { mode: "off" } });
    expect(ids(resolveRelatedProducts(p, all))).toEqual(["m1"]);
    const none = product({ id: "self", relatedFilters: { mode: "off" } });
    expect(resolveRelatedProducts(none, all)).toEqual([]);
  });

  it("null / invalid relatedFilters behave as automatic", () => {
    const p = product({ id: "self", relatedFilters: { mode: "weird" } as never });
    expect(ids(resolveRelatedProducts(p, all))).toContain("same-sub");
  });

  it("custom mode uses chosen categories/subcategories, ignoring the product's own taxonomy", () => {
    const p = product({
      id: "self",
      relatedFilters: { mode: "custom", categoryIds: ["other"], subcategoryIds: [], filterOptionIds: {} },
    });
    expect(ids(resolveRelatedProducts(p, all)).sort()).toEqual(["m1", "m2", "unrelated"]);
  });

  it("custom mode ranks subcategory matches above category-only matches", () => {
    const p = product({
      id: "self",
      relatedFilters: { mode: "custom", categoryIds: ["other"], subcategoryIds: ["z"], filterOptionIds: {} },
    });
    expect(ids(resolveRelatedProducts(p, all))[0]).toBe("unrelated");
  });

  it("custom mode with filter options requires one option from every chosen group", () => {
    const flowers = published({ id: "flowers", cultures: ["flowers"], application: ["indoor"] });
    const veg = published({ id: "veg", cultures: ["vegetables"], application: ["indoor"] });
    const flowersOutdoor = published({ id: "flowers-outdoor", cultures: ["flowers"], application: ["outdoor"] });
    const p = product({
      id: "self",
      relatedFilters: {
        mode: "custom",
        filterOptionIds: { cultures: ["flowers"], applications: ["indoor"] },
      },
    });
    expect(ids(resolveRelatedProducts(p, [flowers, veg, flowersOutdoor]))).toEqual(["flowers"]);
  });

  it("custom mode supports custom filter groups and country of origin", () => {
    const a = published({ id: "a", customFilters: { material: ["plastic"] }, countryOfOrigin: "NL" });
    const b = published({ id: "b", customFilters: { material: ["clay"] }, countryOfOrigin: "NL" });
    const p = product({
      id: "self",
      relatedFilters: { mode: "custom", filterOptionIds: { material: ["plastic"], countriesOfOrigin: ["NL"] } },
    });
    expect(ids(resolveRelatedProducts(p, [a, b]))).toEqual(["a"]);
  });

  it("custom mode with nothing chosen yields no automatic items", () => {
    const p = product({ id: "self", relatedProductIds: ["m1"], relatedFilters: { mode: "custom" } });
    expect(ids(resolveRelatedProducts(p, all))).toEqual(["m1"]);
  });

  it("filters by country when given, for manual and automatic items", () => {
    const brOnly = published({ id: "br-only", enabledCountries: { BR: true } });
    const nlOnly = published({ id: "nl-only", enabledCountries: { NL: true } });
    const p = product({ id: "self", relatedProductIds: ["nl-only"] });
    expect(ids(resolveRelatedProducts(p, [brOnly, nlOnly], { countryCode: "BR" }))).toEqual(["br-only"]);
    expect(ids(resolveRelatedProducts(p, [brOnly, nlOnly], { countryCode: "NL" }))).toEqual(["nl-only"]);
    expect(ids(resolveRelatedProducts(p, [brOnly, nlOnly])).sort()).toEqual(["br-only", "nl-only"]);
  });

  it("ranks priced-in-currency products first", () => {
    const eur = published({ id: "eur", prices: { EUR: 5 } });
    const usd = published({ id: "usd", prices: { USD: 5 } });
    const p = product({ id: "self" });
    expect(ids(resolveRelatedProducts(p, [eur, usd], { currency: "EUR" }))).toEqual(["eur", "usd"]);
    expect(ids(resolveRelatedProducts(p, [eur, usd], { currency: "USD" }))).toEqual(["usd", "eur"]);
  });

  it("treats a plain ShopProduct without status as published", () => {
    const plain = product({ id: "plain" });
    expect(resolveRelatedProductList(product({ id: "self" }), [plain]).map((x) => x.id)).toEqual(["plain"]);
  });
});

describe("matchesCustomRelatedFilters", () => {
  it("returns 0 for an empty filter", () => {
    expect(matchesCustomRelatedFilters(product({ id: "a" }), { mode: "custom" })).toBe(0);
  });
  it("scores subcategory matches higher than category matches", () => {
    const candidate = product({ id: "a" });
    expect(
      matchesCustomRelatedFilters(candidate, { mode: "custom", categoryIds: ["pots"] })
    ).toBe(1);
    expect(
      matchesCustomRelatedFilters(candidate, { mode: "custom", subcategoryIds: ["containers"] })
    ).toBe(2);
  });
});

describe("normalizeRelatedProductIds", () => {
  it("trims, dedupes and removes blanks and self", () => {
    expect(normalizeRelatedProductIds([" a ", "a", "", "self", 3, "b"], "self")).toEqual(["a", "b"]);
    expect(normalizeRelatedProductIds(null, "self")).toEqual([]);
  });
});
