import "server-only";
import { unstable_cache } from "next/cache";
import { getTranslations } from "next-intl/server";
import { CATALOG_TAG, PUBLIC_DATA_REVALIDATE_SECONDS } from "@/lib/cms/cache-tags";
import { readMarketplaceCurrencies, readMarketplaceShopConfig } from "@/lib/cms/server/marketplace-config.server";
import type { CatalogDownloadFormat } from "@/lib/cms/shop-config/types";
import { readShopSeoCatalog } from "@/lib/shop/catalog-server";
import {
  buildCatalogRows,
  resolveCatalogExportParams,
  type CatalogExportRequest,
  CATALOG_EXPORT_COLUMNS,
  type CatalogExportLabels,
  type CatalogExportRow,
} from "@/lib/shop/catalog-export";
import { entityPublicKey } from "@/lib/shop/filter-groups";

/** True when the master switch and that format's switch are both on (old configs normalize to off). */
export async function isCatalogDownloadEnabled(format: CatalogDownloadFormat): Promise<boolean> {
  const { catalogDownload } = await readMarketplaceShopConfig();
  return catalogDownload.enabled && catalogDownload[format];
}

export type CatalogExportData = {
  rows: CatalogExportRow[];
  labels: CatalogExportLabels;
  title: string;
  /** Public key of the category, "" for the whole catalog. */
  categoryKey: string;
  categoryName: string;
  /** False when `category` matched nothing. */
  found: boolean;
};

/** Canonical (categoryId, country) or the reason it is invalid. */
export async function resolveCatalogExportRequest(
  category: string,
  country: string
): Promise<CatalogExportRequest> {
  const [{ categories }, { countries }] = await Promise.all([readShopSeoCatalog(), readMarketplaceCurrencies()]);
  return resolveCatalogExportParams(category, country, categories, countries);
}

async function build(locale: string, categoryId: string, country: string): Promise<CatalogExportData> {
  const [{ products, categories }, t] = await Promise.all([
    readShopSeoCatalog(),
    getTranslations({ locale, namespace: "shop" }),
  ]);
  const match = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  const labels: CatalogExportLabels = {
    columns: Object.fromEntries(
      CATALOG_EXPORT_COLUMNS.map((c) => [c, t(`catalogExport.columns.${c}`)])
    ) as CatalogExportLabels["columns"],
    saleMode: { stock: t("compare.saleModeStock"), quote: t("compare.saleModeQuote") },
    logistics: Object.fromEntries(
      ["unitsPerCase", "casesPerPallet", "caseSize", "caseWeight", "caseVolume", "palletType", "palletSize", "palletWeight", "palletVolume", "hsCode", "origin"].map(
        (k) => [k, t(`pdp.logistics.${k}`)]
      )
    ),
  };
  return {
    rows: buildCatalogRows(products, categories, {
      locale,
      labels,
      categoryId: match?.id ?? null,
      countryCode: country || null,
    }),
    labels,
    title: t("catalogExport.title"),
    categoryKey: match ? entityPublicKey(match) : "",
    categoryName: match?.nameI18n?.[locale as "en"] || match?.nameI18n?.en || match?.name || "",
    found: !categoryId || Boolean(match),
  };
}

/** Cached on the catalog tag, keyed by (locale, canonical categoryId | "", country). Resolve with `resolveCatalogExportRequest` first. */
export const loadCatalogExport = unstable_cache(build, ["catalog-export"], {
  tags: [CATALOG_TAG],
  revalidate: PUBLIC_DATA_REVALIDATE_SECONDS,
});
