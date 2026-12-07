import type {
  CurrencyCode,
  ShopFilters,
  ShopProduct,
  SortOption,
} from "@/lib/shop/types";
import { resolveCatalogPrice } from "@/lib/shop/color-variants";
import { compareBoostDesc } from "@/lib/shop/boost";
import { isOfferProduct, visibleProductTags } from "@/lib/shop/product-flags";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import { productCategoryIds, productInCategory, productSubcategoryIds } from "@/lib/shop/product-taxonomy";

function matchesSearch(product: ShopProduct, query: string): boolean {
  if (!query.trim()) return true;
  const q = query.toLowerCase().trim();
  const idAsWords = product.id.replace(/-/g, " ").toLowerCase();
  const qAsId = q.replace(/\s+/g, "-");
  const localizedName = (
    product as ShopProduct & {
      name?: Partial<Record<"en" | "pt-BR" | "es" | "zh-CN", string>>;
    }
  ).name;
  const nameValues = localizedName
    ? Object.values(localizedName).filter(Boolean).map((value) => value.toLowerCase())
    : [];

  return (
    product.id.toLowerCase().includes(q) ||
    product.id.toLowerCase().includes(qAsId) ||
    idAsWords.includes(q) ||
    product.sku.toLowerCase().includes(q) ||
    (product.colorVariants ?? []).some((variant) =>
      (variant.sku || "").toLowerCase().includes(q)
    ) ||
    visibleProductTags(product.tags).some((tag) => tag.toLowerCase().includes(q)) ||
    productCategoryIds(product).some((id) => id.toLowerCase().includes(q)) ||
    nameValues.some((name) => name.includes(q))
  );
}

function matchesFilters(
  product: ShopProduct,
  filters: ShopFilters,
  currency: CurrencyCode | null
): boolean {
  if (filters.categoryId && !productInCategory(product, filters.categoryId)) {
    return false;
  }
  if (
    filters.subcategoryIds.length > 0 &&
    !productSubcategoryIds(product).some((id) => filters.subcategoryIds.includes(id))
  ) {
    return false;
  }
  if (
    filters.applications.length > 0 &&
    !filters.applications.some((id) => product.application.includes(id))
  ) {
    return false;
  }
  if (
    filters.cultures.length > 0 &&
    !filters.cultures.some((id) => product.cultures.includes(id))
  ) {
    return false;
  }
  if (
    filters.certifications.length > 0 &&
    !filters.certifications.some((id) => product.certifications.includes(id))
  ) {
    return false;
  }
  if (
    filters.countriesOfOrigin.length > 0 &&
    !filters.countriesOfOrigin.includes(product.countryOfOrigin)
  ) {
    return false;
  }
  for (const [groupId, selectedIds] of Object.entries(filters.customFilters ?? {})) {
    if (selectedIds.length === 0) continue;
    const productIds = product.customFilters?.[groupId] ?? [];
    if (!selectedIds.some((id) => productIds.includes(id))) {
      return false;
    }
  }
  if (filters.offer && !isOfferProduct(product)) return false;
  if (!matchesAvailability(product, filters.availability, currency)) return false;
  return true;
}

function matchesAvailability(
  product: ShopProduct,
  availability: ShopFilters["availability"],
  currency: CurrencyCode | null
): boolean {
  if (!availability) return true;
  const mode = getEffectiveSaleMode(product);
  if (availability === "quote") return mode === "quote";
  if (mode !== "stock") return false;
  return !currency || resolveCatalogPrice(product, currency) > 0;
}

function isVisibleByBusinessRules(
  product: ShopProduct,
  countryCode: string | null,
  currency: CurrencyCode | null
): boolean {
  if (!countryCode || !currency) return true;
  const enabledMap = product.enabledCountries ?? product.availability;
  if (!enabledMap[countryCode]) return false;
  if (getEffectiveSaleMode(product) === "quote") return true;
  return resolveCatalogPrice(product, currency) > 0;
}

/** 0 = price shown, 1 = no price in currency, 2 = quote / On Demand. */
function priceRank(product: ShopProduct, price: number): number {
  return getEffectiveSaleMode(product) === "quote" ? 2 : price > 0 ? 0 : 1;
}

function enabledCountryCount(product: ShopProduct): number {
  const map = product.enabledCountries ?? product.availability ?? {};
  return Object.values(map).filter(Boolean).length;
}

/** Relevance: boost desc, single-country before multi-country, price shown before quote/no price. Ties keep order. */
function compareRelevance(
  a: ShopProduct,
  b: ShopProduct,
  currency: CurrencyCode | null
): number {
  const aSingle = enabledCountryCount(a) === 1 ? 0 : 1;
  const bSingle = enabledCountryCount(b) === 1 ? 0 : 1;
  const aShown = priceRank(a, resolveCatalogPrice(a, currency ?? "USD")) === 0 ? 0 : 1;
  const bShown = priceRank(b, resolveCatalogPrice(b, currency ?? "USD")) === 0 ? 0 : 1;
  return compareBoostDesc(a, b) || aSingle - bSingle || aShown - bShown;
}

/** Priced products first (by direction), then products without a price in the currency, quote products last. */
function comparePrice(
  a: ShopProduct,
  b: ShopProduct,
  currency: CurrencyCode | null,
  direction: 1 | -1
): number {
  const aPrice = resolveCatalogPrice(a, currency ?? "USD");
  const bPrice = resolveCatalogPrice(b, currency ?? "USD");
  const aRank = priceRank(a, aPrice);
  const bRank = priceRank(b, bPrice);
  if (aRank !== bRank) return aRank - bRank;
  return aRank === 0 ? direction * (aPrice - bPrice) : 0;
}

function matchesPriceRange(
  product: ShopProduct,
  currency: CurrencyCode | null,
  priceMin: number | null,
  priceMax: number | null
): boolean {
  if (!currency || (priceMin === null && priceMax === null)) return true;
  if (getEffectiveSaleMode(product) === "quote") return false;
  const price = resolveCatalogPrice(product, currency);
  if (price <= 0) return false;
  if (priceMin !== null && price < priceMin) return false;
  if (priceMax !== null && price > priceMax) return false;
  return true;
}

export function filterProducts(
  products: ShopProduct[],
  options: {
    countryCode: string | null;
    currency: CurrencyCode | null;
    search: string;
    filters: ShopFilters;
  }
): ShopProduct[] {
  const { countryCode, currency, search, filters } = options;

  return products.filter((product) => {
    if (!isVisibleByBusinessRules(product, countryCode, currency)) return false;
    if (!matchesSearch(product, search)) return false;
    if (!matchesFilters(product, filters, currency)) return false;
    if (!matchesPriceRange(product, currency, filters.priceMin, filters.priceMax)) {
      return false;
    }
    return true;
  });
}

export function sortProducts(
  products: ShopProduct[],
  sort: SortOption,
  currency: CurrencyCode | null
): ShopProduct[] {
  const list = [...products];

  switch (sort) {
    case "name_asc":
      return list.sort((a, b) => {
        const aName =
          (a as ShopProduct & { name?: { en?: string } }).name?.en ?? a.id;
        const bName =
          (b as ShopProduct & { name?: { en?: string } }).name?.en ?? b.id;
        return aName.localeCompare(bName) || compareBoostDesc(a, b);
      });
    case "name_desc":
      return list.sort((a, b) => {
        const aName =
          (a as ShopProduct & { name?: { en?: string } }).name?.en ?? a.id;
        const bName =
          (b as ShopProduct & { name?: { en?: string } }).name?.en ?? b.id;
        return bName.localeCompare(aName) || compareBoostDesc(a, b);
      });
    case "price_asc":
      return list.sort((a, b) => comparePrice(a, b, currency, 1) || compareBoostDesc(a, b));
    case "price_desc":
      return list.sort((a, b) => comparePrice(a, b, currency, -1) || compareBoostDesc(a, b));
    case "availability":
      return list.sort((a, b) => {
        const order = { in_stock: 0, limited: 1, on_request: 2 };
        return (
          order[a.stockStatus] - order[b.stockStatus] || compareBoostDesc(a, b)
        );
      });
    case "relevance":
    default:
      return list.sort((a, b) => compareRelevance(a, b, currency));
  }
}

export function countActiveFilters(filters: ShopFilters): number {
  let count = 0;
  if (filters.categoryId) count += 1;
  count += filters.subcategoryIds.length;
  count += filters.applications.length;
  count += filters.cultures.length;
  count += filters.certifications.length;
  count += filters.countriesOfOrigin.length;
  for (const selectedIds of Object.values(filters.customFilters ?? {})) {
    count += selectedIds.length;
  }
  if (filters.availability) count += 1;
  if (filters.offer) count += 1;
  if (filters.priceMin !== null) count += 1;
  if (filters.priceMax !== null) count += 1;
  return count;
}
