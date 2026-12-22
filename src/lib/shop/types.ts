import type { ProductLogistics } from "@/lib/shop/product-logistics";
export type CurrencyCode = string;
export type ShopLocalizedText = Partial<Record<"en" | "pt-BR" | "es" | "zh-CN", string>>;

export type SaleMode = "stock" | "quote";

/** Catalog availability filter: priced (in stock) vs on request. */
export type AvailabilityFilter = "priced" | "quote";

export type StockStatus = "in_stock" | "limited" | "on_request";

export type SortOption =
  | "relevance"
  | "name_asc"
  | "name_desc"
  | "price_asc"
  | "price_desc"
  | "availability";

export type ViewMode = "grid" | "list";

export interface ShopCountry {
  code: string;
  name: string;
  currencies: CurrencyCode[];
  defaultCurrency: CurrencyCode;
  primaryOfficeId?: string;
}

export interface ShopCategory {
  id: string;
  name: string;
  nameI18n?: ShopLocalizedText;
  /** Stable public key for URLs (e.g. `propagation`). */
  slug?: string;
  subcategories: {
    id: string;
    name: string;
    nameI18n?: ShopLocalizedText;
    slug?: string;
  }[];
}

export interface FilterOption {
  id: string;
  name: string;
  nameI18n?: ShopLocalizedText;
  /**
   * Stable public key for URLs / Solutions deep-links (e.g. `flowers`).
   * Prefer this over generated admin ids like `cultures-1788…`.
   */
  slug?: string;
}

/** Ordered filter group shown in admin + shop sidebar. */
export interface ShopFilterGroup {
  id: string;
  name: string;
  nameI18n?: ShopLocalizedText;
}

/**
 * Option lists keyed by filter group id.
 * Built-ins: applications, cultures, certifications, countriesOfOrigin.
 * Custom groups use arbitrary ids and map to `product.customFilters`.
 */
export interface ShopFilterOptions {
  applications: FilterOption[];
  cultures: FilterOption[];
  certifications: FilterOption[];
  countriesOfOrigin: FilterOption[];
  [groupId: string]: FilterOption[];
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductDocument {
  title: string;
  url: string;
  type: string;
}

export interface ProductColorVariant {
  id: string;
  /** English / fallback label. Prefer `nameI18n` for storefront. */
  name: string;
  /** Localized color names (en, pt-BR, es, zh-CN). */
  nameI18n?: ShopLocalizedText;
  /** Per-color SKU. Empty falls back to product base SKU. */
  sku: string;
  /** Minimum order quantity for this color. Falls back to product.moq when unset. */
  moq?: number;
  color: string;
  image: string;
  prices: Partial<Record<CurrencyCode, number>>;
  sortOrder: number;
  /** "label" draws `swatchLabel` (max 2 chars) instead of the color fill. Missing = "color". */
  swatchType?: "color" | "label";
  swatchLabel?: string;
  /** Logistics overrides for this SKU; unset fields fall back to the product. */
  logistics?: ProductLogistics;
}

export type ProductVideoKind = "file" | "youtube" | "vimeo";

export interface ProductVideo {
  id: string;
  kind: ProductVideoKind;
  /** file: https/media URL. youtube/vimeo: canonical watch URL (see product-videos.ts). */
  url: string;
  title?: ShopLocalizedText;
  poster?: string;
}

/** Controls the related-products block. `auto` = same subcategory, then category. */
export interface RelatedFilters {
  mode: "auto" | "custom" | "off";
  categoryIds?: string[];
  subcategoryIds?: string[];
  filterOptionIds?: Record<string, string[]>;
}

export interface ShopProduct {
  id: string;
  sku: string;
  moq: number;
  /** Forced listing score 0-100 (higher first); missing = 0. */
  boost?: number;
  /** Primary category = categoryIds[0]. */
  categoryId: string;
  /** Primary subcategory = subcategoryIds[0]. */
  subcategoryId: string;
  /** All categories (primary first). Use normalizeTaxonomy() to keep in sync. */
  categoryIds: string[];
  subcategoryIds: string[];
  /** Absent in the catalog list payload (see toListProduct); present on detail reads. */
  videos?: ProductVideo[];
  /** 1-2 char label of the base option in Variation swatch mode; empty = first chars of its name. */
  defaultSwatchLabel?: string;
  /** null = automatic. */
  relatedFilters: RelatedFilters | null;
  images: string[];
  /**
   * Parallel to `images[]`. Each entry lists color ids that slot belongs to
   * (`__default__` + additional variant ids). Empty array = show for all colors.
   */
  imageColorIds: string[][];
  tags: string[];
  availability: Record<string, boolean>;
  prices: Partial<Record<CurrencyCode, number>>;
  enabledCountries?: Record<string, boolean>;
  application: string[];
  cultures: string[];
  certifications: string[];
  countryOfOrigin: string;
  /**
   * Values for custom filter groups (groupId → option ids).
   * Built-in groups use the dedicated fields above.
   */
  customFilters?: Record<string, string[]>;
  /** Optional on read; missing means "stock". Use getEffectiveSaleMode(). */
  saleMode?: SaleMode;
  stockStatus: StockStatus;
  stockQuantity: number | null;
  unlimitedStock: boolean;
  specs?: ProductSpec[];
  documents?: ProductDocument[];
  relatedProductIds: string[];
  /**
   * Hex for the product’s standard / base color swatch (shown first when
   * additional `colorVariants` exist).
   */
  defaultColor: string;
  /** Localized labels for the base/default color (e.g. Black / Preto). */
  defaultColorName: ShopLocalizedText;
  /**
   * Swatch shown first and preselected on the storefront: `__default__` or a
   * `colorVariants` id. Empty/unknown falls back to the base color.
   */
  featuredColorId?: string;
  /** Additional color options after the default. Empty = no color selection UI. */
  colorVariants: ProductColorVariant[];
  /** Freight data; absent/empty when not filled. */
  logistics?: ProductLogistics;
}

export interface ShopCatalog {
  countries: ShopCountry[];
  categories: ShopCategory[];
  filterGroups: ShopFilterGroup[];
  filterOptions: ShopFilterOptions;
  products: ShopProduct[];
}

export interface CartItem {
  productId: string;
  /** Selected color variant id, or null/undefined for base product. */
  variantId?: string | null;
  quantity: number;
  /** Sample request: MOQ does not apply (capped at SAMPLE_MAX_QUANTITY). */
  sample?: boolean;
}

export interface ShopFilters {
  categoryId: string | null;
  subcategoryIds: string[];
  applications: string[];
  cultures: string[];
  certifications: string[];
  countriesOfOrigin: string[];
  /** Selected option ids for custom filter groups. */
  customFilters: Record<string, string[]>;
  availability: AvailabilityFilter | null;
  priceMin: number | null;
  priceMax: number | null;
  /** Only products flagged as an offer. */
  offer: boolean;
}

export const EMPTY_SHOP_FILTERS: ShopFilters = {
  categoryId: null,
  subcategoryIds: [],
  applications: [],
  cultures: [],
  certifications: [],
  countriesOfOrigin: [],
  customFilters: {},
  availability: null,
  priceMin: null,
  priceMax: null,
  offer: false,
};

export type ShopStatus = "idle" | "loading" | "error" | "offline";
export type RfqStatus = "idle" | "submitting" | "success" | "error";

export interface ShopState {
  countryCode: string | null;
  currency: CurrencyCode | null;
  /** True when null countryCode (All countries) was chosen on purpose, not a fallback. */
  countryExplicit: boolean;
  items: CartItem[];
  search: string;
  sort: SortOption;
  viewMode: ViewMode;
  filters: ShopFilters;
  isCartOpen: boolean;
  quickViewProductId: string | null;
  isQuoteModalOpen: boolean;
  isFilterDrawerOpen: boolean;
  status: ShopStatus;
  rfqStatus: RfqStatus;
  rfqReferenceId: string | null;
  rfqOrderId?: string | null;
  visibleCount: number;
}

export interface RfqPayload {
  company: string;
  contactName: string;
  email: string;
  phone: string;
  country: string;
  message: string;
  countryCode: string;
  currency: CurrencyCode;
  officeId: string | null;
  privacyAccepted: boolean;
  marketingOptIn?: boolean;
  /** Turnstile token; only used when shopConfig.rfq.requireAccount is on. */
  captchaToken?: string;
  /** Optional delivery details (see lib/shop/checkout/delivery). */
  destinationCountry?: string;
  destinationPort?: string;
  desiredDate?: string;
  incoterm?: string;
  items: {
    productId: string;
    variantId?: string | null;
    variantName?: string | null;
    quantity: number;
    saleMode: SaleMode;
    unitPrice: number | null;
    sample?: boolean;
  }[];
  estimatedTotal: number;
}

export interface ResolvedOffice {
  locationId: string;
  officeId: string;
  country: string;
  flag: string;
  company: string;
  partner: string;
  operationType: string;
  city: string;
  facility: string;
  segments: string;
  phone: string;
  email: string;
  businessHours: string;
}
