import { describe, expect, it } from "vitest";
import { mergeBestSellers } from "@/lib/shop/best-sellers";
import type { ShopProduct } from "@/lib/shop/types";

function product(id: string, extra: Partial<ShopProduct> & { status?: string; deletedAt?: string } = {}) {
  return { id, tags: [], images: [], categoryIds: [], ...extra } as unknown as ShopProduct;
}

describe("mergeBestSellers", () => {
  const products = [
    product("plain"),
    product("boost-10", { boost: 10 }),
    product("boost-50", { boost: 50 }),
    product("draft", { boost: 90, status: "draft" }),
    product("deleted", { boost: 95, deletedAt: "2026-01-01" }),
    product("popular-a"),
    product("popular-b", { status: "published" }),
  ];

  it("puts boosted products first (desc), then popular ids in server order, no repeats", () => {
    const ids = mergeBestSellers(products, ["popular-b", "boost-10", "missing", "popular-a"]).map((p) => p.id);
    expect(ids).toEqual(["boost-50", "boost-10", "popular-b", "popular-a"]);
  });

  it("drops unpublished products and respects the limit", () => {
    const ids = mergeBestSellers(products, ["draft", "deleted", "popular-a"], 3).map((p) => p.id);
    expect(ids).toEqual(["boost-50", "boost-10", "popular-a"]);
    expect(mergeBestSellers(products, ["popular-a"], 0)).toEqual([]);
  });
});
