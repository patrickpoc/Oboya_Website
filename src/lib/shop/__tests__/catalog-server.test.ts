import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cms/readers", () => ({ readProducts: vi.fn() }));
vi.mock("@/lib/cms/server/marketplace-config.server", () => ({ readMarketplaceFilters: vi.fn() }));
vi.mock("@/lib/cms/server/public-product", () => ({ toPublicProduct: (p: unknown) => p }));

import {
  listingTotalPages,
  paginateListing,
  parsePageParam,
  parsePageSegment,
} from "@/lib/shop/catalog-server";
import { PRODUCTS_PAGE_SIZE } from "@/lib/shop/catalog";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";

function make(n: number, categoryId: string, start = 0): CmsProduct[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${start + i}`,
    sku: `P${start + i}`,
    categoryId,
    subcategoryId: "",
    categoryIds: [],
    subcategoryIds: [],
    tags: [],
    images: [],
    prices: {},
    availability: {},
    enabledCountries: {},
    specs: [],
    name: `P${start + i}`,
  })) as unknown as CmsProduct[];
}

describe("paginateListing", () => {
  const products = [...make(PRODUCTS_PAGE_SIZE + 3, "a"), ...make(2, "b", 100)];

  it("paginates and clamps the page", () => {
    const all = paginateListing(products, { page: 2 });
    expect(all.totalPages).toBe(2);
    expect(all.items).toHaveLength(products.length - PRODUCTS_PAGE_SIZE);
    expect(paginateListing(products, { page: 99 }).page).toBe(2);
    expect(paginateListing(products, { page: -3 }).page).toBe(1);
  });

  it("narrows by category and reports empty listings", () => {
    expect(paginateListing(products, { categoryId: "b", page: 1 }).total).toBe(2);
    const none = paginateListing(products, { categoryId: "zzz", page: 1 });
    expect(none.total).toBe(0);
    expect(none.totalPages).toBe(1);
    expect(listingTotalPages(products, { categoryId: "a" })).toBe(2);
  });
});

describe("page parsing", () => {
  it("parsePageParam", () => {
    expect(parsePageParam("3")).toBe(3);
    expect(parsePageParam(["4", "5"])).toBe(4);
    expect(parsePageParam("1")).toBe(1);
    expect(parsePageParam("abc")).toBe(1);
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam("2.5")).toBe(1);
  });
  it("parsePageSegment is strict", () => {
    expect(parsePageSegment("2")).toBe(2);
    expect(parsePageSegment("2x")).toBeNull();
    expect(parsePageSegment("-1")).toBeNull();
    expect(parsePageSegment(undefined)).toBeNull();
  });
});
