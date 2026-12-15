import type { ShopCountry, ShopLocalizedText, SortOption, ViewMode } from "@/lib/shop/types";
import {
  SHOP_CONFIG_PAGE_SIZES,
  SHOP_CONFIG_QUOTE_REMINDER_RANGE,
  SHOP_CONFIG_QUOTE_VALIDITY_RANGE,
  SHOP_CONFIG_RFQ_FIELD_KEYS,
  SHOP_HOME_MAX_BANNERS,
  SHOP_HOME_MAX_TRUST_ITEMS,
  SHOP_TRUST_ICONS,
  type ShopConfig,
  type ShopConfigBanner,
  type ShopConfigHeroSlide,
  type ShopConfigPageSize,
  type ShopConfigRfqField,
  type ShopConfigRfqFieldKey,
  type ShopConfigTrustItem,
  type ShopTrustIcon,
} from "@/lib/cms/shop-config/types";

const SORT_OPTIONS: SortOption[] = [
  "relevance",
  "name_asc",
  "name_desc",
  "price_asc",
  "price_desc",
  "availability",
];

const VIEW_MODES: ViewMode[] = ["grid", "list"];

function emptyLocalized(): ShopLocalizedText {
  return { en: "", "pt-BR": "", es: "", "zh-CN": "" };
}

function field(visible: boolean, required: boolean): ShopConfigRfqField {
  return { visible, required: required ? true : false };
}

function defaultRfqFields(): ShopConfig["rfq"]["fields"] {
  return {
    company: field(true, true),
    contactName: field(true, true),
    email: field(true, true),
    phone: field(true, true),
    country: field(true, true),
    message: field(true, false),
    marketingOptIn: field(true, false),
  };
}

export function emptyBanner(): ShopConfigBanner {
  return {
    enabled: false,
    imageUrl: "",
    href: "",
    titleI18n: emptyLocalized(),
    subtitleI18n: emptyLocalized(),
  };
}

export function emptyHeroSlide(id: string): ShopConfigHeroSlide {
  return {
    ...emptyBanner(),
    id,
    eyebrowI18n: emptyLocalized(),
    ctaLabelI18n: emptyLocalized(),
  };
}

/** The four default trust items; texts stay empty so the storefront uses its own copy. */
export function defaultTrustItems(): ShopConfigTrustItem[] {
  return SHOP_TRUST_ICONS.map((icon) => ({
    id: icon,
    icon,
    titleI18n: emptyLocalized(),
    textI18n: emptyLocalized(),
  }));
}

export const DEFAULT_SHOP_CONFIG: ShopConfig = {
  catalogDownload: { enabled: false, pdf: false, csv: false, xlsx: false },
  header: { quickLinks: { offers: false, bestSellers: false, quote: false } },
  catalog: {
    defaultViewMode: "grid",
    defaultSort: "relevance",
    pageSize: 24,
  },
  rfq: {
    enabled: true,
    requireAccount: true,
    quoteValidityDays: 15,
    quoteReminderDays: 3,
    fields: defaultRfqFields(),
    introI18n: emptyLocalized(),
    confirmationI18n: emptyLocalized(),
  },
  banner: emptyBanner(),
  home: {
    banners: [],
    trust: defaultTrustItems(),
    benefitBulletsI18n: emptyLocalized(),
  },
  market: {
    defaultCountryCode: null,
    defaultCurrencyCode: null,
    globalCountryCode: null,
  },
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

const MAX_URL_LENGTH = 2048;
const MAX_TEXT_LENGTH = 500;
const MAX_BULLETS_LENGTH = 2000;

function normalizeLocalized(raw: unknown, maxLength = MAX_TEXT_LENGTH): ShopLocalizedText {
  const source = asRecord(raw);
  const next = emptyLocalized();
  for (const key of ["en", "pt-BR", "es", "zh-CN"] as const) {
    const value = source[key];
    next[key] = typeof value === "string" ? value.slice(0, maxLength) : "";
  }
  return next;
}

/** Same-origin path, `#anchor` or absolute http(s) URL; anything else becomes "". */
export function sanitizeShopUrl(raw: unknown, allowAnchor = true): string {
  if (typeof raw !== "string") return "";
  const value = raw.trim();
  if (!value || value.length > MAX_URL_LENGTH) return "";
  if (value.startsWith("/")) {
    return value.startsWith("//") || value.startsWith("/\\") ? "" : value;
  }
  if (value.startsWith("#")) return allowAnchor ? value : "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : "";
  } catch {
    return "";
  }
}

function normalizePageSize(raw: unknown): ShopConfigPageSize {
  const num = Number(raw);
  if ((SHOP_CONFIG_PAGE_SIZES as readonly number[]).includes(num)) {
    return num as ShopConfigPageSize;
  }
  return DEFAULT_SHOP_CONFIG.catalog.pageSize;
}

function normalizeRfqField(raw: unknown, fallback: ShopConfigRfqField): ShopConfigRfqField {
  const source = asRecord(raw);
  const visible =
    typeof source.visible === "boolean" ? source.visible : fallback.visible;
  const required =
    typeof source.required === "boolean" ? source.required : fallback.required;
  if (required) {
    return { visible: true, required: true };
  }
  return { visible, required: false };
}

function normalizeGlobalCountryCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

function normalizeBanner(raw: unknown): ShopConfigBanner {
  const source = asRecord(raw);
  const imageUrl = sanitizeShopUrl(source.imageUrl, false);
  return {
    enabled: Boolean(source.enabled) && Boolean(imageUrl),
    imageUrl,
    href: sanitizeShopUrl(source.href),
    titleI18n: normalizeLocalized(source.titleI18n),
    subtitleI18n: normalizeLocalized(source.subtitleI18n),
  };
}

function slideId(raw: unknown, index: number): string {
  return typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 64) : `slide-${index + 1}`;
}

function normalizeHeroSlide(raw: unknown, index: number): ShopConfigHeroSlide {
  const source = asRecord(raw);
  return {
    ...normalizeBanner(source),
    id: slideId(source.id, index),
    eyebrowI18n: normalizeLocalized(source.eyebrowI18n),
    ctaLabelI18n: normalizeLocalized(source.ctaLabelI18n),
  };
}

/**
 * `home.banners` wins; a config saved before the carousel existed only has the
 * single `banner`, which becomes the first slide (with its enabled flag) when it has an image or title.
 */
function normalizeBanners(homeRaw: Record<string, unknown>, legacyBanner: ShopConfigBanner): ShopConfigHeroSlide[] {
  if (Array.isArray(homeRaw.banners)) {
    return homeRaw.banners
      .slice(0, SHOP_HOME_MAX_BANNERS)
      .map((slide, index) => normalizeHeroSlide(slide, index));
  }
  const hasContent =
    Boolean(legacyBanner.imageUrl) ||
    Object.values(legacyBanner.titleI18n).some((text) => text.trim());
  if (hasContent) {
    return [{ ...emptyHeroSlide("slide-1"), ...legacyBanner }];
  }
  return [];
}

function normalizeTrustIcon(raw: unknown, fallback: ShopTrustIcon): ShopTrustIcon {
  return (SHOP_TRUST_ICONS as readonly string[]).includes(raw as string)
    ? (raw as ShopTrustIcon)
    : fallback;
}

function normalizeTrust(raw: unknown): ShopConfigTrustItem[] {
  const defaults = defaultTrustItems();
  if (!Array.isArray(raw)) return defaults;
  return raw.slice(0, SHOP_HOME_MAX_TRUST_ITEMS).map((item, index) => {
    const source = asRecord(item);
    const fallback = defaults[index] ?? defaults[0];
    return {
      id: slideId(source.id, index),
      icon: normalizeTrustIcon(source.icon, fallback.icon),
      titleI18n: normalizeLocalized(source.titleI18n),
      textI18n: normalizeLocalized(source.textI18n),
    };
  });
}

export type NormalizeShopConfigOptions = {
  countries?: ShopCountry[];
};

function clampInt(
  value: unknown,
  range: { min: number; max: number },
  fallback: number
): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return fallback;
  return Math.min(range.max, Math.max(range.min, Math.round(n)));
}

/**
 * Fill defaults, clamp enums, and optionally drop invalid market country/currency.
 */
export function normalizeShopConfig(
  raw: unknown,
  options?: NormalizeShopConfigOptions
): ShopConfig {
  const root = asRecord(raw);
  const catalogRaw = asRecord(root.catalog);
  const rfqRaw = asRecord(root.rfq);
  const homeRaw = asRecord(root.home);
  const quickRaw = asRecord(asRecord(root.header).quickLinks);
  const marketRaw = asRecord(root.market);
  const fieldsRaw = asRecord(rfqRaw.fields);

  const viewMode = catalogRaw.defaultViewMode;
  const sort = catalogRaw.defaultSort;

  const fields = { ...defaultRfqFields() };
  for (const key of SHOP_CONFIG_RFQ_FIELD_KEYS) {
    fields[key] = normalizeRfqField(fieldsRaw[key], fields[key]);
  }

  let defaultCountryCode =
    typeof marketRaw.defaultCountryCode === "string" &&
    marketRaw.defaultCountryCode.trim()
      ? marketRaw.defaultCountryCode.trim().toUpperCase()
      : null;
  let defaultCurrencyCode =
    typeof marketRaw.defaultCurrencyCode === "string" &&
    marketRaw.defaultCurrencyCode.trim()
      ? marketRaw.defaultCurrencyCode.trim().toUpperCase()
      : null;

  const countries = options?.countries;
  if (countries && countries.length > 0) {
    if (defaultCountryCode) {
      const country = countries.find((item) => item.code === defaultCountryCode);
      if (!country) {
        defaultCountryCode = null;
        defaultCurrencyCode = null;
      } else {
        const allowed = country.currencies.map((code) => code.toUpperCase());
        if (
          defaultCurrencyCode &&
          !allowed.includes(defaultCurrencyCode)
        ) {
          defaultCurrencyCode = country.defaultCurrency.toUpperCase();
        }
        if (!defaultCurrencyCode) {
          defaultCurrencyCode = country.defaultCurrency.toUpperCase();
        }
      }
    } else {
      defaultCurrencyCode = null;
    }
  }

  const legacyBanner = normalizeBanner(root.banner);
  const banners = normalizeBanners(homeRaw, legacyBanner);
  const firstEnabled = banners.find((slide) => slide.enabled);
  const banner: ShopConfigBanner = firstEnabled
    ? {
        enabled: true,
        imageUrl: firstEnabled.imageUrl,
        href: firstEnabled.href,
        titleI18n: firstEnabled.titleI18n,
        subtitleI18n: firstEnabled.subtitleI18n,
      }
    : { ...emptyBanner(), enabled: false };

  const downloadRaw = asRecord(root.catalogDownload);
  return {
    catalogDownload: {
      enabled: downloadRaw.enabled === true,
      pdf: downloadRaw.pdf === true,
      csv: downloadRaw.csv === true,
      xlsx: downloadRaw.xlsx === true,
    },
    header: {
      quickLinks: {
        offers: quickRaw.offers === true,
        bestSellers: quickRaw.bestSellers === true,
        quote: quickRaw.quote === true,
      },
    },
    catalog: {
      defaultViewMode: VIEW_MODES.includes(viewMode as ViewMode)
        ? (viewMode as ViewMode)
        : DEFAULT_SHOP_CONFIG.catalog.defaultViewMode,
      defaultSort: SORT_OPTIONS.includes(sort as SortOption)
        ? (sort as SortOption)
        : DEFAULT_SHOP_CONFIG.catalog.defaultSort,
      pageSize: normalizePageSize(catalogRaw.pageSize),
    },
    rfq: {
      enabled:
        typeof rfqRaw.enabled === "boolean"
          ? rfqRaw.enabled
          : DEFAULT_SHOP_CONFIG.rfq.enabled,
      requireAccount:
        typeof rfqRaw.requireAccount === "boolean"
          ? rfqRaw.requireAccount
          : DEFAULT_SHOP_CONFIG.rfq.requireAccount,
      quoteValidityDays: clampInt(
        rfqRaw.quoteValidityDays,
        SHOP_CONFIG_QUOTE_VALIDITY_RANGE,
        DEFAULT_SHOP_CONFIG.rfq.quoteValidityDays
      ),
      quoteReminderDays: clampInt(
        rfqRaw.quoteReminderDays,
        SHOP_CONFIG_QUOTE_REMINDER_RANGE,
        DEFAULT_SHOP_CONFIG.rfq.quoteReminderDays
      ),
      fields,
      introI18n: normalizeLocalized(rfqRaw.introI18n),
      confirmationI18n: normalizeLocalized(rfqRaw.confirmationI18n),
    },
    banner,
    home: {
      banners,
      trust: normalizeTrust(homeRaw.trust),
      benefitBulletsI18n: normalizeLocalized(homeRaw.benefitBulletsI18n, MAX_BULLETS_LENGTH),
    },
    market: {
      defaultCountryCode,
      defaultCurrencyCode,
      globalCountryCode: normalizeGlobalCountryCode(marketRaw.globalCountryCode),
    },
  };
}

export function validateShopConfigForSave(config: ShopConfig): string | null {
  if (config.banner?.enabled && !config.banner.imageUrl.trim()) {
    return "Banner requires an image when enabled.";
  }
  const banners = config.home?.banners ?? [];
  if (banners.length > SHOP_HOME_MAX_BANNERS) {
    return `At most ${SHOP_HOME_MAX_BANNERS} hero slides are allowed.`;
  }
  for (const slide of banners) {
    if (slide.enabled && !slide.imageUrl.trim()) {
      return "Every enabled hero slide requires an image.";
    }
  }
  if ((config.home?.trust ?? []).length > SHOP_HOME_MAX_TRUST_ITEMS) {
    return `At most ${SHOP_HOME_MAX_TRUST_ITEMS} trust items are allowed.`;
  }
  for (const key of SHOP_CONFIG_RFQ_FIELD_KEYS) {
    const fieldCfg = config.rfq.fields[key as ShopConfigRfqFieldKey];
    if (fieldCfg.required && !fieldCfg.visible) {
      return `RFQ field "${key}" cannot be required while hidden.`;
    }
  }
  return null;
}
