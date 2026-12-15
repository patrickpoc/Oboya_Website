import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { CmsStatus } from "@/lib/cms/types";
import { normalizeImageColorIds } from "@/lib/shop/color-variants";
import { withAlignedImages } from "@/lib/cms/bulk-import/images";
import { createEmptyImportProduct } from "@/lib/cms/bulk-import/empty-product";
import type {
  ImportEditableField,
  ImportProductPatch,
  ImportWorkspaceRow,
} from "@/lib/cms/bulk-import/types";
import { IMPORT_EDITABLE_FIELDS } from "@/lib/cms/bulk-import/types";
import { applyTaxonomyPatch } from "@/lib/cms/bulk-update/diff";
import { logisticsFingerprint } from "@/lib/shop/product-logistics";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";

function sameOrdered(a: string[] | undefined, b: string[] | undefined): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function nameFingerprint(product: CmsProduct): string {
  return ["en", "pt-BR", "es", "zh-CN"]
    .map((locale) => product.name?.[locale as keyof typeof product.name] ?? "")
    .join("|");
}

const LOCALES = ["en", "pt-BR", "es", "zh-CN"] as const;

function shortFingerprint(product: CmsProduct): string {
  return LOCALES.map((locale) => product.shortDescription?.[locale] ?? "").join("|");
}

function imagesFingerprint(product: CmsProduct): string {
  return (product.images ?? []).map((url) => url?.trim() ?? "").filter(Boolean).join("|");
}

export function getImportChangedFields(
  original: CmsProduct,
  pending: CmsProduct
): ImportEditableField[] {
  const changed: ImportEditableField[] = [];
  for (const field of IMPORT_EDITABLE_FIELDS) {
    switch (field) {
      case "sku":
        if ((original.sku ?? "") !== (pending.sku ?? "")) changed.push(field);
        break;
      case "name":
        if (nameFingerprint(original) !== nameFingerprint(pending)) changed.push(field);
        break;
      case "moq":
        if (Number(original.moq ?? 0) !== Number(pending.moq ?? 0)) changed.push(field);
        break;
      case "boost":
        if (Number(original.boost ?? 0) !== Number(pending.boost ?? 0)) changed.push(field);
        break;
      case "categoryId":
        if (!sameOrdered(normalizeTaxonomy(original).categoryIds, normalizeTaxonomy(pending).categoryIds)) {
          changed.push(field);
        }
        break;
      case "subcategoryId":
        if (
          !sameOrdered(
            normalizeTaxonomy(original).subcategoryIds,
            normalizeTaxonomy(pending).subcategoryIds
          )
        ) {
          changed.push(field);
        }
        break;
      case "description":
        if (LOCALES.some((l) => (original.description?.[l] ?? "") !== (pending.description?.[l] ?? ""))) {
          changed.push(field);
        }
        break;
      case "relatedProductIds":
        if (!sameOrdered(original.relatedProductIds, pending.relatedProductIds)) changed.push(field);
        break;
      case "videos":
        if (
          !sameOrdered(
            (original.videos ?? []).map((v) => v.url),
            (pending.videos ?? []).map((v) => v.url)
          )
        ) {
          changed.push(field);
        }
        break;
      case "defaultSwatchLabel":
        if ((original.defaultSwatchLabel ?? "") !== (pending.defaultSwatchLabel ?? "")) {
          changed.push(field);
        }
        break;
      case "logistics":
        if (logisticsFingerprint(original.logistics) !== logisticsFingerprint(pending.logistics)) {
          changed.push(field);
        }
        break;
      case "shortDescription":
        if (shortFingerprint(original) !== shortFingerprint(pending)) changed.push(field);
        break;
      case "images":
        if (imagesFingerprint(original) !== imagesFingerprint(pending)) changed.push(field);
        break;
      case "priceUsd":
        if (Number(original.prices?.USD ?? 0) !== Number(pending.prices?.USD ?? 0)) {
          changed.push(field);
        }
        break;
      case "priceBrl":
        if (Number(original.prices?.BRL ?? 0) !== Number(pending.prices?.BRL ?? 0)) {
          changed.push(field);
        }
        break;
      case "priceEur":
        if (Number(original.prices?.EUR ?? 0) !== Number(pending.prices?.EUR ?? 0)) {
          changed.push(field);
        }
        break;
      case "stockQuantity":
        if (Number(original.stockQuantity ?? 0) !== Number(pending.stockQuantity ?? 0)) {
          changed.push(field);
        }
        break;
      case "unlimitedStock":
        if (Boolean(original.unlimitedStock) !== Boolean(pending.unlimitedStock)) {
          changed.push(field);
        }
        break;
      case "status":
        if ((original.status ?? "draft") !== (pending.status ?? "draft")) changed.push(field);
        break;
      default:
        break;
    }
  }
  return changed;
}

export function createImportWorkspaceRow(product: CmsProduct): ImportWorkspaceRow {
  const baseline = createEmptyImportProduct({
    id: product.id,
    categoryId: product.categoryId,
    subcategoryId: product.subcategoryId,
  });
  const original: CmsProduct = {
    ...baseline,
    id: product.id,
    enabledCountries: product.enabledCountries ?? baseline.enabledCountries,
    availability: product.availability ?? baseline.availability,
  };
  return {
    productId: product.id,
    original,
    pending: product,
    changedFields: getImportChangedFields(original, product),
  };
}

export function refreshImportChangedFields(row: ImportWorkspaceRow): ImportWorkspaceRow {
  return {
    ...row,
    changedFields: getImportChangedFields(row.original, row.pending),
  };
}

export function applyImportPatch(
  product: CmsProduct,
  patch: ImportProductPatch
): CmsProduct {
  const next: CmsProduct = {
    ...product,
    name: { ...product.name },
    shortDescription: { ...product.shortDescription },
    prices: { ...product.prices },
  };

  if (patch.sku !== undefined) {
    const sku = patch.sku.trim();
    next.sku = patch.sku;
    next.id = sku || next.id;
  }
  if (patch.nameEn !== undefined) next.name = { ...next.name, en: patch.nameEn };
  if (patch.namePt !== undefined) next.name = { ...next.name, "pt-BR": patch.namePt };
  if (patch.moq !== undefined) next.moq = patch.moq;
  applyTaxonomyPatch(next, patch);
  const shortKeys = [
    ["shortEn", "en"],
    ["shortPt", "pt-BR"],
    ["shortEs", "es"],
    ["shortZh", "zh-CN"],
  ] as const;
  for (const [key, locale] of shortKeys) {
    if (patch[key] !== undefined) {
      next.shortDescription = { ...next.shortDescription, [locale]: patch[key] };
    }
  }
  if (patch.images !== undefined) {
    // Slot i of the patch is slot i of the current list: a color list follows its image
    // when blanks are dropped, so assignments never slide onto another picture.
    const colors = normalizeImageColorIds(next.imageColorIds, patch.images.length);
    const kept = patch.images
      .map((url, index) => ({ url: url?.trim() ?? "", ids: colors[index] ?? [] }))
      .filter((slot) => slot.url);
    Object.assign(
      next,
      withAlignedImages(
        kept.map((slot) => slot.url),
        kept.map((slot) => slot.ids)
      )
    );
  }
  if (patch.priceUsd !== undefined) {
    next.prices = { ...next.prices, USD: patch.priceUsd ?? 0 };
  }
  if (patch.priceBrl !== undefined) {
    next.prices = { ...next.prices, BRL: patch.priceBrl ?? 0 };
  }
  if (patch.priceEur !== undefined) {
    next.prices = { ...next.prices, EUR: patch.priceEur ?? 0 };
  }
  if (patch.stockQuantity !== undefined) next.stockQuantity = patch.stockQuantity;
  if (patch.unlimitedStock !== undefined) next.unlimitedStock = patch.unlimitedStock;
  if (patch.status !== undefined) next.status = patch.status as CmsStatus;

  return next;
}
