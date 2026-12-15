import "server-only";

import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { checkProductTaxonomy, truncateId } from "@/lib/cms/product-taxonomy-validation";
import { checkRelatedProducts } from "@/lib/cms/related-products-validation";
import { validateLogistics } from "@/lib/shop/product-logistics";
import { validateProductVideos } from "@/lib/cms/product-videos-validation";
import { readMarketplaceFiltersStrict } from "@/lib/cms/server/marketplace-config.server";
import { readProductSkuIndex } from "@/lib/cms/server/products.server";

export const MAX_RELATED_FILTER_IDS = 50;
export const MAX_RELATED_FILTER_GROUPS = 20;
export const MAX_RELATED_FILTER_OPTIONS = 50;

export type ProductWriteCheck<T> = { product: T; error?: string; field?: string };

type FiltersDoc = Awaited<ReturnType<typeof readMarketplaceFiltersStrict>>;

function checkRelatedFilters(
  product: CmsProduct,
  filters: FiltersDoc,
  previous?: Partial<CmsProduct> | null
): string | null {
  const rf = product.relatedFilters;
  if (!rf || rf.mode !== "custom") return null;
  const old = previous?.relatedFilters;
  const lists: Array<[string, string[], Set<string>, string[]]> = [
    [
      "categories",
      rf.categoryIds ?? [],
      new Set(filters.categories.map((c) => c.id)),
      old?.categoryIds ?? [],
    ],
    [
      "subcategories",
      rf.subcategoryIds ?? [],
      new Set(filters.categories.flatMap((c) => c.subcategories.map((s) => s.id))),
      old?.subcategoryIds ?? [],
    ],
  ];
  for (const [label, ids, known, oldIds] of lists) {
    if (ids.length > MAX_RELATED_FILTER_IDS) return `Too many related ${label} (max ${MAX_RELATED_FILTER_IDS}).`;
    const bad = ids.find((id) => !known.has(id) && !oldIds.includes(id));
    if (bad) return `Unknown related ${label.slice(0, -3)}y "${truncateId(bad)}".`;
  }
  const groups = Object.entries(rf.filterOptionIds ?? {});
  if (groups.length > MAX_RELATED_FILTER_GROUPS) {
    return `Too many related filter groups (max ${MAX_RELATED_FILTER_GROUPS}).`;
  }
  const options = filters.filterOptions ?? {};
  for (const [group, ids] of groups) {
    if (ids.length > MAX_RELATED_FILTER_OPTIONS) {
      return `Too many options in a related filter group (max ${MAX_RELATED_FILTER_OPTIONS}).`;
    }
    const known = new Set((options[group] ?? []).map((o) => o.id));
    const oldIds = old?.filterOptionIds?.[group] ?? [];
    if (!(group in options) && oldIds.length === 0) {
      return `Unknown related filter group "${truncateId(group)}".`;
    }
    const bad = ids.find((id) => !known.has(id) && !oldIds.includes(id));
    if (bad) return `Unknown related filter option "${truncateId(bad)}".`;
  }
  return null;
}

/**
 * Single server-side check for every product write path (create, update, bulk,
 * approval submit and apply): taxonomy, related products, related filters and
 * videos. Returns the normalized product; `error` means reject (HTTP 400).
 */
export async function validateProductWrite<T extends CmsProduct>(
  product: T,
  previous?: Partial<CmsProduct> | null
): Promise<ProductWriteCheck<T>> {
  const filters = await readMarketplaceFiltersStrict();
  const taxonomy = checkProductTaxonomy(product, filters.categories, previous);
  if (taxonomy.error) return { product: taxonomy.product, error: taxonomy.error, field: "categoryIds" };
  const related = checkRelatedProducts(
    taxonomy.product,
    taxonomy.product.relatedProductIds?.length
      ? new Set(
          (await readProductSkuIndex({ asAdmin: true, source: "product write validation" })).map(
            (row) => row.id
          )
        )
      : null,
    previous
  );
  if (related.error) return { product: related.product, error: related.error, field: "relatedProductIds" };
  const filtersError = checkRelatedFilters(related.product, filters, previous);
  if (filtersError) return { product: related.product, error: filtersError, field: "relatedFilters" };
  const videosError = validateProductVideos(related.product.videos);
  if (videosError) return { product: related.product, error: videosError, field: "videos" };
  const logisticsError =
    validateLogistics(related.product.logistics) ??
    (Array.isArray(related.product.colorVariants) ? related.product.colorVariants : []).map((v) => validateLogistics(v?.logistics)).find(Boolean) ??
    null;
  if (logisticsError) return { product: related.product, error: logisticsError, field: "logistics" };
  return { product: related.product };
}

export class ProductValidationError extends Error {
  constructor(
    message: string,
    readonly field: string,
    readonly productId: string
  ) {
    super(message);
    this.name = "ProductValidationError";
  }
}

/** Throwing variant for batch/approval paths; callers map it to HTTP 400. */
export async function assertProductWriteValid<T extends CmsProduct>(
  product: T,
  previous?: Partial<CmsProduct> | null
): Promise<T> {
  const checked = await validateProductWrite(product, previous);
  if (checked.error) {
    throw new ProductValidationError(checked.error, checked.field ?? "product", truncateId(product.id ?? ""));
  }
  return checked.product;
}
