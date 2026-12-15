import { describe, expect, it } from "vitest";
import {
  categoryRoutePath,
  pagePath,
  parseCategoryRoutePath,
  resolveCategoryRoute,
  resolveLegacyCategoryQuery,
  safeDecode,
} from "@/lib/shop/category-routes";
import { categoryHref } from "@/lib/shop/category-links";
import { shopAlternates } from "@/lib/shop/seo";
import type { ShopCategory } from "@/lib/shop/types";

const sub = { id: "sub_1", name: "Pots", slug: "pots" };
const cat = { id: "cat_1", name: "Garden Tools", slug: "garden-tools", subcategories: [sub] } as unknown as ShopCategory;

describe("category routes", () => {
  it("builds encoded paths and links through one helper", () => {
    expect(categoryRoutePath(cat)).toBe("/shop/c/garden-tools");
    expect(categoryRoutePath(cat, sub as never)).toBe("/shop/c/garden-tools/pots");
    expect(categoryHref(cat, sub as never)).toBe("/shop/c/garden-tools/pots");
  });

  it("resolves exact keys only; legacy resolves ids", () => {
    expect(resolveCategoryRoute([cat], "garden-tools", "pots")?.subcategory).toBe(sub);
    expect(resolveCategoryRoute([cat], "cat_1")).toBeNull();
    expect(resolveLegacyCategoryQuery([cat], "cat_1", "sub_1")?.subcategory).toBe(sub);
  });

  it("parses route paths incl. /page/N and rejects malformed encoding", () => {
    expect(parseCategoryRoutePath("/en/shop/c/a/b")).toEqual({ category: "a", subcategory: "b" });
    expect(parseCategoryRoutePath("/shop/c/a/page/2")).toEqual({ category: "a", subcategory: undefined });
    expect(parseCategoryRoutePath("/shop/c/a/b/page/3")).toEqual({ category: "a", subcategory: "b" });
    expect(parseCategoryRoutePath("/shop/c/%E0%A4%A")).toBeNull();
    expect(parseCategoryRoutePath("/shop")).toBeNull();
    expect(safeDecode("%E0%A4%A")).toBeNull();
    expect(safeDecode("a%20b")).toBe("a b");
  });

  it("pagePath and shopAlternates use the path form", () => {
    expect(pagePath("/shop", 1)).toBe("/shop");
    expect(pagePath("/shop/c/a", 3)).toBe("/shop/c/a/page/3");
    const alt = shopAlternates("es", "/shop", 2);
    expect(alt.canonical).toBe("/es/shop/page/2");
    expect(alt.languages["x-default"]).toBe("/en/shop/page/2");
    expect((alt.languages as Record<string, string>)["pt-BR"]).toBe("/pt-BR/shop/page/2");
    expect(shopAlternates("en", "/shop").canonical).toBe("/en/shop");
  });
});

describe("legacy degenerate slugs", () => {
  const fert = {
    id: "and",
    name: "Fertilizer & Bio Bacteria",
    nameI18n: { en: "Fertilizer & Bio Bacteria" },
    slug: "and",
    subcategories: [{ id: "option-2", name: "Bio Bacteria", slug: "option-2" }],
  } as unknown as ShopCategory;
  it("derives the slug from the name and still resolves the old key by id", () => {
    expect(categoryRoutePath(fert)).toBe("/shop/c/fertilizer-and-bio-bacteria");
    expect(categoryRoutePath(fert, fert.subcategories[0])).toContain("/bio-bacteria");
    expect(resolveCategoryRoute([fert], "and")).toBeNull();
    expect(resolveLegacyCategoryQuery([fert], "and", "option-2")?.subcategory?.id).toBe("option-2");
  });
});
