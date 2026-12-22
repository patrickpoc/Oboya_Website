import * as XLSX from "xlsx";
import { limitErrorOf, readCappedWorkbook } from "@/lib/cms/spreadsheet-limits";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { CmsStatus } from "@/lib/cms/types";
import type { SaleMode } from "@/lib/shop/types";
import { PRODUCT_BOOST_MAX, PRODUCT_BOOST_MIN, parseBoostInput } from "@/lib/shop/boost";
import { buildSkuIndex, resolveSku } from "@/lib/cms/admin-sku-lookup";
import {
  applyPatchToProduct,
  createWorkspaceGroup,
  productHasPendingChanges,
  refreshRowChangedFields,
  replaceOrInsertGroup,
  syncGroupPending,
} from "@/lib/cms/bulk-update/diff";
import {
  BULK_SPREADSHEET_HEADERS,
  IGNORED_LEGACY_SPREADSHEET_HEADERS,
  SPREADSHEET_HEADER_ALIASES,
  type BulkSpreadsheetHeader,
} from "@/lib/cms/bulk-update/field-labels";
import type {
  BulkProductPatch,
  BulkUpdateCatalog,
  BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import { parsePriceInput, type PriceCurrencyHint } from "@/lib/cms/parse-price";
import { logisticsFromCells, validateLogistics } from "@/lib/shop/product-logistics";
import { LIST_COLUMN_NOTES, LOGISTICS_COLUMN_NOTE } from "@/lib/cms/spreadsheet-instructions";
import { normalizeTaxonomy } from "@/lib/shop/product-taxonomy";
import { parseVideoUrl } from "@/lib/shop/product-videos";
import {
  buildProductRefs,
  resolveRelatedSkus,
  splitList,
  type ProductRefs,
} from "@/lib/cms/bulk-update/product-refs";
import type { BulkTextField } from "@/lib/cms/bulk-update/diff";

export type SpreadsheetImportError = {
  row: number;
  sku: string;
  message: string;
  suggestedAction: string;
};

export type SpreadsheetImportResult = {
  rows: BulkWorkspaceRow[];
  errors: SpreadsheetImportError[];
  skippedEmpty: number;
};

function normalizeHeader(raw: string): BulkSpreadsheetHeader | null {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if ((BULK_SPREADSHEET_HEADERS as readonly string[]).includes(raw.trim())) {
    return raw.trim() as BulkSpreadsheetHeader;
  }
  const compact = key.replace(/[\s_/]+/g, "");
  return (
    SPREADSHEET_HEADER_ALIASES[key] ??
    SPREADSHEET_HEADER_ALIASES[compact] ??
    null
  );
}

const splitMulti = splitList;

/** Text columns of the sheet and the patch field each one fills. */
const TEXT_COLUMNS: ReadonlyArray<readonly [BulkSpreadsheetHeader, BulkTextField]> = [
  ["name_en", "nameEn"],
  ["name_ptBR", "namePt"],
  ["name_es", "nameEs"],
  ["name_zhCN", "nameZh"],
  ["short_en", "shortEn"],
  ["short_ptBR", "shortPt"],
  ["short_es", "shortEs"],
  ["short_zhCN", "shortZh"],
  ["desc_en", "descEn"],
  ["desc_ptBR", "descPt"],
  ["desc_es", "descEs"],
  ["desc_zhCN", "descZh"],
];

const VIDEO_ERRORS: Record<string, string> = {
  https_required: "must start with https://",
  invalid_youtube: "is not a valid YouTube link",
  invalid_vimeo: "is not a valid Vimeo link",
  host_not_allowed: "is not a YouTube/Vimeo link or an uploaded file",
};

export function parseSwatchType(raw: string): "color" | "label" | null {
  const value = raw.trim().toLowerCase();
  if (value === "color" || value === "colour") return "color";
  if (value === "variation" || value === "label") return "label";
  return null;
}

function resolveOptionId(
  raw: string,
  catalog: BulkUpdateCatalog,
  groupId: string
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const options = catalog.filterOptions[groupId] ?? [];
  const byId = options.find((opt) => opt.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  const byName = options.find(
    (opt) =>
      opt.name.toLowerCase() === lower ||
      Object.values(opt.nameI18n ?? {}).some(
        (label) => label?.toLowerCase() === lower
      )
  );
  return byName?.id ?? null;
}

function resolveCategoryId(raw: string, catalog: BulkUpdateCatalog): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const byId = catalog.categories.find((c) => c.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  return (
    catalog.categories.find((c) => c.name.toLowerCase() === lower)?.id ?? null
  );
}

function resolveSubcategoryId(
  raw: string,
  catalog: BulkUpdateCatalog,
  categoryIds?: string[]
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const categories =
    categoryIds && categoryIds.length > 0
      ? catalog.categories.filter((c) => categoryIds.includes(c.id))
      : catalog.categories;
  for (const category of categories) {
    const byId = category.subcategories.find((s) => s.id === trimmed);
    if (byId) return byId.id;
  }
  const lower = trimmed.toLowerCase();
  for (const category of categories) {
    const byName = category.subcategories.find((s) => s.name.toLowerCase() === lower);
    if (byName) return byName.id;
  }
  return null;
}

function parseShopStatus(raw: string): CmsStatus | null {
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  if (["yes", "true", "1", "published", "on"].includes(value)) return "published";
  if (["no", "false", "0", "draft", "off"].includes(value)) return "draft";
  return null;
}

export function parseSaleMode(raw: string): SaleMode | null {
  const value = raw.trim().toLowerCase();
  if (["stock", "in stock", "instock", "com estoque"].includes(value)) return "stock";
  if (
    ["quote", "on request", "on request (rfq)", "request", "rfq", "sob consulta"].includes(value)
  ) {
    return "quote";
  }
  return null;
}

function parseOptionalPrice(
  raw: string | undefined,
  rowNumber: number,
  sku: string,
  label: string,
  errors: SpreadsheetImportError[],
  currency: PriceCurrencyHint
): number | null | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  const num = parsePriceInput(value, currency);
  if (num === null || typeof num !== "number") {
    errors.push({
      row: rowNumber,
      sku,
      message: `Invalid ${label} "${value}".`,
      suggestedAction:
        currency === "BRL"
          ? "Use a non-negative number (e.g. 0,47 or 1.234,56)."
          : "Use a non-negative number (e.g. 0.47).",
    });
    return undefined;
  }
  return num;
}

/** Logistics cells of a row (blank = keep), or undefined when none/invalid (error pushed). */
function parseLogisticsCells(
  cells: Partial<Record<string, string>>,
  rowNumber: number,
  sku: string,
  errors: SpreadsheetImportError[]
): Record<string, unknown> | undefined {
  const raw = logisticsFromCells(cells);
  if (Object.keys(raw).length === 0) return undefined;
  const error = validateLogistics(raw);
  if (error) {
    errors.push({
      row: rowNumber,
      sku,
      message: error,
      suggestedAction: "Fix the logistics columns (cm / kg, whole units, ISO country, HS code).",
    });
    return undefined;
  }
  return raw;
}

function parseRowToPatch(
  cells: Partial<Record<BulkSpreadsheetHeader, string>>,
  catalog: BulkUpdateCatalog,
  current: CmsProduct,
  rowNumber: number,
  errors: SpreadsheetImportError[],
  isChildSku: boolean,
  refs: ProductRefs
): BulkProductPatch {
  const patch: BulkProductPatch = {};
  const sku = current.sku;

  if (!isChildSku) {
    const moqRaw = cells["MOQ"]?.trim();
    if (moqRaw) {
      const moq = Number(moqRaw);
      if (!Number.isFinite(moq) || moq < 1 || !Number.isInteger(moq)) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid MOQ "${moqRaw}".`,
          suggestedAction: "Use an integer ≥ 1.",
        });
      } else {
        patch.moq = moq;
      }
    }

    // Lists: first entry is the primary; the cell replaces the whole list.
    let nextCategoryIds = normalizeTaxonomy(current).categoryIds;
    const categoryRaw = cells["Category"]?.trim();
    if (categoryRaw) {
      const resolved: string[] = [];
      for (const part of splitList(categoryRaw)) {
        const id = resolveCategoryId(part, catalog);
        if (!id) {
          errors.push({
            row: rowNumber,
            sku,
            message: `Unknown category "${part}".`,
            suggestedAction: "Use existing category ids or names, separated by ; (first = primary).",
          });
          resolved.length = 0;
          break;
        }
        if (!resolved.includes(id)) resolved.push(id);
      }
      if (resolved.length > 0) {
        patch.categoryIds = resolved;
        nextCategoryIds = resolved;
      }
    }

    const subcategoryRaw = cells["Subcategory"]?.trim();
    if (subcategoryRaw) {
      const resolved: string[] = [];
      for (const part of splitList(subcategoryRaw)) {
        const id = resolveSubcategoryId(part, catalog, nextCategoryIds);
        if (!id) {
          errors.push({
            row: rowNumber,
            sku,
            message: `Unknown subcategory "${part}".`,
            suggestedAction:
              "Use existing subcategories of the product's categories, separated by ; (first = primary).",
          });
          resolved.length = 0;
          break;
        }
        if (!resolved.includes(id)) resolved.push(id);
      }
      if (resolved.length > 0) patch.subcategoryIds = resolved;
    }

    for (const [header, key] of TEXT_COLUMNS) {
      const value = cells[header]?.trim();
      if (value) patch[key] = value;
    }

    const relatedRaw = cells["related_skus"]?.trim();
    if (relatedRaw) {
      const { ids, unknown } = resolveRelatedSkus(relatedRaw, refs, current.id);
      if (unknown.length > 0) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Unknown related SKU(s): ${unknown.join(", ")}.`,
          suggestedAction: "Use SKUs of existing products, separated by ;.",
        });
      } else {
        patch.relatedProductIds = ids;
      }
    }

    const videosRaw = cells["video_urls"]?.trim();
    if (videosRaw) {
      const urls: string[] = [];
      let failed = false;
      for (const part of splitList(videosRaw)) {
        const parsed = parseVideoUrl(part);
        if (!parsed.ok) {
          errors.push({
            row: rowNumber,
            sku,
            message: `Video URL "${part}" ${VIDEO_ERRORS[parsed.error] ?? "is invalid"}.`,
            suggestedAction: "Use YouTube/Vimeo links or https:// video files, separated by ;.",
          });
          failed = true;
          break;
        }
        urls.push(parsed.url);
      }
      if (!failed) patch.videoUrls = urls;
    }

    const defaultSwatchLabel = cells["default_swatch_label"]?.trim();
    if (defaultSwatchLabel) patch.defaultSwatchLabel = defaultSwatchLabel;

    const logistics = parseLogisticsCells(cells, rowNumber, sku, errors);
    if (logistics) patch.logistics = logistics;

    const multiMaps: Array<{
      header: BulkSpreadsheetHeader;
      groupId: string;
      key: keyof BulkProductPatch;
    }> = [
      { header: "Application", groupId: "applications", key: "application" },
      { header: "Crop/Culture", groupId: "cultures", key: "cultures" },
      { header: "Certifications", groupId: "certifications", key: "certifications" },
    ];

    for (const map of multiMaps) {
      const raw = cells[map.header]?.trim();
      if (!raw) continue;
      const parts = splitMulti(raw);
      const resolved: string[] = [];
      let failed = false;
      for (const part of parts) {
        const id = resolveOptionId(part, catalog, map.groupId);
        if (!id) {
          errors.push({
            row: rowNumber,
            sku,
            message: `Unknown ${map.header} value "${part}".`,
            suggestedAction: `Use a valid ${map.header} option id or label.`,
          });
          failed = true;
          break;
        }
        resolved.push(id);
      }
      if (!failed) {
        (patch as Record<string, unknown>)[map.key] = resolved;
      }
    }

    const countryRaw = cells["Country of manufacture"]?.trim();
    if (countryRaw) {
      const resolved = resolveOptionId(countryRaw, catalog, "countriesOfOrigin");
      if (!resolved) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Unknown country of manufacture "${countryRaw}".`,
          suggestedAction: "Use a valid country of manufacture option.",
        });
      } else {
        patch.countryOfOrigin = resolved;
      }
    }

    const marketsRaw = cells["Market availability"]?.trim();
    if (marketsRaw) {
      const codes = splitMulti(marketsRaw).map((code) => code.toUpperCase());
      const validCodes = new Set(catalog.countries.map((c) => c.code));
      const invalid = codes.filter((code) => !validCodes.has(code));
      if (invalid.length > 0) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid market code(s): ${invalid.join(", ")}.`,
          suggestedAction: "Use valid country codes (e.g. BR;US).",
        });
      } else {
        const enabled: Record<string, boolean> = {};
        for (const country of catalog.countries) {
          enabled[country.code] = codes.includes(country.code);
        }
        patch.enabledCountries = enabled;
      }
    }

    const shopRaw = cells["Available in Shop"]?.trim();
    if (shopRaw) {
      const status = parseShopStatus(shopRaw);
      if (!status) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid Available in Shop value "${shopRaw}".`,
          suggestedAction: "Use yes/no, true/false, or published/draft.",
        });
      } else {
        patch.status = status;
      }
    }

    const saleModeRaw = cells["Sale mode"]?.trim();
    if (saleModeRaw) {
      const saleMode = parseSaleMode(saleModeRaw);
      if (!saleMode) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid Sale mode value "${saleModeRaw}".`,
          suggestedAction: "Use stock/quote, or In stock / On request.",
        });
      } else {
        patch.saleMode = saleMode;
      }
    }

    const boostRaw = cells["Boost"]?.trim();
    if (boostRaw) {
      const boost = parseBoostInput(boostRaw);
      if (boost === null || Number.isNaN(boost)) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid Boost value "${boostRaw}".`,
          suggestedAction: `Use a whole number from ${PRODUCT_BOOST_MIN} to ${PRODUCT_BOOST_MAX}.`,
        });
      } else {
        patch.boost = boost;
      }
    }

    const priceUsd = parseOptionalPrice(
      cells["Price USD"],
      rowNumber,
      sku,
      "Price USD",
      errors,
      "USD"
    );
    if (priceUsd !== undefined) patch.priceUsd = priceUsd;
    const priceBrl = parseOptionalPrice(
      cells["Price BRL"],
      rowNumber,
      sku,
      "Price BRL",
      errors,
      "BRL"
    );
    if (priceBrl !== undefined) patch.priceBrl = priceBrl;
    const priceEur = parseOptionalPrice(
      cells["Price EUR"],
      rowNumber,
      sku,
      "Price EUR",
      errors,
      "EUR"
    );
    if (priceEur !== undefined) patch.priceEur = priceEur;

    // Parent SKU: Color hex / Color name* target the product default color.
    const hex = cells["Color hex"]?.trim();
    if (hex) patch.defaultColor = hex;
    const defaultNames = [
      ["Color name", "defaultColorNameEn"],
      ["Color name PT", "defaultColorNamePt"],
      ["Color name ES", "defaultColorNameEs"],
      ["Color name ZH", "defaultColorNameZh"],
    ] as const;
    for (const [header, key] of defaultNames) {
      const value = cells[header]?.trim();
      if (value) patch[key] = value;
    }
    for (const header of [
      "New SKU",
      "Sort order",
      "Variant image",
      "swatch_type",
      "swatch_label",
    ] as const) {
      if (cells[header]?.trim()) {
        errors.push({
          row: rowNumber,
          sku,
          message: `"${header}" applies to color (child) SKUs only; it was ignored on a parent SKU.`,
          suggestedAction: "Put this value on the color SKU row.",
        });
      }
    }
  } else {
    // Child SKU: MOQ, prices and the color's own fields.
    const moqRaw = cells["MOQ"]?.trim();
    if (moqRaw) {
      const moq = Number(moqRaw);
      if (!Number.isFinite(moq) || moq < 1 || !Number.isInteger(moq)) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid MOQ "${moqRaw}".`,
          suggestedAction: "Use an integer ≥ 1.",
        });
      } else {
        patch.variantMoq = moq;
      }
    }

    const variantPriceUsd =
      parseOptionalPrice(
        cells["Variant price USD"],
        rowNumber,
        sku,
        "Variant price USD",
        errors,
        "USD"
      ) ??
      parseOptionalPrice(
        cells["Price USD"],
        rowNumber,
        sku,
        "Price USD",
        errors,
        "USD"
      );
    if (variantPriceUsd !== undefined) patch.variantPriceUsd = variantPriceUsd;

    const variantPriceBrl = parseOptionalPrice(
      cells["Price BRL"],
      rowNumber,
      sku,
      "Price BRL",
      errors,
      "BRL"
    );
    if (variantPriceBrl !== undefined) patch.variantPriceBrl = variantPriceBrl;

    const variantPriceEur = parseOptionalPrice(
      cells["Price EUR"],
      rowNumber,
      sku,
      "Price EUR",
      errors,
      "EUR"
    );
    if (variantPriceEur !== undefined) patch.variantPriceEur = variantPriceEur;

    const variantFields = [
      ["New SKU", "variantSku"],
      ["Color hex", "variantColor"],
      ["Color name", "variantNameEn"],
      ["Color name PT", "variantNamePt"],
      ["Color name ES", "variantNameEs"],
      ["Color name ZH", "variantNameZh"],
      ["Variant image", "variantImage"],
    ] as const;
    for (const [header, key] of variantFields) {
      const value = cells[header]?.trim();
      if (value) patch[key] = value;
    }
    const swatchTypeRaw = cells["swatch_type"]?.trim();
    if (swatchTypeRaw) {
      const swatchType = parseSwatchType(swatchTypeRaw);
      if (!swatchType) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid swatch_type "${swatchTypeRaw}".`,
          suggestedAction: "Use color or variation.",
        });
      } else {
        patch.variantSwatchType = swatchType;
      }
    }
    const swatchLabel = cells["swatch_label"]?.trim();
    if (swatchLabel) patch.variantSwatchLabel = swatchLabel;

    const variantLogistics = parseLogisticsCells(cells, rowNumber, sku, errors);
    if (variantLogistics) patch.variantLogistics = variantLogistics;

    const sortRaw = cells["Sort order"]?.trim();
    if (sortRaw) {
      const sortOrder = Number(sortRaw);
      if (!Number.isInteger(sortOrder) || sortOrder < 0) {
        errors.push({
          row: rowNumber,
          sku,
          message: `Invalid Sort order "${sortRaw}".`,
          suggestedAction: "Use an integer ≥ 0.",
        });
      } else {
        patch.variantSortOrder = sortOrder;
      }
    }
  }

  return patch;
}

function recordsFromSheet(data: unknown[][]): {
  headers: BulkSpreadsheetHeader[];
  rows: Array<Partial<Record<BulkSpreadsheetHeader, string>>>;
  headerErrors: string[];
} {
  const headerErrors: string[] = [];
  if (data.length < 1) {
    return { headers: [], rows: [], headerErrors: ["Spreadsheet is empty."] };
  }

  const rawHeaders = (data[0] ?? []).map((cell) => String(cell ?? "").trim());
  const headers: BulkSpreadsheetHeader[] = [];
  const headerIndex: Partial<Record<BulkSpreadsheetHeader, number>> = {};

  rawHeaders.forEach((raw, index) => {
    if (!raw) return;
    const normalized = normalizeHeader(raw);
    if (!normalized) {
      const key = raw.toLowerCase().replace(/\s+/g, " ");
      if (
        IGNORED_LEGACY_SPREADSHEET_HEADERS.has(key) ||
        IGNORED_LEGACY_SPREADSHEET_HEADERS.has(key.replace(/[\s_/]+/g, ""))
      ) {
        return;
      }
      headerErrors.push(`Unknown column "${raw}".`);
      return;
    }
    headers.push(normalized);
    headerIndex[normalized] = index;
  });

  if (!("SKU" in headerIndex)) {
    headerErrors.push('Missing required column "SKU".');
  }

  const rows = data.slice(1).map((line) => {
    const entry: Partial<Record<BulkSpreadsheetHeader, string>> = {};
    for (const header of BULK_SPREADSHEET_HEADERS) {
      const index = headerIndex[header];
      if (index === undefined) continue;
      const value = line[index];
      entry[header] = value === undefined || value === null ? "" : String(value).trim();
    }
    return entry;
  });

  return { headers, rows, headerErrors };
}

export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { records: Array<Partial<Record<BulkSpreadsheetHeader, string>>>; errors: string[] } {
  let workbook: XLSX.WorkBook;
  try {
    workbook = readCappedWorkbook(buffer, fileName);
  } catch (error) {
    const code = limitErrorOf(error);
    if (code) return { records: [], errors: [code] };
    throw error;
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { records: [], errors: ["Spreadsheet has no sheets."] };
  }
  const sheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  }) as unknown[][];

  const { rows, headerErrors } = recordsFromSheet(data);
  return { records: rows, errors: headerErrors };
}

function patchConflicts(
  existing: BulkProductPatch,
  next: BulkProductPatch
): string[] {
  const conflicts: string[] = [];
  for (const key of Object.keys(next) as Array<keyof BulkProductPatch>) {
    if (next[key] === undefined) continue;
    if (existing[key] === undefined) continue;
    if (JSON.stringify(existing[key]) !== JSON.stringify(next[key])) {
      conflicts.push(String(key));
    }
  }
  return conflicts;
}

/**
 * Merge spreadsheet rows into workspace.
 * Parent or child SKUs expand to the full color group.
 * Empty cells keep current values. Unknown SKUs become errors.
 */
export function mergeSpreadsheetIntoWorkspace(params: {
  records: Array<Partial<Record<BulkSpreadsheetHeader, string>>>;
  productsBySku: Map<string, CmsProduct>;
  existingRows: BulkWorkspaceRow[];
  catalog: BulkUpdateCatalog;
  /** Prefer full catalog for child-SKU resolution when provided. */
  products?: CmsProduct[];
}): SpreadsheetImportResult {
  const { records, productsBySku, existingRows, catalog, products } = params;
  const errors: SpreadsheetImportError[] = [];
  let rows = [...existingRows];
  let skippedEmpty = 0;
  const seenSkus = new Set<string>();
  const appliedPatches = new Map<string, BulkProductPatch>();

  const catalogProducts =
    products ??
    Array.from(
      new Map(
        [
          ...Array.from(productsBySku.values()),
          ...existingRows.map((row) => row.original),
        ].map((product) => [product.id, product])
      ).values()
    );
  const skuIndex = buildSkuIndex(catalogProducts);
  const productRefs = catalog.productRefs ?? buildProductRefs(catalogProducts);

  // Also allow legacy productsBySku lookups for parent SKUs only.
  for (const [key, product] of productsBySku) {
    if (!skuIndex.has(key)) {
      skuIndex.set(key, {
        product,
        matchedSku: product.sku,
        variantId: null,
      });
    }
  }

  records.forEach((cells, index) => {
    const rowNumber = index + 2;
    const sku = (cells.SKU ?? "").trim();
    if (!sku) {
      const hasAnyValue = Object.entries(cells).some(
        ([key, value]) => key !== "SKU" && Boolean(value?.trim())
      );
      if (hasAnyValue) {
        errors.push({
          row: rowNumber,
          sku: "",
          message: "SKU is required.",
          suggestedAction: "Provide a SKU for every data row.",
        });
      } else {
        skippedEmpty += 1;
      }
      return;
    }

    const skuKey = sku.toLowerCase();
    if (seenSkus.has(skuKey)) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Duplicate SKU "${sku}" in spreadsheet.`,
        suggestedAction: "Keep only one row per SKU (parent or child).",
      });
      return;
    }
    seenSkus.add(skuKey);

    const hit = resolveSku(skuIndex, sku);
    if (!hit) {
      errors.push({
        row: rowNumber,
        sku,
        message: `No product found for SKU "${sku}".`,
        suggestedAction: "Use an existing parent or color SKU.",
      });
      return;
    }

    const { product, variantId } = hit;
    const isChildSku = Boolean(variantId);
    const existingGroup = rows.filter((row) => row.productId === product.id);
    const baseOriginal =
      existingGroup[0]?.original ?? structuredClone(product);
    const basePending =
      existingGroup[0]?.pending ?? structuredClone(product);

    const patch = parseRowToPatch(
      cells,
      catalog,
      basePending,
      rowNumber,
      errors,
      isChildSku,
      productRefs
    );

    const patchKey = `${product.id}::${variantId ?? "__parent__"}`;
    const prior = appliedPatches.get(patchKey) ?? {};
    const conflicts = patchConflicts(prior, patch);
    if (conflicts.length > 0) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Conflicting values for ${conflicts.join(", ")} on the same product group.`,
        suggestedAction: "Keep one value per field when multiple spreadsheet rows target the same parent.",
      });
    }
    appliedPatches.set(patchKey, { ...prior, ...patch });

    if (Object.keys(patch).length === 0) {
      if (existingGroup.length === 0) {
        rows = replaceOrInsertGroup(rows, product);
      }
      return;
    }

    const pending = applyPatchToProduct(basePending, patch, variantId);
    if (existingGroup.length === 0) {
      rows = replaceOrInsertGroup(rows, product);
    }
    rows = syncGroupPending(rows, product.id, pending).map((row) =>
      row.productId === product.id
        ? refreshRowChangedFields({
            ...row,
            original: baseOriginal,
            pending,
          })
        : row
    );

    // Ensure group rows exist even if product was only partially in workspace.
    if (!rows.some((row) => row.productId === product.id && row.kind === "parent")) {
      const group = createWorkspaceGroup({ ...product, ...pending });
      rows = [
        ...rows.filter((row) => row.productId !== product.id),
        ...group.map((row) =>
          refreshRowChangedFields({
            ...row,
            original: baseOriginal,
            pending,
          })
        ),
      ];
    }
  });

  return {
    rows,
    errors,
    skippedEmpty,
  };
}

/** Sample values keyed by header so the sample row can never drift from the columns. */
const TEMPLATE_SAMPLE: Partial<Record<BulkSpreadsheetHeader, string>> = {
  SKU: "SKU-001",
  MOQ: "100",
  "Market availability": "BR;US",
  "Available in Shop": "yes",
  "Sale mode": "stock",
  Boost: "0",
  "Price USD": "10",
  Category: "Irrigation;Greenhouse",
  Subcategory: "Drip tape",
  name_en: "Demo Product",
  name_ptBR: "Produto Demo",
  name_es: "Producto Demo",
  name_zhCN: "演示产品",
  short_en: "Short text EN",
  short_ptBR: "Texto curto PT",
  short_es: "Texto corto ES",
  short_zhCN: "简短说明",
  desc_en: "<p>Description EN</p>",
  desc_ptBR: "<p>Descrição PT</p>",
  desc_es: "<p>Descripción ES</p>",
  desc_zhCN: "<p>详细说明</p>",
  related_skus: "SKU-002;SKU-003",
  video_urls: "https://www.youtube.com/watch?v=dQw4w9WgXcQ;https://vimeo.com/76979871",
  default_swatch_label: "P",
  unit_length_cm: "30",
  unit_width_cm: "20",
  unit_height_cm: "10",
  unit_gross_kg: "1.2",
  unit_net_kg: "1",
  units_per_case: "12",
  cases_per_pallet: "40",
  pallet_type: "PBR",
  pallet_stackable: "yes",
  hs_code: "3917.40.00",
  origin_iso: "BR",
};

/** Sample color row: shows the color-only columns. */
const TEMPLATE_COLOR_SAMPLE: Partial<Record<BulkSpreadsheetHeader, string>> = {
  SKU: "SKU-001-GRN",
  MOQ: "100",
  "Color hex": "#2E7D32",
  "Color name": "Green",
  "New SKU": "",
  "Sort order": "1",
  swatch_type: "variation",
  swatch_label: "M",
};

export function buildTemplateRows(): {
  headers: string[];
  sample: string[];
  colorSample: string[];
} {
  const headers = [...BULK_SPREADSHEET_HEADERS];
  return {
    headers,
    sample: headers.map((header) => TEMPLATE_SAMPLE[header] ?? ""),
    colorSample: headers.map((header) => TEMPLATE_COLOR_SAMPLE[header] ?? ""),
  };
}

export function buildTemplateWorkbook(): ArrayBuffer {
  const { headers, sample, colorSample } = buildTemplateRows();
  const notes = [
    "SKU is required (parent or color/child SKU). Matching a child SKU expands the full color group.",
    "Empty cells keep the current product value (they do NOT clear fields).",
    "Parent SKU rows: MOQ/taxonomy/texts/status + Price USD/BRL/EUR apply to the base product. Color hex and Color name (EN/PT/ES/ZH) set the product default color.",
    "Child SKU rows: New SKU (keeps the color's id), Color hex, Color name (EN/PT/ES/ZH), Variant image (https:// or /path), Sort order (integer >= 0), swatch_type, swatch_label, MOQ and prices apply to that color only.",
    "Two rows for the same parent merge into one pending document; same-field conflicts warn.",
    "Limit: 30 products / color groups (not each color row).",
    "The old Brand column is ignored if present.",
    LOGISTICS_COLUMN_NOTE,
    ...LIST_COLUMN_NOTES,
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([headers, sample, colorSample]),
    "Bulk Update"
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Instructions"], ...notes.map((note) => [note])]),
    "Instructions"
  );
  return XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
}

export function downloadBulkUpdateTemplate() {
  const buffer = buildTemplateWorkbook();
  const blob = new Blob([new Uint8Array(buffer)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "oboya-bulk-update-template.xlsx";
  anchor.click();
  URL.revokeObjectURL(url);
}

export { productHasPendingChanges };
