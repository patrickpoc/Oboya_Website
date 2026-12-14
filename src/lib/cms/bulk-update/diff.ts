import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { expandSkuGroup } from "@/lib/cms/admin-sku-lookup";
import {
  BULK_PARENT_COLOR_FIELDS,
  BULK_PARENT_CONTENT_FIELDS,
  BULK_PARENT_PRICE_FIELDS,
  BULK_PARENT_TAXONOMY_FIELDS,
  BULK_VARIANT_FIELDS,
  type BulkEditableField,
  type BulkProductPatch,
  type BulkSkuRowKind,
  type BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import {
  isLogisticsEmpty,
  logisticsFingerprint,
  logisticsSummary,
  mergeLogistics,
  normalizeLogistics,
} from "@/lib/shop/product-logistics";
import { normalizeBoost } from "@/lib/shop/boost";
import type { ProductColorVariant } from "@/lib/shop/types";
import { normalizeColorVariants, normalizeLocalizedColorName } from "@/lib/shop/color-variants";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { normalizeProductVideos, parseVideoUrl } from "@/lib/shop/product-videos";
import type { ProductVideo } from "@/lib/shop/types";

type TextLocale = "en" | "pt-BR" | "es" | "zh-CN";
type TextKind = "name" | "shortDescription" | "description";

/** Spreadsheet/patch field -> [product text key, locale]. */
export const BULK_TEXT_FIELDS = {
  nameEn: ["name", "en"],
  namePt: ["name", "pt-BR"],
  nameEs: ["name", "es"],
  nameZh: ["name", "zh-CN"],
  shortEn: ["shortDescription", "en"],
  shortPt: ["shortDescription", "pt-BR"],
  shortEs: ["shortDescription", "es"],
  shortZh: ["shortDescription", "zh-CN"],
  descEn: ["description", "en"],
  descPt: ["description", "pt-BR"],
  descEs: ["description", "es"],
  descZh: ["description", "zh-CN"],
} as const satisfies Record<string, readonly [TextKind, TextLocale]>;

export type BulkTextField = keyof typeof BULK_TEXT_FIELDS;

export function isBulkTextField(field: string): field is BulkTextField {
  return field in BULK_TEXT_FIELDS;
}

export function bulkTextValue(product: CmsProduct, field: BulkTextField): string {
  const [kind, locale] = BULK_TEXT_FIELDS[field];
  return product[kind]?.[locale] ?? "";
}

function sameOrdered(a: string[] | undefined, b: string[] | undefined): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function videoUrls(product: Pick<CmsProduct, "videos">): string[] {
  return (product.videos ?? []).map((video) => video.url);
}

function sameStringArray(a: string[] | undefined, b: string[] | undefined): boolean {
  const left = [...(a ?? [])].map(String).sort();
  const right = [...(b ?? [])].map(String).sort();
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function sameCountryMap(
  a: Record<string, boolean> | undefined,
  b: Record<string, boolean> | undefined
): boolean {
  const left = a ?? {};
  const right = b ?? {};
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (Boolean(left[key]) !== Boolean(right[key])) return false;
  }
  return true;
}

function priceValue(
  prices: CmsProduct["prices"] | ProductColorVariant["prices"] | undefined,
  code: "USD" | "BRL" | "EUR"
): number {
  const value = prices?.[code];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

type NameLocale = "en" | "pt-BR" | "es" | "zh-CN";

/** Localized color name; English falls back to the legacy `name` field. */
export function variantName(
  variant: Pick<ProductColorVariant, "name" | "nameI18n">,
  locale: NameLocale
): string {
  const value = variant.nameI18n?.[locale];
  if (typeof value === "string" && (value || locale !== "en")) return value;
  return locale === "en" ? variant.name || "" : "";
}

export function swatchTypeOf(variant: Pick<ProductColorVariant, "swatchType">): "color" | "label" {
  return variant.swatchType === "label" ? "label" : "color";
}

function findVariant(
  product: CmsProduct,
  variantId: string | null | undefined
): ProductColorVariant | null {
  if (!variantId) return null;
  return (product.colorVariants ?? []).find((variant) => variant.id === variantId) ?? null;
}

export function workspaceRowId(
  productId: string,
  variantId: string | null
): string {
  return variantId ? `${productId}::${variantId}` : productId;
}

export function isBulkFieldEqual(
  field: BulkEditableField,
  original: CmsProduct,
  pending: CmsProduct,
  variantId?: string | null
): boolean {
  switch (field) {
    case "moq":
      return Number(original.moq) === Number(pending.moq);
    case "categoryId":
      return sameOrdered(
        normalizeTaxonomy(original).categoryIds,
        normalizeTaxonomy(pending).categoryIds
      );
    case "subcategoryId":
      return sameOrdered(
        normalizeTaxonomy(original).subcategoryIds,
        normalizeTaxonomy(pending).subcategoryIds
      );
    case "nameEn":
    case "namePt":
    case "nameEs":
    case "nameZh":
    case "shortEn":
    case "shortPt":
    case "shortEs":
    case "shortZh":
    case "descEn":
    case "descPt":
    case "descEs":
    case "descZh":
      return bulkTextValue(original, field) === bulkTextValue(pending, field);
    case "relatedProductIds":
      return sameOrdered(original.relatedProductIds, pending.relatedProductIds);
    case "videos":
      return sameOrdered(videoUrls(original), videoUrls(pending));
    case "defaultSwatchLabel":
      return (original.defaultSwatchLabel || "") === (pending.defaultSwatchLabel || "");
    case "logistics":
      return logisticsFingerprint(original.logistics) === logisticsFingerprint(pending.logistics);
    case "application":
      return sameStringArray(original.application, pending.application);
    case "cultures":
      return sameStringArray(original.cultures, pending.cultures);
    case "certifications":
      return sameStringArray(original.certifications, pending.certifications);
    case "countryOfOrigin":
      return (original.countryOfOrigin || "") === (pending.countryOfOrigin || "");
    case "enabledCountries":
      return sameCountryMap(
        original.enabledCountries ?? original.availability,
        pending.enabledCountries ?? pending.availability
      );
    case "status":
      return original.status === pending.status;
    case "saleMode":
      return (original.saleMode ?? "stock") === (pending.saleMode ?? "stock");
    case "boost":
      return normalizeBoost(original.boost) === Number(pending.boost ?? 0);
    case "priceUsd":
      return priceValue(original.prices, "USD") === priceValue(pending.prices, "USD");
    case "priceBrl":
      return priceValue(original.prices, "BRL") === priceValue(pending.prices, "BRL");
    case "priceEur":
      return priceValue(original.prices, "EUR") === priceValue(pending.prices, "EUR");
    case "defaultColor":
      return (original.defaultColor || "") === (pending.defaultColor || "");
    case "defaultColorNameEn":
      return (
        (original.defaultColorName?.en || "") === (pending.defaultColorName?.en || "")
      );
    case "defaultColorNamePt":
      return (
        (original.defaultColorName?.["pt-BR"] || "") ===
        (pending.defaultColorName?.["pt-BR"] || "")
      );
    case "defaultColorNameEs":
      return (
        (original.defaultColorName?.es || "") === (pending.defaultColorName?.es || "")
      );
    case "defaultColorNameZh":
      return (
        (original.defaultColorName?.["zh-CN"] || "") ===
        (pending.defaultColorName?.["zh-CN"] || "")
      );
    case "variantSku":
    case "variantColor":
    case "variantNameEn":
    case "variantNamePt":
    case "variantNameEs":
    case "variantNameZh":
    case "variantImage":
    case "variantSortOrder":
    case "variantSwatchType":
    case "variantSwatchLabel":
    case "variantMoq":
    case "variantPriceUsd":
    case "variantPriceBrl":
    case "variantPriceEur":
    case "variantLogistics": {
      const before = findVariant(original, variantId);
      const after = findVariant(pending, variantId);
      if (!before && !after) return true;
      if (!before || !after) return false;
      switch (field) {
        case "variantSku":
          return (before.sku || "") === (after.sku || "");
        case "variantColor":
          return (before.color || "") === (after.color || "");
        case "variantNameEn":
          return variantName(before, "en") === variantName(after, "en");
        case "variantNamePt":
          return variantName(before, "pt-BR") === variantName(after, "pt-BR");
        case "variantNameEs":
          return variantName(before, "es") === variantName(after, "es");
        case "variantNameZh":
          return variantName(before, "zh-CN") === variantName(after, "zh-CN");
        case "variantImage":
          return (before.image || "") === (after.image || "");
        case "variantSortOrder":
          return Number(before.sortOrder ?? 0) === Number(after.sortOrder ?? 0);
        case "variantSwatchType":
          return swatchTypeOf(before) === swatchTypeOf(after);
        case "variantSwatchLabel":
          return (before.swatchLabel || "") === (after.swatchLabel || "");
        case "variantMoq":
          return Number(before.moq ?? 1) === Number(after.moq ?? 1);
        case "variantPriceUsd":
          return priceValue(before.prices, "USD") === priceValue(after.prices, "USD");
        case "variantPriceBrl":
          return priceValue(before.prices, "BRL") === priceValue(after.prices, "BRL");
        case "variantPriceEur":
          return priceValue(before.prices, "EUR") === priceValue(after.prices, "EUR");
        case "variantLogistics":
          return logisticsFingerprint(before.logistics) === logisticsFingerprint(after.logistics);
        default:
          return true;
      }
    }
    default:
      return true;
  }
}

function fieldsForKind(kind: BulkSkuRowKind): readonly BulkEditableField[] {
  if (kind === "parent") {
    return [
      ...BULK_PARENT_TAXONOMY_FIELDS,
      ...BULK_PARENT_CONTENT_FIELDS,
      ...BULK_PARENT_PRICE_FIELDS,
      ...BULK_PARENT_COLOR_FIELDS,
    ];
  }
  return [...BULK_VARIANT_FIELDS];
}

export function getChangedFields(
  original: CmsProduct,
  pending: CmsProduct,
  options?: { kind?: BulkSkuRowKind; variantId?: string | null }
): BulkEditableField[] {
  const kind = options?.kind ?? "parent";
  const variantId = options?.variantId ?? null;
  return fieldsForKind(kind).filter(
    (field) => !isBulkFieldEqual(field, original, pending, variantId)
  );
}

/** True when the shared pending document differs from original in any persistable way. */
export function productHasPendingChanges(
  original: CmsProduct,
  pending: CmsProduct
): boolean {
  if (getChangedFields(original, pending, { kind: "parent" }).length > 0) {
    return true;
  }
  const originalVariants = original.colorVariants ?? [];
  const pendingVariants = pending.colorVariants ?? [];
  if (originalVariants.length !== pendingVariants.length) return true;
  for (const variant of pendingVariants) {
    if (
      getChangedFields(original, pending, {
        kind: "variant",
        variantId: variant.id,
      }).length > 0
    ) {
      return true;
    }
  }
  return JSON.stringify(originalVariants) !== JSON.stringify(pendingVariants);
}

function setCurrencyPrice(
  prices: CmsProduct["prices"],
  code: "USD" | "BRL" | "EUR",
  value: number | null | undefined
): CmsProduct["prices"] {
  const next = { ...prices };
  if (value === null || value === undefined) {
    delete next[code];
  } else {
    next[code] = value;
  }
  return next;
}

function applyVariantPatch(
  variant: ProductColorVariant,
  patch: BulkProductPatch
): ProductColorVariant {
  const next: ProductColorVariant = {
    ...variant,
    nameI18n: normalizeLocalizedColorName(variant.nameI18n, variant.name),
    prices: { ...variant.prices },
  };

  if (patch.variantSku !== undefined) next.sku = patch.variantSku;
  if (patch.variantColor !== undefined) next.color = patch.variantColor;
  if (patch.variantImage !== undefined) next.image = patch.variantImage;
  if (patch.variantSortOrder !== undefined) next.sortOrder = patch.variantSortOrder;
  if (patch.variantSwatchType !== undefined) {
    if (patch.variantSwatchType === "label") next.swatchType = "label";
    else delete next.swatchType;
  }
  if (patch.variantSwatchLabel !== undefined) next.swatchLabel = patch.variantSwatchLabel;
  const nameKeys = [
    ["variantNameEn", "en"],
    ["variantNamePt", "pt-BR"],
    ["variantNameEs", "es"],
    ["variantNameZh", "zh-CN"],
  ] as const;
  for (const [key, locale] of nameKeys) {
    const value = patch[key];
    if (value === undefined) continue;
    next.nameI18n = { ...next.nameI18n, [locale]: value };
    // `name` mirrors the English label (legacy readers).
    if (locale === "en") next.name = value;
  }
  if (patch.variantLogistics !== undefined) {
    const merged = mergeLogistics(next.logistics, patch.variantLogistics);
    if (isLogisticsEmpty(merged)) delete next.logistics;
    else next.logistics = merged;
  }
  if (patch.variantMoq !== undefined) {
    const moq = Number(patch.variantMoq);
    next.moq = Number.isFinite(moq) && moq >= 1 ? Math.floor(moq) : 1;
  }
  if (patch.variantPriceUsd !== undefined) {
    next.prices = setCurrencyPrice(next.prices, "USD", patch.variantPriceUsd);
  }
  if (patch.variantPriceBrl !== undefined) {
    next.prices = setCurrencyPrice(next.prices, "BRL", patch.variantPriceBrl);
  }
  if (patch.variantPriceEur !== undefined) {
    next.prices = setCurrencyPrice(next.prices, "EUR", patch.variantPriceEur);
  }

  return next;
}

/** Lists win when sent; a lone single field replaces the primary and keeps the other entries. */
function nextTaxonomyList(
  current: string[],
  list: string[] | undefined,
  primary: string | undefined
): string[] | undefined {
  if (list !== undefined) return Array.from(new Set(list.map((id) => id.trim()).filter(Boolean)));
  if (primary === undefined) return undefined;
  const head = primary.trim();
  if (!head) return [];
  return Array.from(new Set([head, ...current.slice(1)]));
}

export function applyTaxonomyPatch(
  next: CmsProduct,
  patch: Pick<BulkProductPatch, "categoryId" | "subcategoryId" | "categoryIds" | "subcategoryIds">
) {
  if (
    patch.categoryId === undefined &&
    patch.subcategoryId === undefined &&
    patch.categoryIds === undefined &&
    patch.subcategoryIds === undefined
  ) {
    return;
  }
  const current = normalizeTaxonomy(next);
  const categoryIds = nextTaxonomyList(current.categoryIds, patch.categoryIds, patch.categoryId);
  const subcategoryIds = nextTaxonomyList(
    current.subcategoryIds,
    patch.subcategoryIds,
    patch.subcategoryId
  );
  if (categoryIds) {
    next.categoryIds = categoryIds;
    next.categoryId = categoryIds[0] ?? "";
  }
  if (subcategoryIds) {
    next.subcategoryIds = subcategoryIds;
    next.subcategoryId = subcategoryIds[0] ?? "";
  }
}

function applyContentPatch(next: CmsProduct, patch: BulkProductPatch) {
  for (const field of Object.keys(BULK_TEXT_FIELDS) as BulkTextField[]) {
    const value = patch[field];
    if (value === undefined) continue;
    const [kind, locale] = BULK_TEXT_FIELDS[field];
    next[kind] = { ...next[kind], [locale]: value };
  }
  if (patch.relatedProductIds !== undefined) {
    next.relatedProductIds = Array.from(
      new Set(patch.relatedProductIds.filter((id) => id && id !== next.id))
    );
  }
  if (patch.videoUrls !== undefined) {
    const existing = new Map((next.videos ?? []).map((video) => [video.url, video]));
    const videos: ProductVideo[] = [];
    const invalid: string[] = [];
    patch.videoUrls.forEach((raw, index) => {
      const parsed = parseVideoUrl(raw);
      if (!parsed.ok) {
        // Never create an entry from a URL that failed parsing; validation reports it.
        invalid.push(raw.trim().slice(0, 80));
        return;
      }
      videos.push(
        existing.get(parsed.url) ?? {
          id: `video-${index}-${Date.now().toString(36)}`,
          kind: parsed.kind,
          url: parsed.url,
        }
      );
    });
    next.videos = videos;
    if (invalid.length > 0) INVALID_VIDEO_URLS.set(next, invalid);
  }
  if (patch.defaultSwatchLabel !== undefined) next.defaultSwatchLabel = patch.defaultSwatchLabel;
}

/** Raw video URLs a patch tried to add that failed `parseVideoUrl` (reported by validation). */
const INVALID_VIDEO_URLS = new WeakMap<object, string[]>();
export function getInvalidVideoUrls(product: object): string[] {
  return INVALID_VIDEO_URLS.get(product) ?? [];
}

export type TaxonomyOp = {
  kind: "category" | "subcategory";
  mode: "set" | "add" | "remove";
  ids: string[];
};

/** Patch for "set / add / remove categories" column actions; the first entry stays primary. */
export function taxonomyOpsPatch(product: CmsProduct, ops: TaxonomyOp[]): BulkProductPatch {
  const patch: BulkProductPatch = {};
  const current = normalizeTaxonomy(product);
  for (const op of ops) {
    const key = op.kind === "category" ? "categoryIds" : "subcategoryIds";
    const base = patch[key] ?? (op.kind === "category" ? current.categoryIds : current.subcategoryIds);
    patch[key] = Array.from(
      new Set(
        op.mode === "set"
          ? op.ids
          : op.mode === "add"
            ? [...base, ...op.ids]
            : base.filter((id) => !op.ids.includes(id))
      )
    );
  }
  return patch;
}

export function applyPatchToProduct(
  product: CmsProduct,
  patch: BulkProductPatch,
  variantId?: string | null
): CmsProduct {
  const next: CmsProduct = {
    ...product,
    prices: { ...product.prices },
    defaultColorName: normalizeLocalizedColorName(product.defaultColorName),
    colorVariants: [...(product.colorVariants ?? [])],
  };

  if (patch.moq !== undefined) next.moq = patch.moq;
  if (patch.logistics !== undefined) next.logistics = mergeLogistics(next.logistics, patch.logistics);
  applyTaxonomyPatch(next, patch);
  applyContentPatch(next, patch);
  if (patch.application !== undefined) next.application = [...patch.application];
  if (patch.cultures !== undefined) next.cultures = [...patch.cultures];
  if (patch.certifications !== undefined) next.certifications = [...patch.certifications];
  if (patch.countryOfOrigin !== undefined) next.countryOfOrigin = patch.countryOfOrigin;
  if (patch.enabledCountries !== undefined) {
    next.enabledCountries = { ...patch.enabledCountries };
    next.availability = { ...patch.enabledCountries };
  }
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.saleMode !== undefined) next.saleMode = patch.saleMode;
  if (patch.boost !== undefined) next.boost = patch.boost;
  if (patch.priceUsd !== undefined) {
    next.prices = setCurrencyPrice(next.prices, "USD", patch.priceUsd);
  }
  if (patch.priceBrl !== undefined) {
    next.prices = setCurrencyPrice(next.prices, "BRL", patch.priceBrl);
  }
  if (patch.priceEur !== undefined) {
    next.prices = setCurrencyPrice(next.prices, "EUR", patch.priceEur);
  }
  if (patch.defaultColor !== undefined) next.defaultColor = patch.defaultColor;
  if (patch.defaultColorNameEn !== undefined) {
    next.defaultColorName = {
      ...next.defaultColorName,
      en: patch.defaultColorNameEn,
    };
  }
  if (patch.defaultColorNamePt !== undefined) {
    next.defaultColorName = {
      ...next.defaultColorName,
      "pt-BR": patch.defaultColorNamePt,
    };
  }

  if (patch.defaultColorNameEs !== undefined) {
    next.defaultColorName = { ...next.defaultColorName, es: patch.defaultColorNameEs };
  }
  if (patch.defaultColorNameZh !== undefined) {
    next.defaultColorName = { ...next.defaultColorName, "zh-CN": patch.defaultColorNameZh };
  }

  const hasVariantPatch = BULK_VARIANT_FIELDS.some(
    (field) => patch[field] !== undefined
  );
  if (hasVariantPatch && variantId) {
    next.colorVariants = next.colorVariants.map((variant) =>
      variant.id === variantId ? applyVariantPatch(variant, patch) : variant
    );
  }

  return next;
}

/** Build a patch containing only parent taxonomy/price fields that differ from original. */
export function buildPatchFromPending(
  original: CmsProduct,
  pending: CmsProduct
): BulkProductPatch {
  const patch: BulkProductPatch = {};
  const changed = getChangedFields(original, pending, { kind: "parent" });

  for (const field of changed) {
    switch (field) {
      case "moq":
        patch.moq = pending.moq;
        break;
      case "categoryId":
        patch.categoryIds = [...normalizeTaxonomy(pending).categoryIds];
        break;
      case "subcategoryId":
        patch.subcategoryIds = [...normalizeTaxonomy(pending).subcategoryIds];
        break;
      case "nameEn":
      case "namePt":
      case "nameEs":
      case "nameZh":
      case "shortEn":
      case "shortPt":
      case "shortEs":
      case "shortZh":
      case "descEn":
      case "descPt":
      case "descEs":
      case "descZh":
        patch[field] = bulkTextValue(pending, field);
        break;
      case "relatedProductIds":
        patch.relatedProductIds = [...(pending.relatedProductIds ?? [])];
        break;
      case "videos":
        patch.videoUrls = videoUrls(pending);
        break;
      case "defaultSwatchLabel":
        patch.defaultSwatchLabel = pending.defaultSwatchLabel ?? "";
        break;
      case "logistics":
        patch.logistics = normalizeLogistics(pending.logistics) as Record<string, unknown>;
        break;
      case "application":
        patch.application = [...pending.application];
        break;
      case "cultures":
        patch.cultures = [...pending.cultures];
        break;
      case "certifications":
        patch.certifications = [...pending.certifications];
        break;
      case "countryOfOrigin":
        patch.countryOfOrigin = pending.countryOfOrigin;
        break;
      case "enabledCountries":
        patch.enabledCountries = {
          ...(pending.enabledCountries ?? pending.availability),
        };
        break;
      case "status":
        patch.status = pending.status;
        break;
      case "saleMode":
        patch.saleMode = pending.saleMode ?? "stock";
        break;
      case "boost":
        patch.boost = Number(pending.boost ?? 0);
        break;
      case "priceUsd":
        patch.priceUsd = pending.prices?.USD ?? null;
        break;
      case "priceBrl":
        patch.priceBrl = pending.prices?.BRL ?? null;
        break;
      case "priceEur":
        patch.priceEur = pending.prices?.EUR ?? null;
        break;
      case "defaultColor":
        patch.defaultColor = pending.defaultColor ?? "";
        break;
      case "defaultColorNameEn":
        patch.defaultColorNameEn = pending.defaultColorName?.en ?? "";
        break;
      case "defaultColorNamePt":
        patch.defaultColorNamePt = pending.defaultColorName?.["pt-BR"] ?? "";
        break;
      case "defaultColorNameEs":
        patch.defaultColorNameEs = pending.defaultColorName?.es ?? "";
        break;
      case "defaultColorNameZh":
        patch.defaultColorNameZh = pending.defaultColorName?.["zh-CN"] ?? "";
        break;
      default:
        break;
    }
  }

  return patch;
}

export function normalizeProductForBulk(product: CmsProduct): CmsProduct {
  const enabledCountries = {
    ...(product.enabledCountries ?? product.availability ?? {}),
  };
  return {
    ...product,
    ...normalizeTaxonomy({
      categoryId: product.categoryId ?? "",
      subcategoryId: product.subcategoryId ?? "",
      categoryIds: product.categoryIds,
      subcategoryIds: product.subcategoryIds,
    }),
    relatedProductIds: [...(product.relatedProductIds ?? [])],
    videos: normalizeProductVideos(product.videos),
    logistics: normalizeLogistics(product.logistics),
    name: { ...product.name },
    shortDescription: { ...product.shortDescription },
    description: { ...product.description },
    moq: Number.isFinite(Number(product.moq)) && Number(product.moq) >= 1
      ? Math.floor(Number(product.moq))
      : 1,
    application: Array.isArray(product.application) ? [...product.application] : [],
    cultures: Array.isArray(product.cultures) ? [...product.cultures] : [],
    certifications: Array.isArray(product.certifications)
      ? [...product.certifications]
      : [],
    countryOfOrigin: product.countryOfOrigin ?? "",
    enabledCountries,
    availability: { ...enabledCountries },
    status: product.status ?? "draft",
    saleMode: product.saleMode === "quote" ? "quote" : "stock",
    boost: normalizeBoost(product.boost),
    prices: { ...(product.prices ?? {}) },
    defaultColor: product.defaultColor ?? "",
    defaultColorName: normalizeLocalizedColorName(product.defaultColorName),
    colorVariants: normalizeColorVariants(product.colorVariants ?? []).map(
      (variant) => ({
        ...variant,
        moq:
          Number.isFinite(Number(variant.moq)) && Number(variant.moq) >= 1
            ? Math.floor(Number(variant.moq))
            : 1,
      })
    ),
  };
}

function toWorkspaceRow(
  product: CmsProduct,
  original: CmsProduct,
  pending: CmsProduct,
  kind: BulkSkuRowKind,
  matchedSku: string,
  variantId: string | null
): BulkWorkspaceRow {
  return {
    rowId: workspaceRowId(product.id, variantId),
    kind,
    productId: product.id,
    matchedSku,
    variantId,
    original,
    pending,
    changedFields: getChangedFields(original, pending, { kind, variantId }),
  };
}

/** Expand a product into parent + color child workspace rows sharing one pending. */
export function createWorkspaceGroup(product: CmsProduct): BulkWorkspaceRow[] {
  const normalized = normalizeProductForBulk(product);
  const original = structuredClone(normalized);
  const pending = structuredClone(normalized);
  return expandSkuGroup(normalized).map((entry) =>
    toWorkspaceRow(
      normalized,
      original,
      pending,
      entry.kind,
      entry.matchedSku,
      entry.variantId
    )
  );
}

/** @deprecated Prefer createWorkspaceGroup — kept for tests expecting a single parent row. */
export function createWorkspaceRow(product: CmsProduct): BulkWorkspaceRow {
  const group = createWorkspaceGroup(product);
  return group[0]!;
}

/** Refresh changedFields and keep shared pending/original clones consistent per productId. */
export function refreshRowChangedFields(row: BulkWorkspaceRow): BulkWorkspaceRow {
  return {
    ...row,
    changedFields: getChangedFields(row.original, row.pending, {
      kind: row.kind,
      variantId: row.variantId,
    }),
  };
}

/** After mutating pending for one product, sync every row in that group. */
export function syncGroupPending(
  rows: BulkWorkspaceRow[],
  productId: string,
  pending: CmsProduct
): BulkWorkspaceRow[] {
  return rows.map((row) => {
    if (row.productId !== productId) return row;
    const matchedSku =
      row.kind === "parent"
        ? pending.sku?.trim() || row.matchedSku
        : findVariant(pending, row.variantId)?.sku?.trim() || row.matchedSku;
    return refreshRowChangedFields({
      ...row,
      pending,
      matchedSku,
      // Variant id may change when SKU is edited to become the new id.
      variantId:
        row.kind === "variant" && row.variantId
          ? findVariant(pending, row.variantId)?.id ??
            pending.colorVariants?.find(
              (variant) => variant.sku?.toLowerCase() === matchedSku.toLowerCase()
            )?.id ??
            row.variantId
          : row.variantId,
      rowId: workspaceRowId(
        productId,
        row.kind === "variant"
          ? findVariant(pending, row.variantId)?.id ?? row.variantId
          : null
      ),
    });
  });
}

export function replaceOrInsertGroup(
  existingRows: BulkWorkspaceRow[],
  product: CmsProduct
): BulkWorkspaceRow[] {
  const without = existingRows.filter((row) => row.productId !== product.id);
  return [...without, ...createWorkspaceGroup(product)];
}

export function formatFieldValue(
  field: BulkEditableField,
  product: CmsProduct,
  variantId?: string | null
): string {
  switch (field) {
    case "moq":
      return String(product.moq ?? "");
    case "categoryId":
      return normalizeTaxonomy(product).categoryIds.join("; ");
    case "subcategoryId":
      return normalizeTaxonomy(product).subcategoryIds.join("; ");
    case "nameEn":
    case "namePt":
    case "nameEs":
    case "nameZh":
    case "shortEn":
    case "shortPt":
    case "shortEs":
    case "shortZh":
    case "descEn":
    case "descPt":
    case "descEs":
    case "descZh":
      return bulkTextValue(product, field);
    case "relatedProductIds":
      return (product.relatedProductIds ?? []).join("; ");
    case "videos":
      return videoUrls(product).join("; ");
    case "defaultSwatchLabel":
      return product.defaultSwatchLabel || "";
    case "logistics":
      return logisticsSummary(product.logistics);
    case "application":
      return (product.application ?? []).join("; ");
    case "cultures":
      return (product.cultures ?? []).join("; ");
    case "certifications":
      return (product.certifications ?? []).join("; ");
    case "countryOfOrigin":
      return product.countryOfOrigin || "";
    case "enabledCountries": {
      const map = product.enabledCountries ?? product.availability ?? {};
      return Object.entries(map)
        .filter(([, enabled]) => enabled)
        .map(([code]) => code)
        .sort()
        .join("; ");
    }
    case "status":
      return product.status === "published" ? "yes" : "no";
    case "saleMode":
      return product.saleMode === "quote" ? "quote" : "stock";
    case "boost":
      return String(normalizeBoost(product.boost));
    case "priceUsd":
      return String(priceValue(product.prices, "USD") || "");
    case "priceBrl":
      return String(priceValue(product.prices, "BRL") || "");
    case "priceEur":
      return String(priceValue(product.prices, "EUR") || "");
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
    case "variantSku":
    case "variantColor":
    case "variantNameEn":
    case "variantNamePt":
    case "variantNameEs":
    case "variantNameZh":
    case "variantImage":
    case "variantSortOrder":
    case "variantSwatchType":
    case "variantSwatchLabel":
    case "variantMoq":
    case "variantPriceUsd":
    case "variantPriceBrl":
    case "variantPriceEur":
    case "variantLogistics": {
      const variant = findVariant(product, variantId);
      if (!variant) return "";
      switch (field) {
        case "variantSku":
          return variant.sku || "";
        case "variantColor":
          return variant.color || "";
        case "variantNameEn":
          return variantName(variant, "en");
        case "variantNamePt":
          return variantName(variant, "pt-BR");
        case "variantNameEs":
          return variantName(variant, "es");
        case "variantNameZh":
          return variantName(variant, "zh-CN");
        case "variantImage":
          return variant.image || "";
        case "variantSortOrder":
          return String(variant.sortOrder ?? 0);
        case "variantSwatchType":
          return swatchTypeOf(variant) === "label" ? "variation" : "color";
        case "variantSwatchLabel":
          return variant.swatchLabel || "";
        case "variantMoq":
          return String(variant.moq ?? 1);
        case "variantPriceUsd":
          return String(priceValue(variant.prices, "USD") || "");
        case "variantPriceBrl":
          return String(priceValue(variant.prices, "BRL") || "");
        case "variantPriceEur":
          return String(priceValue(variant.prices, "EUR") || "");
        case "variantLogistics":
          return logisticsSummary(variant.logistics);
        default:
          return "";
      }
    }
    default:
      return "";
  }
}
