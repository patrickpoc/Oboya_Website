import "server-only";

import path from "node:path";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { normalizeBoost } from "@/lib/shop/boost";
import { normalizeColorVariants, normalizeImageColorIds, normalizeLocalizedColorName, normalizeSwatchLabel } from "@/lib/shop/color-variants";
import { isLogisticsEmpty, normalizeLogistics } from "@/lib/shop/product-logistics";
import { normalizeProductVideos } from "@/lib/shop/product-videos";
import { normalizeRelatedFilters, normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { ALL_PRODUCTS_TAG, CATALOG_TAG } from "@/lib/cms/cache-tags";
export const PRODUCTS_FILE = path.join(process.cwd(), "data", "shop", "products.json");

export const CATALOG_READ_TAGS = [CATALOG_TAG, ALL_PRODUCTS_TAG];

export type ProductRow = {
  id: string;
  sku: string;
  moq: number;
  category_id: string;
  subcategory_id: string;
  category_ids?: unknown;
  subcategory_ids?: unknown;
  videos?: unknown;
  default_swatch_label?: unknown;
  logistics?: unknown;
  related_filters?: unknown;
  images: unknown;
  image_color_ids?: unknown;
  tags: unknown;
  availability: unknown;
  enabled_countries: unknown;
  prices: unknown;
  application: unknown;
  cultures: unknown;
  certifications: unknown;
  country_of_origin: string;
  stock_status: CmsProduct["stockStatus"];
  sale_mode?: unknown;
  boost?: unknown;
  stock_quantity: number | null;
  unlimited_stock: boolean;
  specs: unknown;
  documents: unknown;
  related_product_ids: unknown;
  default_color?: unknown;
  default_color_name?: unknown;
  featured_color_id?: unknown;
  color_variants: unknown;
  name: unknown;
  short_description: unknown;
  description: unknown;
  status: CmsProduct["status"];
  seo: unknown;
  deleted_at: string | null;
  purge_at: string | null;
};

export function parseArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function parseObject<T extends object>(value: unknown, fallback: T): T {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as T;
  }
  return fallback;
}

export function rowToProduct(row: ProductRow): CmsProduct {
  return {
    id: row.id,
    sku: row.sku,
    moq:
      Number.isFinite(Number(row.moq)) && Number(row.moq) >= 1
        ? Math.floor(Number(row.moq))
        : 1,
    ...normalizeTaxonomy({
      categoryId: row.category_id,
      subcategoryId: row.subcategory_id,
      categoryIds: row.category_ids as string[] | undefined,
      subcategoryIds: row.subcategory_ids as string[] | undefined,
    }),
    videos: normalizeProductVideos(row.videos),
    defaultSwatchLabel: normalizeSwatchLabel(row.default_swatch_label),
    relatedFilters: normalizeRelatedFilters(row.related_filters),
    images: (() => {
      const list = parseArray<string>(row.images);
      return list.length > 0 ? list : [""];
    })(),
    imageColorIds: normalizeImageColorIds(
      row.image_color_ids,
      (parseArray<string>(row.images).length || 1)
    ),
    tags: parseArray<string>(row.tags),
    availability: parseObject<Record<string, boolean>>(row.availability, {}),
    enabledCountries: parseObject<Record<string, boolean>>(row.enabled_countries, {}),
    prices: parseObject<CmsProduct["prices"]>(row.prices, {}),
    application: parseArray<string>(row.application),
    cultures: parseArray<string>(row.cultures),
    certifications: parseArray<string>(row.certifications),
    countryOfOrigin: row.country_of_origin ?? "",
    stockStatus: row.stock_status ?? "in_stock",
    saleMode: row.sale_mode === "quote" ? "quote" : "stock",
    boost: normalizeBoost(row.boost),
    stockQuantity: row.stock_quantity,
    unlimitedStock: row.unlimited_stock ?? true,
    specs: parseArray<CmsProduct["specs"][number]>(row.specs),
    documents: parseArray<CmsProduct["documents"][number]>(row.documents),
    relatedProductIds: parseArray<string>(row.related_product_ids),
    defaultColor: typeof row.default_color === "string" ? row.default_color : "",
    defaultColorName: normalizeLocalizedColorName(row.default_color_name),
    featuredColorId:
      typeof row.featured_color_id === "string" ? row.featured_color_id : "",
    colorVariants: normalizeColorVariants(row.color_variants),
    logistics: normalizeLogistics(row.logistics),
    name: parseObject<CmsProduct["name"]>(row.name, { en: "", "pt-BR": "", es: "", "zh-CN": "" }),
    shortDescription: parseObject<CmsProduct["shortDescription"]>(row.short_description, {
      en: "",
      "pt-BR": "",
      es: "",
      "zh-CN": "",
    }),
    description: parseObject<CmsProduct["description"]>(row.description, {
      en: "",
      "pt-BR": "",
      es: "",
      "zh-CN": "",
    }),
    status: row.status ?? "draft",
    seo: parseObject<CmsProduct["seo"]>(row.seo, {
      title: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
      description: { en: "", "pt-BR": "", es: "", "zh-CN": "" },
    }),
    deletedAt: row.deleted_at,
    purgeAt: row.purge_at,
  };
}

/**
 * featured_color_id and sale_mode ship with later migrations. Until they are
 * applied, reads and writes retry without the missing column.
 */
export const FEATURED_COLOR_COLUMN = "featured_color_id";
export const SALE_MODE_COLUMN = "sale_mode";
export const BOOST_COLUMN = "boost";
export const MULTI_TAXONOMY_COLUMNS = ["category_ids", "subcategory_ids"] as const;
export const VIDEOS_COLUMN = "videos";
export const RELATED_FILTERS_COLUMN = "related_filters";
export const DEFAULT_SWATCH_LABEL_COLUMN = "default_swatch_label";
export const LOGISTICS_COLUMN = "logistics";
const OPTIONAL_COLUMNS: string[] = [
  FEATURED_COLOR_COLUMN,
  SALE_MODE_COLUMN,
  BOOST_COLUMN,
  ...MULTI_TAXONOMY_COLUMNS,
  VIDEOS_COLUMN,
  RELATED_FILTERS_COLUMN,
  DEFAULT_SWATCH_LABEL_COLUMN,
  LOGISTICS_COLUMN,
];
export const OPTIONAL_COLUMN_RETRIES = OPTIONAL_COLUMNS.length;
const disabledOptionalColumns = new Set<string>();

function missingOptionalColumn(
  error: { code?: string; message?: string } | null | undefined
) {
  if (!error) return undefined;
  // The code is not always forwarded (proxies, pooler); the message is the fallback.
  const missingColumn =
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /does not exist|could not find the .* column/i.test(String(error.message ?? ""));
  if (!missingColumn) return undefined;
  return OPTIONAL_COLUMNS.find(
    // Already-disabled columns still count: a concurrent request may have disabled it
    // after this one built its query, and a retry now succeeds.
    (column) =>
      new RegExp(`(?<![A-Za-z0-9_])${column}(?![A-Za-z0-9_])`).test(String(error.message ?? ""))
  );
}

/** Disables the missing optional column named in `error`; true when a retry makes sense. */
export function disableMissingOptionalColumn(
  error: { code?: string; message?: string } | null | undefined
) {
  const column = missingOptionalColumn(error);
  if (!column) return false;
  disabledOptionalColumns.add(column);
  return true;
}

export function withoutDisabledKeys<T extends Record<string, unknown>>(columns: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(columns).filter(([column]) => !disabledOptionalColumns.has(column))
  ) as Partial<T>;
}

export function withoutDisabledColumns(columns: string) {
  return columns
    .split(",")
    .filter((column) => !disabledOptionalColumns.has(column))
    .join(",");
}

export function resetOptionalColumnsForTests() {
  disabledOptionalColumns.clear();
}

export function productToRow(product: CmsProduct): ProductRow {
  if (product.saleMode === "quote" && disabledOptionalColumns.has(SALE_MODE_COLUMN)) {
    // Fail closed: dropping sale_mode would silently turn a quote product into a priced one.
    throw Object.assign(
      new Error("Apply migration 20261021_product_sale_mode first"),
      { status: 503 }
    );
  }
  if (normalizeBoost(product.boost) > 0 && disabledOptionalColumns.has(BOOST_COLUMN)) {
    // Fail closed: dropping boost would silently lose the merchandising setting.
    throw Object.assign(
      new Error("Apply migration 20261124_cms_products_boost first"),
      { status: 503 }
    );
  }
  const needs20261205 =
    normalizeTaxonomy(product).categoryIds.length > 1 ||
    normalizeTaxonomy(product).subcategoryIds.length > 1 ||
    (product.videos?.length ?? 0) > 0 ||
    product.relatedFilters != null ||
    normalizeSwatchLabel(product.defaultSwatchLabel) !== "";
  const lostColumn = [...MULTI_TAXONOMY_COLUMNS, VIDEOS_COLUMN, RELATED_FILTERS_COLUMN, DEFAULT_SWATCH_LABEL_COLUMN].some((c) =>
    disabledOptionalColumns.has(c)
  );
  if (needs20261205 && lostColumn) {
    // Fail closed: dropping extra categories, videos or related filters would silently lose data.
    throw Object.assign(
      new Error("Apply migration 20261205_cms_products_multi_taxonomy_media first"),
      { status: 503 }
    );
  }
  if (!isLogisticsEmpty(product.logistics) && disabledOptionalColumns.has(LOGISTICS_COLUMN)) {
    // Fail closed: dropping logistics would silently lose freight data.
    throw Object.assign(
      new Error("Apply migration 20261214_cms_products_logistics first"),
      { status: 503 }
    );
  }
  const row = productToRowWithFeatured(product);
  for (const column of disabledOptionalColumns) {
    delete (row as Record<string, unknown>)[column];
  }
  return row;
}

export function productToRowWithFeatured(product: CmsProduct): ProductRow {
  const taxonomy = normalizeTaxonomy(product);
  return {
    id: product.id,
    sku: product.sku,
    moq: product.moq ?? 1,
    category_id: taxonomy.categoryId,
    subcategory_id: taxonomy.subcategoryId,
    category_ids: taxonomy.categoryIds,
    subcategory_ids: taxonomy.subcategoryIds,
    videos: normalizeProductVideos(product.videos),
    default_swatch_label: normalizeSwatchLabel(product.defaultSwatchLabel),
    related_filters: normalizeRelatedFilters(product.relatedFilters),
    images: product.images ?? [],
    image_color_ids: normalizeImageColorIds(
      product.imageColorIds,
      (product.images ?? []).length
    ),
    tags: product.tags ?? [],
    availability: product.availability ?? {},
    enabled_countries: product.enabledCountries ?? {},
    prices: product.prices ?? {},
    application: product.application ?? [],
    cultures: product.cultures ?? [],
    certifications: product.certifications ?? [],
    country_of_origin: product.countryOfOrigin ?? "",
    stock_status: product.stockStatus,
    sale_mode: product.saleMode === "quote" ? "quote" : "stock",
    boost: normalizeBoost(product.boost),
    stock_quantity: product.stockQuantity,
    unlimited_stock: product.unlimitedStock,
    specs: product.specs ?? [],
    documents: product.documents ?? [],
    related_product_ids: product.relatedProductIds ?? [],
    default_color: product.defaultColor ?? "",
    default_color_name: product.defaultColorName ?? {
      en: "",
      "pt-BR": "",
      es: "",
      "zh-CN": "",
    },
    featured_color_id: product.featuredColorId ?? "",
    color_variants: product.colorVariants ?? [],
    logistics: normalizeLogistics(product.logistics),
    name: product.name,
    short_description: product.shortDescription,
    description: product.description,
    status: product.status,
    seo: product.seo,
    deleted_at: product.deletedAt ?? null,
    purge_at: product.purgeAt ?? null,
  };
}

/** Slim columns for admin products table UI. */
export const PRODUCT_TABLE_COLUMNS = [
  "id",
  "sku",
  "moq",
  "category_id",
  "subcategory_id",
  "category_ids",
  "subcategory_ids",
  "images",
  "prices",
  "name",
  "status",
  "stock_status",
  "sale_mode",
  BOOST_COLUMN,
  "stock_quantity",
  "unlimited_stock",
  "deleted_at",
  "purge_at",
  "updated_at",
  "color_variants",
].join(",");

/** Columns for bulk UIs — omits heavy HTML `description`. */
export const PRODUCT_LIST_COLUMNS = [
  "id",
  "sku",
  "moq",
  "category_id",
  "subcategory_id",
  "category_ids",
  "subcategory_ids",
  VIDEOS_COLUMN,
  RELATED_FILTERS_COLUMN,
  DEFAULT_SWATCH_LABEL_COLUMN,
  "images",
  "image_color_ids",
  "tags",
  "availability",
  "enabled_countries",
  "prices",
  "application",
  "cultures",
  "certifications",
  "country_of_origin",
  "stock_status",
  "sale_mode",
  BOOST_COLUMN,
  "stock_quantity",
  "unlimited_stock",
  "specs",
  "documents",
  "related_product_ids",
  "default_color",
  "default_color_name",
  FEATURED_COLOR_COLUMN,
  "color_variants",
  LOGISTICS_COLUMN,
  "name",
  "short_description",
  "status",
  "seo",
  "deleted_at",
  "purge_at",
  "updated_at",
].join(",");

