import { compareBoostDesc } from "@/lib/shop/boost";
import { productCategoryIds, productInCategory } from "@/lib/shop/product-taxonomy";
import type { ShopCategory, ShopProduct } from "@/lib/shop/types";

/** Categories have no image field: the cover is the best-boosted product image in it. */
export function categoryCoverImage(
  categoryId: string,
  products: ShopProduct[]
): string | null {
  const candidates = products
    .filter((product) => productInCategory(product, categoryId))
    .sort((a, b) => compareBoostDesc(a, b) || a.id.localeCompare(b.id));
  for (const product of candidates) {
    const image = (product.images ?? []).find((src) => typeof src === "string" && src.trim());
    if (image) return image;
  }
  return null;
}

/** Number of published products per category id. */
export function countProductsByCategory(products: ShopProduct[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const product of products) {
    for (const id of productCategoryIds(product)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** Categories that have at least one product, in catalog order. */
export function categoriesWithProducts(
  categories: ShopCategory[],
  products: ShopProduct[]
): ShopCategory[] {
  const counts = countProductsByCategory(products);
  return categories.filter((category) => (counts.get(category.id) ?? 0) > 0);
}

/**
 * Category ids ranked by how many of the given (recently viewed) products sit
 * in them, most frequent first; ties keep first-seen order.
 */
export function rankCategoriesByProducts(products: ShopProduct[]): string[] {
  const counts = new Map<string, number>();
  for (const product of products) {
    for (const id of productCategoryIds(product)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
