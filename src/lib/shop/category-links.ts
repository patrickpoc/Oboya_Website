import { categoryRoutePath } from "@/lib/shop/category-routes";

/** Listing URL for a category (and optionally one subcategory): the indexable route. */
export const categoryHref = categoryRoutePath;

/** Listing URL for a free-text search. */
export function searchHref(query: string): string {
  return `/shop?${new URLSearchParams({ q: query.trim() }).toString()}`;
}
