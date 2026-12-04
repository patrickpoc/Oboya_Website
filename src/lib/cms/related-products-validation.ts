import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { normalizeRelatedFilters } from "@/lib/shop/product-taxonomy";
import {
  MAX_MANUAL_RELATED_PRODUCTS,
  normalizeRelatedProductIds,
} from "@/lib/shop/related-products";

/**
 * Normalizes `relatedProductIds` (trim, dedupe, never self) and
 * `relatedFilters`, then checks the cap and that every id exists. Ids already
 * stored on the previous version are tolerated so stale references still save.
 * `knownIds` may be omitted when the list is empty (no lookup needed).
 */
export function checkRelatedProducts<T extends CmsProduct>(
  product: T,
  knownIds: Set<string> | null,
  previous?: Partial<CmsProduct> | null
): { product: T; error?: string } {
  const relatedProductIds = normalizeRelatedProductIds(product.relatedProductIds, product.id);
  const normalized: T = {
    ...product,
    relatedProductIds,
    relatedFilters: normalizeRelatedFilters(product.relatedFilters),
  };
  if (relatedProductIds.length > MAX_MANUAL_RELATED_PRODUCTS) {
    return {
      product: normalized,
      error: `At most ${MAX_MANUAL_RELATED_PRODUCTS} related products can be chosen by hand.`,
    };
  }
  if (relatedProductIds.length === 0) return { product: normalized };
  if (!knownIds) return { product: normalized };
  const tolerated = new Set(previous?.relatedProductIds ?? []);
  const unknown = relatedProductIds.find((id) => !knownIds.has(id) && !tolerated.has(id));
  if (unknown) {
    return { product: normalized, error: `Unknown related product "${unknown.length > 40 ? `${unknown.slice(0, 40)}…` : unknown}".` };
  }
  return { product: normalized };
}
