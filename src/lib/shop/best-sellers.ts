import { compareBoostDesc, normalizeBoost } from "@/lib/shop/boost";
import type { ShopProduct } from "@/lib/shop/types";

export const DEFAULT_BEST_SELLERS_LIMIT = 12;

type ProductLike = { status?: unknown; deletedAt?: unknown };

function isPublished(product: ShopProduct): boolean {
  const row = product as unknown as ProductLike;
  if (row.deletedAt) return false;
  return row.status === undefined || row.status === "published";
}

/**
 * "Best sellers": products with a `boost` first (higher first, id as tie
 * break), then the most-quoted products of the last 90 days in the order the
 * server ranked them. Only published products, never twice, at most `limit`.
 */
export function mergeBestSellers(
  products: ShopProduct[],
  popularIds: readonly string[],
  limit = DEFAULT_BEST_SELLERS_LIMIT
): ShopProduct[] {
  if (limit <= 0) return [];
  const published = products.filter(isPublished);
  const byId = new Map(published.map((product) => [product.id, product]));
  const result: ShopProduct[] = [];
  const used = new Set<string>();

  const boosted = published
    .filter((product) => normalizeBoost(product.boost) > 0)
    .sort((a, b) => compareBoostDesc(a, b) || a.id.localeCompare(b.id));
  for (const product of boosted) {
    if (result.length >= limit) return result;
    if (used.has(product.id)) continue;
    used.add(product.id);
    result.push(product);
  }

  for (const id of popularIds) {
    if (result.length >= limit) break;
    const product = byId.get(id);
    if (!product || used.has(id)) continue;
    used.add(id);
    result.push(product);
  }
  return result;
}

/** Ids a card may label "Best seller": the merged list above. */
export function bestSellerIdSet(
  products: ShopProduct[],
  popularIds: readonly string[],
  limit = DEFAULT_BEST_SELLERS_LIMIT
): Set<string> {
  return new Set(mergeBestSellers(products, popularIds, limit).map((product) => product.id));
}
