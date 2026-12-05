import { entityPublicKey } from "@/lib/shop/filter-groups";
import type { ShopCategory } from "@/lib/shop/types";

/** Listing URL for a category (and optionally one subcategory), using slugs when available. */
export function categoryHref(
  category: Pick<ShopCategory, "id" | "name" | "nameI18n" | "slug">,
  subcategory?: ShopCategory["subcategories"][number]
): string {
  const params = new URLSearchParams({ category: entityPublicKey(category) });
  if (subcategory) params.set("subcategory", entityPublicKey(subcategory));
  return `/shop?${params.toString()}`;
}

/** Listing URL for a free-text search. */
export function searchHref(query: string): string {
  return `/shop?${new URLSearchParams({ q: query.trim() }).toString()}`;
}
