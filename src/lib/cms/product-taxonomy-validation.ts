import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { ShopCategory } from "@/lib/shop/types";

export const truncateId = (id: string) => (id.length > 40 ? `${id.slice(0, 40)}…` : id);

/**
 * Normalizes the product's taxonomy lists (primary = first) and checks every
 * id exists. Ids already stored on the product are tolerated so legacy
 * products with stale references still save.
 */
export function checkProductTaxonomy<T extends CmsProduct>(
  product: T,
  categories: ShopCategory[],
  previous?: Partial<CmsProduct> | null
): { product: T; error?: string } {
  const normalized = normalizeTaxonomy(product);
  const old = previous ? normalizeTaxonomy(previous) : null;
  // A category is always required, unless the stored product already had none.
  if (normalized.categoryIds.length === 0 && (!old || old.categoryIds.length > 0)) {
    return { product: normalized, error: "At least one category is required." };
  }
  // A subcategory is only required when publishing with changed taxonomy.
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
  const taxonomyChanged =
    !old ||
    !same(normalized.categoryIds, old.categoryIds) ||
    !same(normalized.subcategoryIds, old.subcategoryIds);
  if (normalized.status === "published" && taxonomyChanged && normalized.subcategoryIds.length === 0) {
    return { product: normalized, error: "Published products need at least one subcategory." };
  }
  const knownCategories = new Set(categories.map((c) => c.id));
  const knownSubcategories = new Set(categories.flatMap((c) => c.subcategories.map((s) => s.id)));
  const unknown = (ids: string[], known: Set<string>, oldIds: string[] = []) =>
    ids.find((id) => !known.has(id) && !oldIds.includes(id));
  const badCategory = unknown(normalized.categoryIds, knownCategories, old?.categoryIds);
  if (badCategory) return { product: normalized, error: `Unknown category "${truncateId(badCategory)}".` };
  const badSub = unknown(normalized.subcategoryIds, knownSubcategories, old?.subcategoryIds);
  if (badSub) return { product: normalized, error: `Unknown subcategory "${truncateId(badSub)}".` };
  return { product: normalized };
}
