import { compareBoostDesc } from "@/lib/shop/boost";
import { resolveCatalogPrice } from "@/lib/shop/color-variants";
import {
  normalizeRelatedFilters,
  productCategoryIds,
  productSubcategoryIds,
} from "@/lib/shop/product-taxonomy";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import type { CurrencyCode, RelatedFilters, ShopProduct } from "@/lib/shop/types";

/** Hard cap for hand-picked related SKUs per product (admin + API). */
export const MAX_MANUAL_RELATED_PRODUCTS = 24;
/** Default number of items shown in the storefront carousel. */
export const DEFAULT_RELATED_LIMIT = 12;

export type RelatedSource = "manual" | "auto";

export interface RelatedProductEntry {
  product: ShopProduct;
  source: RelatedSource;
}

export interface ResolveRelatedOptions {
  /** Total items (manual + automatic). Default 12. */
  limit?: number;
  /** When set, only products enabled for this country are considered. */
  countryCode?: string | null;
  /** Used to rank priced products before quote / unpriced ones. Default USD. */
  currency?: CurrencyCode | null;
}

type ProductLike = { status?: unknown; deletedAt?: unknown };

function isPublished(product: ShopProduct): boolean {
  const row = product as unknown as ProductLike;
  // ShopProduct carries CMS fields on the client; a plain ShopProduct (no status) is treated as published.
  if (row.deletedAt) return false;
  return row.status === undefined || row.status === "published";
}

function enabledInCountry(product: ShopProduct, countryCode: string | null | undefined): boolean {
  if (!countryCode) return true;
  const map = product.enabledCountries ?? product.availability ?? {};
  return Boolean(map[countryCode]);
}

/** 0 = priced, 1 = stock without price, 2 = on demand (quote). */
function priceRank(product: ShopProduct, currency: CurrencyCode): number {
  if (getEffectiveSaleMode(product) === "quote") return 2;
  return resolveCatalogPrice(product, currency) > 0 ? 0 : 1;
}

/** Built-in filter groups map to dedicated product fields; custom groups use `customFilters`. */
export function productFilterOptionIds(product: ShopProduct, groupId: string): string[] {
  switch (groupId) {
    case "applications":
      return product.application ?? [];
    case "cultures":
      return product.cultures ?? [];
    case "certifications":
      return product.certifications ?? [];
    case "countriesOfOrigin":
      return product.countryOfOrigin ? [product.countryOfOrigin] : [];
    default:
      return product.customFilters?.[groupId] ?? [];
  }
}

/**
 * Custom mode: the candidate must sit in at least one chosen category or
 * subcategory (when any is chosen) and carry at least one option from every
 * chosen filter group (same AND-across-groups rule as the shop filter).
 * Returns the number of matched criteria (0 = not a match) for ranking.
 */
export function matchesCustomRelatedFilters(
  candidate: ShopProduct,
  filters: RelatedFilters
): number {
  const categoryIds = filters.categoryIds ?? [];
  const subcategoryIds = filters.subcategoryIds ?? [];
  const groups = Object.entries(filters.filterOptionIds ?? {}).filter(
    ([, ids]) => ids.length > 0
  );
  if (categoryIds.length === 0 && subcategoryIds.length === 0 && groups.length === 0) return 0;

  let score = 0;
  if (categoryIds.length > 0 || subcategoryIds.length > 0) {
    const inSub = productSubcategoryIds(candidate).some((id) => subcategoryIds.includes(id));
    const inCat = productCategoryIds(candidate).some((id) => categoryIds.includes(id));
    if (!inSub && !inCat) return 0;
    score += inSub ? 2 : 1;
  }
  for (const [groupId, ids] of groups) {
    const own = productFilterOptionIds(candidate, groupId);
    if (!ids.some((id) => own.includes(id))) return 0;
    score += 1;
  }
  return score;
}

/** Smaller = better. Automatic candidates with tier 0 are kept; Infinity = not a match. */
function autoTier(product: ShopProduct, candidate: ShopProduct, filters: RelatedFilters): number {
  if (filters.mode === "off") return Number.POSITIVE_INFINITY;
  if (filters.mode === "custom") {
    const score = matchesCustomRelatedFilters(candidate, filters);
    return score > 0 ? -score : Number.POSITIVE_INFINITY;
  }
  const subs = productSubcategoryIds(product);
  const cats = productCategoryIds(product);
  if (productSubcategoryIds(candidate).some((id) => subs.includes(id))) return 0;
  if (productCategoryIds(candidate).some((id) => cats.includes(id))) return 1;
  return Number.POSITIVE_INFINITY;
}

/**
 * Hand-picked SKUs first (in the saved order), then automatic suggestions per
 * `relatedFilters` until `limit` is reached. Only published products enabled
 * for the country are returned, never the product itself, never twice.
 * Automatic ranking: tier (same subcategory, then same category / custom match
 * strength), boost desc, priced before unpriced before on-demand, then id.
 */
export function resolveRelatedProducts(
  product: Pick<ShopProduct, "id" | "relatedProductIds" | "relatedFilters"> &
    Partial<ShopProduct>,
  allProducts: ShopProduct[],
  options: ResolveRelatedOptions = {}
): RelatedProductEntry[] {
  const limit = Math.max(0, options.limit ?? DEFAULT_RELATED_LIMIT);
  if (limit === 0) return [];
  const currency = options.currency ?? "USD";

  const eligible = new Map<string, ShopProduct>();
  for (const candidate of allProducts) {
    if (candidate.id === product.id) continue;
    if (!isPublished(candidate)) continue;
    if (!enabledInCountry(candidate, options.countryCode)) continue;
    if (!eligible.has(candidate.id)) eligible.set(candidate.id, candidate);
  }

  const result: RelatedProductEntry[] = [];
  const used = new Set<string>();

  for (const id of product.relatedProductIds ?? []) {
    if (result.length >= limit) break;
    const found = eligible.get(id);
    if (!found || used.has(id)) continue;
    used.add(id);
    result.push({ product: found, source: "manual" });
  }

  if (result.length >= limit) return result;

  const filters = normalizeRelatedFilters(product.relatedFilters) ?? { mode: "auto" };
  if (filters.mode === "off") return result;

  const self = product as ShopProduct;
  const ranked = Array.from(eligible.values())
    .filter((candidate) => !used.has(candidate.id))
    .map((candidate) => ({ candidate, tier: autoTier(self, candidate, filters) }))
    .filter((entry) => Number.isFinite(entry.tier))
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        compareBoostDesc(a.candidate, b.candidate) ||
        priceRank(a.candidate, currency) - priceRank(b.candidate, currency) ||
        a.candidate.id.localeCompare(b.candidate.id)
    );

  for (const { candidate } of ranked) {
    if (result.length >= limit) break;
    result.push({ product: candidate, source: "auto" });
  }
  return result;
}

/** Convenience: products only. */
export function resolveRelatedProductList(
  product: Parameters<typeof resolveRelatedProducts>[0],
  allProducts: ShopProduct[],
  options?: ResolveRelatedOptions
): ShopProduct[] {
  return resolveRelatedProducts(product, allProducts, options).map((entry) => entry.product);
}

/** Trims, dedupes, drops blanks and the product itself (the cap is enforced by the API check). */
export function normalizeRelatedProductIds(ids: unknown, selfId: string): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const id = raw.trim();
    if (!id || id === selfId || out.includes(id)) continue;
    out.push(id);
  }
  return out;
}
