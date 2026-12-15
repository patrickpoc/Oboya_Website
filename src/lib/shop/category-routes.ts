import { entityPublicKey, resolveEntityId } from "@/lib/shop/filter-groups";
import type { ShopCategory } from "@/lib/shop/types";

type Sub = ShopCategory["subcategories"][number];
type Linkable = Pick<ShopCategory, "id" | "name" | "nameI18n" | "slug">;

/** Indexable listing path for a category (and optionally one subcategory), without locale. */
export function categoryRoutePath(category: Linkable, subcategory?: Linkable): string {
  const base = `/shop/c/${encodeURIComponent(entityPublicKey(category))}`;
  return subcategory ? `${base}/${encodeURIComponent(entityPublicKey(subcategory))}` : base;
}

/** Exact public-key match (the canonical slug); anything else is a 404. */
export function resolveCategoryRoute(
  categories: ShopCategory[],
  categoryKey: string,
  subKey?: string
): { category: ShopCategory; subcategory?: Sub } | null {
  const category = categories.find((c) => entityPublicKey(c) === categoryKey);
  if (!category) return null;
  if (!subKey) return { category };
  const subcategory = category.subcategories.find((s) => entityPublicKey(s) === subKey);
  return subcategory ? { category, subcategory } : null;
}

/** Legacy `?category=` / `?subcategory=` values (id, slug or alias) mapped to a route target. */
export function resolveLegacyCategoryQuery(
  categories: ShopCategory[],
  category: string,
  subcategory?: string
): { category: ShopCategory; subcategory?: Sub } | null {
  const catId = resolveEntityId(category, categories);
  const cat = categories.find((c) => c.id === catId);
  if (!cat) return null;
  if (!subcategory) return { category: cat };
  const subId = resolveEntityId(subcategory, cat.subcategories);
  const sub = cat.subcategories.find((s) => s.id === subId);
  return sub ? { category: cat, subcategory: sub } : { category: cat };
}

/** Path of page `page` of a listing (page 1 is the base path). */
export function pagePath(basePath: string, page: number): string {
  return page > 1 ? `${basePath === "/" ? "" : basePath}/page/${page}` : basePath;
}

/** Decodes a URL segment; null when malformed (callers answer 404). */
export function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** Category/subcategory keys encoded in a listing pathname (any locale prefix, optional /page/N), if any. */
export function parseCategoryRoutePath(
  pathname: string
): { category: string; subcategory?: string } | null {
  const match = /\/shop\/c\/([^/]+)(?:\/([^/]+))?(?:\/page\/\d+)?\/?$/.exec(pathname);
  if (!match) return null;
  const category = safeDecode(match[1]);
  const subcategory = match[2] ? safeDecode(match[2]) : undefined;
  if (category === null || subcategory === null) return null;
  return { category, subcategory: subcategory ?? undefined };
}
