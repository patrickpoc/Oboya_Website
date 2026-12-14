import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import type { BulkUpdateCatalog } from "@/lib/cms/bulk-update/types";
import type { BulkEditableField } from "@/lib/cms/bulk-update/types";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { formatFieldValue } from "@/lib/cms/bulk-update/diff";
import { normalizeBoost } from "@/lib/shop/boost";
import { formatPriceInput } from "@/lib/cms/parse-price";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { stripHtmlToPlainText } from "@/lib/cms/sanitize-rich-html.shared";
import { relatedIdsToSkus } from "@/lib/cms/bulk-update/product-refs";

/** "Primary +N" for table cells and change indicators. */
export function primaryPlusCount(labels: string[]): string {
  if (labels.length === 0) return "";
  return labels.length === 1 ? labels[0]! : `${labels[0]} +${labels.length - 1}`;
}

export type LabeledOption = { id: string; name: string };

function labelOf(
  locale: string,
  name: string,
  nameI18n?: Parameters<typeof pickLocalizedLabel>[2]
) {
  return pickLocalizedLabel(locale, name, nameI18n).trim() || name;
}

export function categoryOptions(
  catalog: BulkUpdateCatalog,
  locale = "en"
): LabeledOption[] {
  return catalog.categories.map((category) => ({
    id: category.id,
    name: labelOf(locale, category.name, category.nameI18n),
  }));
}

export function subcategoryOptions(
  catalog: BulkUpdateCatalog,
  categoryId: string | undefined,
  locale = "en"
): LabeledOption[] {
  const category = catalog.categories.find((item) => item.id === categoryId);
  const subs = category
    ? category.subcategories
    : catalog.categories.flatMap((item) => item.subcategories);
  return subs.map((sub) => ({
    id: sub.id,
    name: labelOf(locale, sub.name, sub.nameI18n),
  }));
}

export function filterOptionLabels(
  catalog: BulkUpdateCatalog,
  groupId: string,
  locale = "en"
): LabeledOption[] {
  return (catalog.filterOptions[groupId] ?? []).map((option) => ({
    id: option.id,
    name: labelOf(locale, option.name, option.nameI18n),
  }));
}

export function marketOptions(catalog: BulkUpdateCatalog): LabeledOption[] {
  return catalog.countries.map((country) => ({
    id: country.code,
    name: country.name ? `${country.code} — ${country.name}` : country.code,
  }));
}

/** Resolve a stored id to its display name from the catalog. */
export function resolveCatalogDisplayName(
  catalog: BulkUpdateCatalog,
  kind:
    | "category"
    | "subcategory"
    | "application"
    | "cultures"
    | "certifications"
    | "countryOfOrigin"
    | "market",
  id: string,
  locale = "en"
): string {
  const trimmed = id.trim();
  if (!trimmed) return "";

  switch (kind) {
    case "category": {
      const category = catalog.categories.find((item) => item.id === trimmed);
      return category
        ? labelOf(locale, category.name, category.nameI18n)
        : trimmed;
    }
    case "subcategory": {
      for (const category of catalog.categories) {
        const sub = category.subcategories.find((item) => item.id === trimmed);
        if (sub) return labelOf(locale, sub.name, sub.nameI18n);
      }
      return trimmed;
    }
    case "application":
    case "cultures":
    case "certifications":
    case "countryOfOrigin": {
      const groupId =
        kind === "application"
          ? "applications"
          : kind === "cultures"
            ? "cultures"
            : kind === "certifications"
              ? "certifications"
              : "countriesOfOrigin";
      const option = (catalog.filterOptions[groupId] ?? []).find(
        (item) => item.id === trimmed
      );
      return option ? labelOf(locale, option.name, option.nameI18n) : trimmed;
    }
    case "market": {
      const country = catalog.countries.find((item) => item.code === trimmed);
      return country?.name ? `${country.code} — ${country.name}` : trimmed;
    }
    default:
      return trimmed;
  }
}

/**
 * Ensure current value(s) appear in the option list, labeled with catalog names.
 */
export function withCurrentLabeledOption(
  options: LabeledOption[],
  value: string | undefined | null,
  resolveMissing: (id: string) => string
): LabeledOption[] {
  const id = (value ?? "").trim();
  if (!id) return options;
  if (options.some((option) => option.id === id)) return options;
  return [{ id, name: resolveMissing(id) }, ...options];
}

export function withCurrentLabeledOptions(
  options: LabeledOption[],
  values: string[] | undefined,
  resolveMissing: (id: string) => string
): LabeledOption[] {
  const list = values ?? [];
  const missing = list.filter(
    (id) => id && !options.some((option) => option.id === id)
  );
  if (missing.length === 0) return options;
  return [
    ...missing.map((id) => ({ id, name: resolveMissing(id) })),
    ...options,
  ];
}

/** Human-readable value for change indicators / review UI. */
export function formatFieldDisplayValue(
  field: BulkEditableField,
  product: CmsProduct,
  catalog: BulkUpdateCatalog,
  locale = "en",
  variantId?: string | null
): string {
  switch (field) {
    case "moq":
      return String(product.moq ?? "");
    case "categoryId":
      return normalizeTaxonomy(product)
        .categoryIds.map((id) => resolveCatalogDisplayName(catalog, "category", id, locale))
        .join("; ");
    case "subcategoryId":
      return normalizeTaxonomy(product)
        .subcategoryIds.map((id) => resolveCatalogDisplayName(catalog, "subcategory", id, locale))
        .join("; ");
    case "descEn":
    case "descPt":
    case "descEs":
    case "descZh": {
      const text = stripHtmlToPlainText(formatFieldValue(field, product, variantId));
      return text.length > 80 ? `${text.slice(0, 80)}…` : text;
    }
    case "relatedProductIds":
      return relatedIdsToSkus(product.relatedProductIds, catalog.productRefs).join("; ");
    case "application":
      return (product.application ?? [])
        .map((id) =>
          resolveCatalogDisplayName(catalog, "application", id, locale)
        )
        .join("; ");
    case "cultures":
      return (product.cultures ?? [])
        .map((id) => resolveCatalogDisplayName(catalog, "cultures", id, locale))
        .join("; ");
    case "certifications":
      return (product.certifications ?? [])
        .map((id) =>
          resolveCatalogDisplayName(catalog, "certifications", id, locale)
        )
        .join("; ");
    case "countryOfOrigin":
      return resolveCatalogDisplayName(
        catalog,
        "countryOfOrigin",
        product.countryOfOrigin || "",
        locale
      );
    case "enabledCountries": {
      const map = product.enabledCountries ?? product.availability ?? {};
      return Object.entries(map)
        .filter(([, enabled]) => enabled)
        .map(([code]) =>
          resolveCatalogDisplayName(catalog, "market", code, locale)
        )
        .sort()
        .join("; ");
    }
    case "status":
      return product.status === "published" ? "Yes" : "No";
    case "saleMode":
      return product.saleMode === "quote" ? "On request (RFQ)" : "In stock";
    case "boost":
      return String(normalizeBoost(product.boost));
    case "priceUsd":
      return formatPriceInput(product.prices?.USD, "USD");
    case "priceBrl":
      return formatPriceInput(product.prices?.BRL, "BRL");
    case "priceEur":
      return formatPriceInput(product.prices?.EUR, "EUR");
    case "defaultColor":
      return product.defaultColor || "";
    case "defaultColorNameEn":
      return product.defaultColorName?.en || "";
    case "defaultColorNamePt":
      return product.defaultColorName?.["pt-BR"] || "";
    case "defaultColorNameEs":
      return product.defaultColorName?.es || "";
    case "defaultColorNameZh":
      return product.defaultColorName?.["zh-CN"] || "";
    case "nameEn":
    case "namePt":
    case "nameEs":
    case "nameZh":
    case "shortEn":
    case "shortPt":
    case "shortEs":
    case "shortZh":
    case "videos":
    case "defaultSwatchLabel":
    case "logistics":
    case "variantLogistics":
    case "variantSwatchType":
    case "variantSwatchLabel":
    case "variantSku":
    case "variantColor":
    case "variantNameEn":
    case "variantNamePt":
    case "variantNameEs":
    case "variantNameZh":
    case "variantImage":
    case "variantSortOrder":
      return formatFieldValue(field, product, variantId);
    case "variantMoq": {
      const variant = (product.colorVariants ?? []).find(
        (item) => item.id === variantId
      );
      return String(variant?.moq ?? "");
    }
    case "variantPriceUsd": {
      const variant = (product.colorVariants ?? []).find(
        (item) => item.id === variantId
      );
      return formatPriceInput(variant?.prices?.USD, "USD");
    }
    case "variantPriceBrl": {
      const variant = (product.colorVariants ?? []).find(
        (item) => item.id === variantId
      );
      return formatPriceInput(variant?.prices?.BRL, "BRL");
    }
    case "variantPriceEur": {
      const variant = (product.colorVariants ?? []).find(
        (item) => item.id === variantId
      );
      return formatPriceInput(variant?.prices?.EUR, "EUR");
    }
    default:
      return "";
  }
}
