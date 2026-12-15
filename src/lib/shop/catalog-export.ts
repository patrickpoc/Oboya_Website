import * as XLSX from "xlsx";
import { pickLocalized } from "@/lib/cms/utils";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { getVariantDisplayName, getDisplayColorVariants, resolveVariantMoq, resolveVariantSku } from "@/lib/shop/color-variants";
import { getLogisticsRows, resolveLogistics } from "@/lib/shop/logistics-display";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { productCategoryIds, productSubcategoryIds } from "@/lib/shop/product-taxonomy";
import { resolveEntityId, type SluggableEntity } from "@/lib/shop/filter-groups";
import { getEffectiveSaleMode } from "@/lib/shop/sale-mode";
import type { ShopCategory, ShopProduct } from "@/lib/shop/types";

export const CATALOG_EXPORT_COLUMNS = [
  "sku",
  "name",
  "variant",
  "category",
  "subcategory",
  "moq",
  "saleMode",
  "specs",
  "logistics",
] as const;
export type CatalogExportColumn = (typeof CATALOG_EXPORT_COLUMNS)[number];
export type CatalogExportRow = Record<CatalogExportColumn, string | number>;

export type CatalogExportLabels = {
  columns: Record<CatalogExportColumn, string>;
  saleMode: { stock: string; quote: string };
  logistics: Record<string, string>;
};

const MAX_SPECS = 6;

/**
 * One row per SKU (the base product plus each color/variation). No prices are ever included, so quote-only
 * products cannot leak one. `countryCode` keeps only products enabled for that market.
 */
export function buildCatalogRows(
  products: CmsProduct[],
  categories: ShopCategory[],
  opts: { locale: string; labels: CatalogExportLabels; categoryId?: string | null; countryCode?: string | null }
): CatalogExportRow[] {
  const { locale, labels, categoryId, countryCode } = opts;
  const rows: CatalogExportRow[] = [];
  for (const product of products) {
    if (product.status !== "published" || product.deletedAt) continue;
    if (categoryId && !productCategoryIds(product).includes(categoryId)) continue;
    if (countryCode && !(product.enabledCountries ?? product.availability ?? {})[countryCode]) continue;

    const catIds = productCategoryIds(product);
    const subIds = productSubcategoryIds(product);
    const cats = categories.filter((c) => catIds.includes(c.id));
    const category = cats.map((c) => pickLocalizedLabel(locale, c.name, c.nameI18n)).join(" / ");
    const subcategory = cats
      .flatMap((c) => c.subcategories.filter((s) => subIds.includes(s.id)))
      .map((s) => pickLocalizedLabel(locale, s.name, s.nameI18n))
      .join(" / ");
    const specs = (product.specs ?? [])
      .filter((s) => s.label?.trim() && s.value?.trim())
      .slice(0, MAX_SPECS)
      .map((s) => `${s.label.trim()}: ${s.value.trim()}`)
      .join("; ");
    const saleMode = labels.saleMode[getEffectiveSaleMode(product)];
    const shop = product as unknown as ShopProduct;
    const variants = getDisplayColorVariants(shop);

    const make = (variant: (typeof variants)[number] | null): CatalogExportRow => {
      const logistics = getLogisticsRows(resolveLogistics(shop, variant), locale)
        .map((row) => `${labels.logistics[row.id] ?? row.id}: ${row.value}`)
        .join("; ");
      return {
        sku: resolveVariantSku(shop, variant) || product.id,
        name: pickLocalized(product.name, locale),
        variant: variant ? getVariantDisplayName(variant, locale) : "",
        category,
        subcategory,
        moq: resolveVariantMoq(shop, variant),
        saleMode,
        specs,
        logistics,
      };
    };

    if (variants.length === 0) rows.push(make(null));
    else for (const variant of variants) rows.push(make(variant));
  }
  return rows.sort((a, b) => String(a.sku).localeCompare(String(b.sku)));
}

/** Neutralises spreadsheet formulas: cells starting with = + - @ tab or CR get a leading apostrophe. */
export function safeCell(value: string | number): string | number {
  if (typeof value === "number") return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function table(rows: CatalogExportRow[], labels: CatalogExportLabels) {
  return [
    CATALOG_EXPORT_COLUMNS.map((c) => labels.columns[c]),
    ...rows.map((row) => CATALOG_EXPORT_COLUMNS.map((c) => safeCell(row[c]))),
  ];
}

/** UTF-8 CSV with BOM (Excel-friendly), CRLF line ends. */
export function toCsv(rows: CatalogExportRow[], labels: CatalogExportLabels): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `﻿${table(rows, labels).map((line) => line.map(esc).join(",")).join("\r\n")}\r\n`;
}

export function toXlsx(rows: CatalogExportRow[], labels: CatalogExportLabels): Uint8Array {
  const sheet = XLSX.utils.aoa_to_sheet(table(rows, labels));
  sheet["!cols"] = [14, 36, 18, 20, 20, 8, 12, 48, 48].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Catalog");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Uint8Array;
}

/** `oboya-catalog[-<category>]-YYYY-MM-DD.<ext>` (ASCII only). */
export function catalogFilename(ext: string, categoryKey?: string | null, now = new Date()): string {
  const slug = (categoryKey ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `oboya-catalog${slug ? `-${slug}` : ""}-${now.toISOString().slice(0, 10)}.${ext}`;
}

export type CatalogExportRequest =
  | { ok: true; categoryId: string; country: string }
  | { ok: false; error: "category" | "country" };

/**
 * Canonical cache/lookup params: category alias/slug/id -> category id ("" = whole catalog), country must be
 * "" or an active store country. Unknown category is checked first (-> 404), then country (-> 400).
 */
export function resolveCatalogExportParams(
  category: string,
  country: string,
  categories: SluggableEntity[],
  countries: { code: string; active?: boolean }[]
): CatalogExportRequest {
  const raw = category.trim();
  let categoryId = "";
  if (raw) {
    const id = resolveEntityId(raw, categories);
    if (!id || !categories.some((c) => c.id === id)) return { ok: false, error: "category" };
    categoryId = id;
  }
  const code = country.trim().toUpperCase();
  if (code && !countries.some((c) => c.code.toUpperCase() === code && c.active !== false)) {
    return { ok: false, error: "country" };
  }
  return { ok: true, categoryId, country: code };
}
