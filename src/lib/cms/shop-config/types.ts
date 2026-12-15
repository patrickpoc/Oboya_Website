import type {
  ShopLocalizedText,
  SortOption,
  ViewMode,
} from "@/lib/shop/types";

export const SHOP_CONFIG_PAGE_SIZES = [12, 24, 48] as const;
export type ShopConfigPageSize = (typeof SHOP_CONFIG_PAGE_SIZES)[number];

export const SHOP_CONFIG_QUOTE_VALIDITY_RANGE = { min: 1, max: 120 } as const;
export const SHOP_CONFIG_QUOTE_REMINDER_RANGE = { min: 0, max: 30 } as const;

export const SHOP_CONFIG_RFQ_FIELD_KEYS = [
  "company",
  "contactName",
  "email",
  "phone",
  "country",
  "message",
  "marketingOptIn",
] as const;

export type ShopConfigRfqFieldKey = (typeof SHOP_CONFIG_RFQ_FIELD_KEYS)[number];

export type ShopConfigRfqField = {
  visible: boolean;
  required: boolean;
};

/** Legacy single banner (kept for back-compat; mirrors `home.banners[0]`). */
export type ShopConfigBanner = {
  enabled: boolean;
  imageUrl: string;
  href: string;
  titleI18n: ShopLocalizedText;
  subtitleI18n: ShopLocalizedText;
};

/** One slide of the shop home hero carousel. */
export type ShopConfigHeroSlide = ShopConfigBanner & {
  id: string;
  /** Small uppercase line above the title (e.g. "New in the shop"). */
  eyebrowI18n: ShopLocalizedText;
  /** Primary button label; empty = "Shop best sellers" default copy. `href` is its target. */
  ctaLabelI18n: ShopLocalizedText;
};

export const SHOP_TRUST_ICONS = ["factory", "shield", "clock", "headset"] as const;
export type ShopTrustIcon = (typeof SHOP_TRUST_ICONS)[number];

/** One item of the trust strip on the shop home. Empty texts fall back to the shop copy. */
export type ShopConfigTrustItem = {
  id: string;
  icon: ShopTrustIcon;
  titleI18n: ShopLocalizedText;
  textI18n: ShopLocalizedText;
};

export const SHOP_HOME_MAX_BANNERS = 6;
export const SHOP_HOME_MAX_TRUST_ITEMS = 4;

export const CATALOG_DOWNLOAD_FORMATS = ["pdf", "csv", "xlsx"] as const;
export type CatalogDownloadFormat = (typeof CATALOG_DOWNLOAD_FORMATS)[number];

export type ShopConfig = {
  /** Public catalog download: master switch + one switch per format. All off by default. */
  catalogDownload: { enabled: boolean } & Record<CatalogDownloadFormat, boolean>;
  header: {
    /** Optional shop header shortcut links; all off by default. */
    quickLinks: { offers: boolean; bestSellers: boolean; quote: boolean };
  };
  catalog: {
    defaultViewMode: ViewMode;
    defaultSort: SortOption;
    pageSize: ShopConfigPageSize;
  };
  rfq: {
    enabled: boolean;
    /** Checkout needs a signed-in customer account; false keeps the anonymous RFQ flow. */
    requireAccount: boolean;
    /** Days a published quote stays valid (1–120). */
    quoteValidityDays: number;
    /** Days before expiry to remind the customer (0–30; 0 = no reminder). */
    quoteReminderDays: number;
    fields: Record<ShopConfigRfqFieldKey, ShopConfigRfqField>;
    introI18n: ShopLocalizedText;
    confirmationI18n: ShopLocalizedText;
  };
  /** @deprecated Read `home.banners`; kept in sync with `home.banners[0]` for old readers. */
  banner: ShopConfigBanner;
  home: {
    /** Hero carousel slides (max SHOP_HOME_MAX_BANNERS). Only enabled slides with an image render. */
    banners: ShopConfigHeroSlide[];
    /** Trust strip (max SHOP_HOME_MAX_TRUST_ITEMS). Defaults to the four shop defaults. */
    trust: ShopConfigTrustItem[];
    /**
     * Default benefit bullets shown on every product page, one per line.
     * Empty for a locale = built-in shop copy.
     */
    benefitBulletsI18n: ShopLocalizedText;
  };
  market: {
    defaultCountryCode: string | null;
    defaultCurrencyCode: string | null;
    /** Temporary: country shown to shop visitors as "Global" (display only). */
    globalCountryCode: string | null;
  };
};
