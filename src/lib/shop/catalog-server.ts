import "server-only";
import { readProducts } from "@/lib/cms/readers";
import { readMarketplaceFilters } from "@/lib/cms/server/marketplace-config.server";
import { toPublicProduct } from "@/lib/cms/server/public-product";
import { filterProducts, sortProducts } from "@/lib/shop/filters";
import { PRODUCTS_PAGE_SIZE } from "@/lib/shop/catalog";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { EMPTY_SHOP_FILTERS, type ShopCategory } from "@/lib/shop/types";

/** Public (price-safe) catalog for server-rendered listings. Reads are tag-cached. */
export async function readShopSeoCatalog(): Promise<{
  products: CmsProduct[];
  categories: ShopCategory[];
}> {
  const [products, filters] = await Promise.all([readProducts({ source: "shop-seo" }), readMarketplaceFilters()]);
  return {
    products: (products as CmsProduct[]).map(toPublicProduct) as CmsProduct[],
    categories: filters.categories,
  };
}

/** One crawlable listing page: relevance-sorted, optionally narrowed to a category/subcategory. */
export function paginateListing(
  products: CmsProduct[],
  opts: { categoryId?: string; subcategoryId?: string; page: number }
) {
  const matched = matchListing(products, opts);
  const totalPages = Math.max(1, Math.ceil(matched.length / PRODUCTS_PAGE_SIZE));
  const page = Math.min(Math.max(1, opts.page), totalPages);
  return {
    items: matched.slice((page - 1) * PRODUCTS_PAGE_SIZE, page * PRODUCTS_PAGE_SIZE),
    total: matched.length,
    page,
    totalPages,
  };
}

/** Products matching a category/subcategory listing (relevance order). */
function matchListing(products: CmsProduct[], opts: { categoryId?: string; subcategoryId?: string }) {
  return sortProducts(
    filterProducts(products, {
      countryCode: null,
      currency: null,
      search: "",
      filters: {
        ...EMPTY_SHOP_FILTERS,
        categoryId: opts.categoryId ?? null,
        subcategoryIds: opts.subcategoryId ? [opts.subcategoryId] : [],
      },
    }),
    "relevance",
    null
  ) as CmsProduct[];
}

/** Number of listing pages for a category/subcategory (1 when empty). */
export function listingTotalPages(
  products: CmsProduct[],
  opts: { categoryId?: string; subcategoryId?: string } = {}
): number {
  return Math.max(1, Math.ceil(matchListing(products, opts).length / PRODUCTS_PAGE_SIZE));
}

/** Strict `/page/<n>` segment value; null when not a plain integer. */
export function parsePageSegment(value: string | undefined): number | null {
  return value !== undefined && /^\d{1,6}$/.test(value) ? Number(value) : null;
}

export function parsePageParam(value: string | string[] | undefined): number {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 1 ? n : 1;
}
