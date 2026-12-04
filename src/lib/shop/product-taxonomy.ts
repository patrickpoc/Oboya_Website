import type { RelatedFilters, ShopProduct } from "@/lib/shop/types";

type TaxonomyFields = Pick<
  ShopProduct,
  "categoryId" | "subcategoryId" | "categoryIds" | "subcategoryIds"
>;

function ids(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === "string" && id.trim() !== "").map((id) => id.trim())
    : [];
}

/** Primary first, deduped; empty primary is ignored. */
function merge(primary: unknown, list: unknown): string[] {
  const head = typeof primary === "string" ? primary.trim() : "";
  const all = head ? [head, ...ids(list)] : ids(list);
  return Array.from(new Set(all));
}

/**
 * Keeps the primary fields and the lists in sync. The list order wins when it
 * is set (primary = list[0]); a primary that is absent from the list is added
 * at the front. Legacy products with only the single fields get one-item lists.
 */
export function normalizeTaxonomy<T extends Partial<TaxonomyFields>>(
  product: T
): T & TaxonomyFields {
  const catList = ids(product.categoryIds);
  const subList = ids(product.subcategoryIds);
  const withMissingPrimary = (primary: unknown, list: string[]) =>
    list.length > 0 && typeof primary === "string" && primary.trim() && !list.includes(primary.trim())
      ? merge(primary, list)
      : Array.from(new Set(list));
  const categoryIds = catList.length > 0 ? withMissingPrimary(product.categoryId, catList) : merge(product.categoryId, []);
  const subcategoryIds =
    subList.length > 0 ? withMissingPrimary(product.subcategoryId, subList) : merge(product.subcategoryId, []);
  return {
    ...product,
    categoryIds,
    subcategoryIds,
    categoryId: categoryIds[0] ?? "",
    subcategoryId: subcategoryIds[0] ?? "",
  };
}

/** Makes `primary` the first entry of `list` (added when missing). */
export function withPrimaryFirst(list: string[], primary: string): string[] {
  return merge(primary, list);
}

export function productCategoryIds(product: Partial<TaxonomyFields>): string[] {
  return normalizeTaxonomy(product).categoryIds;
}

export function productSubcategoryIds(product: Partial<TaxonomyFields>): string[] {
  return normalizeTaxonomy(product).subcategoryIds;
}

export function productInCategory(product: Partial<TaxonomyFields>, categoryId: string): boolean {
  return productCategoryIds(product).includes(categoryId);
}

export function productInSubcategory(product: Partial<TaxonomyFields>, subcategoryId: string): boolean {
  return productSubcategoryIds(product).includes(subcategoryId);
}

/** Untrusted JSON -> RelatedFilters; null (or anything invalid) = automatic. */
export function normalizeRelatedFilters(value: unknown): RelatedFilters | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (row.mode !== "auto" && row.mode !== "custom" && row.mode !== "off") return null;
  const result: RelatedFilters = { mode: row.mode };
  if (row.mode !== "custom") return result;
  result.categoryIds = ids(row.categoryIds);
  result.subcategoryIds = ids(row.subcategoryIds);
  const options: Record<string, string[]> = {};
  if (row.filterOptionIds && typeof row.filterOptionIds === "object" && !Array.isArray(row.filterOptionIds)) {
    for (const [group, list] of Object.entries(row.filterOptionIds as Record<string, unknown>)) {
      const cleaned = ids(list);
      if (cleaned.length > 0) options[group] = cleaned;
    }
  }
  result.filterOptionIds = options;
  return result;
}
