import { compareBoostDesc } from "@/lib/shop/boost";
import { productCategoryIds, productSubcategoryIds } from "@/lib/shop/product-taxonomy";
import { resolveRelatedProducts } from "@/lib/shop/related-products";
import type { CurrencyCode, ShopProduct } from "@/lib/shop/types";

export const CART_RELATED_LIMIT = 8;
const MANUAL_WEIGHT = 3;
const AUTO_WEIGHT = 1;
/** Category/subcategory fill (from the whole quote) weighs less than a direct relation. */
const FILL_WEIGHT = 0.1;

/**
 * Related products for the whole quote: each quoted item votes for its own
 * related list (hand-picked > automatic), a category/subcategory pool built from
 * all quoted items fills the rest. Items already quoted are excluded.
 * Rank: score desc, boost desc, id.
 */
export function rankCartRelated(
  quoted: ShopProduct[],
  catalog: ShopProduct[],
  options: { countryCode?: string | null; currency?: CurrencyCode | null; limit?: number } = {}
): ShopProduct[] {
  const limit = options.limit ?? CART_RELATED_LIMIT;
  if (quoted.length === 0 || limit <= 0) return [];
  const inQuote = new Set(quoted.map((p) => p.id));
  const resolveOpts = { limit: 100, countryCode: options.countryCode, currency: options.currency };

  const score = new Map<string, number>();
  const byId = new Map<string, ShopProduct>();
  const vote = (product: ShopProduct, weight: number) => {
    if (inQuote.has(product.id)) return;
    byId.set(product.id, product);
    score.set(product.id, (score.get(product.id) ?? 0) + weight);
  };

  for (const item of quoted) {
    for (const entry of resolveRelatedProducts(item, catalog, resolveOpts)) {
      vote(entry.product, entry.source === "manual" ? MANUAL_WEIGHT : AUTO_WEIGHT);
    }
  }

  const categoryIds = [...new Set(quoted.flatMap(productCategoryIds))];
  const subcategoryIds = [...new Set(quoted.flatMap(productSubcategoryIds))];
  if (categoryIds.length > 0 || subcategoryIds.length > 0) {
    const pool = resolveRelatedProducts(
      { id: "__quote__", relatedProductIds: [], relatedFilters: { mode: "custom", categoryIds, subcategoryIds } },
      catalog,
      resolveOpts
    );
    for (const entry of pool) {
      const sub = productSubcategoryIds(entry.product).some((id) => subcategoryIds.includes(id));
      vote(entry.product, FILL_WEIGHT * (sub ? 2 : 1));
    }
  }

  return [...byId.values()]
    .sort(
      (a, b) =>
        (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) ||
        compareBoostDesc(a, b) ||
        a.id.localeCompare(b.id)
    )
    .slice(0, limit);
}
