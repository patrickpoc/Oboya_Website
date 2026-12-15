import {
  PRODUCTS_PAGE_SIZE,
  getShopCatalog,
} from "@/lib/shop/catalog";
import type { ShopConfig } from "@/lib/cms/shop-config/types";
import { type ShopFilterTaxonomy } from "@/lib/shop/filter-groups";
import { clampQuantity } from "@/lib/shop/quantity";
import type {
  CartItem,
  CurrencyCode,
  RfqPayload,
  SaleMode,
  ShopFilters,
  ShopProduct,
  ShopState,
  SortOption,
  ViewMode,
} from "@/lib/shop/types";
import { EMPTY_SHOP_FILTERS } from "@/lib/shop/types";
import type { QuotePricing } from "@/lib/shop/quote-pricing";
import { ALL_COUNTRIES, isExplicitAll } from "@/lib/shop/market";
import { parseCategoryRoutePath } from "@/lib/shop/category-routes";
import { remapCartLine } from "@/lib/shop/product-id-remap";

export const STORAGE_KEY = "oboya-shop-quote";

export interface PersistedState {
  /** A country code, "all" (explicit All countries) or null (nothing chosen). */
  countryCode: string | null;
  currency: CurrencyCode | null;
  items: CartItem[];
}

export interface ShopContextValue extends ShopState {
  isReady: boolean;
  /** True after marketplace CMS products/filters have hydrated (or failed). */
  catalogReady: boolean;
  shopConfig: ShopConfig;
  pageSize: number;
  /** Refetches the catalog (Retry on the error state). */
  reloadCatalog: () => void;
  itemCount: number;
  activeFilterCount: number;
  filteredProducts: ShopProduct[];
  displayedProducts: ShopProduct[];
  hasMoreProducts: boolean;
  /** Sum of priced lines only (quote lines are excluded). */
  estimatedTotal: number;
  pendingCount: number;
  pricing: QuotePricing;
  countries: ReturnType<typeof getShopCatalog>["countries"];
  categories: ReturnType<typeof getShopCatalog>["categories"];
  filterGroups: ReturnType<typeof getShopCatalog>["filterGroups"];
  filterOptions: ReturnType<typeof getShopCatalog>["filterOptions"];
  getProductById: (productId: string) => ShopProduct | undefined;
  /** Load full product (incl. description HTML) when opening quick view / detail overlays. */
  ensureProductDetail: (productId: string) => Promise<ShopProduct | undefined>;
  /** True when no concrete country is selected (All countries). */
  isAllCountries: boolean;
  /** Currency prices are shown in: the market currency, or USD under All countries. */
  displayCurrency: CurrencyCode | null;
  /** "all" or an unknown code selects All countries. `keepListing` keeps filters and search. */
  setCountry: (countryCode: string, options?: { keepListing?: boolean }) => void;
  setCurrency: (currency: CurrencyCode) => void;
  setSearch: (search: string) => void;
  setSort: (sort: SortOption) => void;
  setViewMode: (viewMode: ViewMode) => void;
  setFilters: (filters: ShopFilters) => void;
  updateFilters: (patch: Partial<ShopFilters>) => void;
  clearFilters: () => void;
  addItem: (productId: string, quantity?: number, variantId?: string | null, sample?: boolean) => void;
  /** Marks/unmarks a line as a sample request (quantity is re-clamped to the new bounds). */
  setItemSample: (productId: string, sample: boolean, variantId?: string | null) => void;
  updateQuantity: (
    productId: string,
    quantity: number,
    variantId?: string | null
  ) => void;
  removeItem: (productId: string, variantId?: string | null) => void;
  clearCart: () => void;
  setCartOpen: (open: boolean) => void;
  setQuickViewProductId: (productId: string | null) => void;
  setQuoteModalOpen: (open: boolean) => void;
  setFilterDrawerOpen: (open: boolean) => void;
  loadMoreProducts: () => void;
  resetVisibleCount: () => void;
  submitRfq: (payload: Omit<RfqPayload, "items" | "estimatedTotal" | "countryCode" | "currency" | "officeId">, officeId?: string | null) => Promise<string>;
  resetRfqStatus: () => void;
  addToQuoteProductId: string | null;
  addToQuoteVariantId: string | null;
  openAddToQuoteDialog: (productId: string, variantId?: string | null) => void;
  closeAddToQuoteDialog: () => void;
  getLineItems: () => Array<{
    productId: string;
    variantId: string | null;
    variantName: string | null;
    quantity: number;
    sample: boolean;
    saleMode: SaleMode;
    /** Stock product without a price in the current currency (cannot be quoted). */
    unavailable: boolean;
    unitPrice: number | null;
    lineTotal: number | null;
    sku: string;
    image: string;
    categoryId: string;
    stockStatus: string;
  }>;
}

/** Fired on window after an item is added to the quote list. */
export const QUOTE_ITEM_ADDED_EVENT = "shop:quote-item-added";

export function sameCartLine(
  item: CartItem,
  productId: string,
  variantId?: string | null
) {
  return (
    item.productId === productId &&
    (item.variantId ?? null) === (variantId ?? null)
  );
}

/** Listing query of the address bar; a `/shop/c/<category>/<sub>` path counts as category params. */
export function currentLocationQuery() {
  const params = new URLSearchParams(window.location.search);
  const route = parseCategoryRoutePath(window.location.pathname);
  if (route) {
    if (!params.has("category")) params.set("category", route.category);
    if (route.subcategory && !params.has("subcategory")) params.set("subcategory", route.subcategory);
  }
  return params.toString();
}

/**
 * Keep the listing query in the address bar without a Next/next-intl navigation.
 * On a category route the path already carries category/subcategory; if the filters moved
 * away from it the address returns to `/shop?...` so reloads match the state.
 */
export function replaceListingQuery(query: string) {
  // Client filtering shows the whole catalog: the /page/N segment no longer applies.
  let pathname = window.location.pathname.replace(/\/page\/\d+\/?$/, "");
  const route = parseCategoryRoutePath(pathname);
  let push = false;
  if (route) {
    const params = new URLSearchParams(query);
    const cat = params.get("category");
    const subs = (params.get("subcategory") ?? "").split(",").filter(Boolean);
    const same = cat === route.category && (subs[0] ?? undefined) === route.subcategory && subs.length <= 1;
    if (cat && subs.length <= 1) {
      // Category/subcategory changes move to the clean path route and push history (Back returns).
      const base = `/shop/c/${encodeURIComponent(cat)}${subs[0] ? `/${encodeURIComponent(subs[0])}` : ""}`;
      pathname = pathname.replace(/\/shop\/c\/.*$/, base);
      push = !same;
      params.delete("category");
      params.delete("subcategory");
      query = params.toString();
    } else {
      pathname = pathname.replace(/\/shop\/c\/.*$/, "/shop");
      push = true;
    }
  }
  const nextUrl = query ? `${pathname}?${query}` : pathname;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === nextUrl) return;
  if (push) window.history.pushState(window.history.state, "", nextUrl);
  else window.history.replaceState(window.history.state, "", nextUrl);
}

export function catalogTaxonomy(): ShopFilterTaxonomy {
  const catalog = getShopCatalog();
  return {
    categories: catalog.categories,
    filterOptions: catalog.filterOptions,
  };
}

export function sanitizeCartItems(items: unknown): CartItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Partial<CartItem>;
      if (typeof row.productId !== "string" || !row.productId.trim()) return null;
      const quantity = Number(row.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) return null;
      const variantId =
        typeof row.variantId === "string" && row.variantId.trim()
          ? row.variantId.trim()
          : null;
      const remapped = remapCartLine({
        productId: row.productId.trim(),
        variantId,
        quantity: clampQuantity(quantity, 1),
      });
      return row.sample === true ? { ...remapped, sample: true } : remapped;
    })
    .filter(Boolean) as CartItem[];
}

export function loadPersisted(): PersistedState {
  if (typeof window === "undefined") {
    return { countryCode: null, currency: null, items: [] };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { countryCode: null, currency: null, items: [] };
    const parsed = JSON.parse(raw) as PersistedState;
    return {
      // "all" is kept as the marker of an explicit All countries choice.
      countryCode:
        typeof parsed.countryCode === "string" && parsed.countryCode.trim()
          ? isExplicitAll(parsed.countryCode)
            ? ALL_COUNTRIES
            : parsed.countryCode
          : null,
      currency: typeof parsed.currency === "string" ? parsed.currency : null,
      items: sanitizeCartItems(parsed.items),
    };
  } catch {
    return { countryCode: null, currency: null, items: [] };
  }
}

export const defaultState: ShopState = {
  countryCode: null,
  currency: null,
  countryExplicit: false,
  items: [],
  search: "",
  sort: "relevance",
  viewMode: "grid",
  filters: EMPTY_SHOP_FILTERS,
  isCartOpen: false,
  quickViewProductId: null,
  isQuoteModalOpen: false,
  isFilterDrawerOpen: false,
  status: "idle",
  rfqStatus: "idle",
  rfqReferenceId: null,
  rfqOrderId: null,
  visibleCount: PRODUCTS_PAGE_SIZE,
};
