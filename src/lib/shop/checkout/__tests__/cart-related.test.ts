import { describe, expect, it } from "vitest";
import { rankCartRelated } from "@/lib/shop/checkout/cart-related";
import type { ShopProduct } from "@/lib/shop/types";

function p(id: string, o: Partial<ShopProduct> = {}): ShopProduct {
  return {
    id,
    sku: id,
    moq: 1,
    categoryId: "c1",
    subcategoryId: "s1",
    categoryIds: ["c1"],
    subcategoryIds: ["s1"],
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
    ...o,
  } as ShopProduct;
}
const other = { categoryId: "c2", subcategoryId: "s2", categoryIds: ["c2"], subcategoryIds: ["s2"] };
const ids = (l: ShopProduct[]) => l.map((x) => x.id);

describe("rankCartRelated", () => {
  it("excludes quoted items and returns nothing for an empty quote", () => {
    const a = p("a");
    expect(rankCartRelated([], [a, p("b")])).toEqual([]);
    expect(ids(rankCartRelated([a], [a, p("b")], { countryCode: "BR" }))).toEqual(["b"]);
  });

  it("ranks products related to more quoted items first, manual above automatic", () => {
    const a = p("a", { ...other, relatedProductIds: ["m"] });
    const b = p("b", { ...other, categoryId: "c3", categoryIds: ["c3"], subcategoryId: "s3", subcategoryIds: ["s3"], relatedProductIds: ["m", "n"] });
    const m = p("m", { categoryId: "c9", categoryIds: ["c9"], subcategoryId: "s9", subcategoryIds: ["s9"] });
    const n = p("n", { categoryId: "c9", categoryIds: ["c9"], subcategoryId: "s9", subcategoryIds: ["s9"] });
    const auto = p("auto", other);
    expect(ids(rankCartRelated([a, b], [a, b, m, n, auto], { countryCode: "BR" })).slice(0, 3)).toEqual(["m", "n", "auto"]);
  });

  it("fills from categories of all quoted items, boost breaks ties, respects country and cap", () => {
    const a = p("a", { relatedFilters: { mode: "off" } });
    const catOnly = p("cat", { subcategoryId: "zz", subcategoryIds: ["zz"] });
    const boosted = p("boosted", { boost: 40 });
    const plain = p("plain");
    const elsewhere = p("elsewhere", { enabledCountries: { US: true }, availability: { US: true } });
    const out = rankCartRelated([a], [a, catOnly, plain, boosted, elsewhere], { countryCode: "BR" });
    expect(ids(out)).toEqual(["boosted", "plain", "cat"]);
    const many = Array.from({ length: 20 }, (_, i) => p(`x${String(i).padStart(2, "0")}`));
    expect(rankCartRelated([a], [a, ...many], { countryCode: "BR" })).toHaveLength(8);
  });

  it("returns nothing when nothing relates", () => {
    const a = p("a");
    expect(rankCartRelated([a], [a, p("z", other)], { countryCode: "BR" })).toEqual([]);
  });
});
