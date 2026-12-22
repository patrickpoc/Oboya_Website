import * as XLSX from "xlsx";
import { limitErrorOf, readCappedWorkbook } from "@/lib/cms/spreadsheet-limits";
import { createEmptyImportProduct } from "@/lib/cms/bulk-import/empty-product";
import { createImportWorkspaceRow } from "@/lib/cms/bulk-import/diff";
import {
  BULK_IMPORT_MAX_PRODUCTS,
  type ImportCatalog,
  type ImportWorkspaceRow,
  type SpreadsheetImportError,
} from "@/lib/cms/bulk-import/types";
import { compactImages, withAlignedImages } from "@/lib/cms/bulk-import/images";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { CmsStatus } from "@/lib/cms/types";
import { parseSaleMode, parseSwatchType } from "@/lib/cms/bulk-update/spreadsheet";
import { buildProductRefs, resolveRelatedSkus, splitList } from "@/lib/cms/bulk-update/product-refs";
import { parseVideoUrl } from "@/lib/shop/product-videos";
import type { ProductVideo } from "@/lib/shop/types";
import { PRODUCT_BOOST_MAX, PRODUCT_BOOST_MIN, parseBoostInput } from "@/lib/shop/boost";
import { LOGISTICS_COLUMNS, logisticsFromCells, normalizeLogistics, validateLogistics } from "@/lib/shop/product-logistics";
import { LIST_COLUMN_NOTES, LOGISTICS_COLUMN_NOTE } from "@/lib/cms/spreadsheet-instructions";
import { parsePriceInput, type PriceCurrencyHint } from "@/lib/cms/parse-price";

export const IMPORT_SPREADSHEET_HEADERS = [
  "sku",
  "name_en",
  "name_ptBR",
  "name_es",
  "name_zhCN",
  "categoryId",
  "subcategoryId",
  "moq",
  "price_usd",
  "price_brl",
  "price_eur",
  "stock_quantity",
  "unlimited_stock",
  "sale_mode",
  "boost",
  "status",
  "main_image",
  "image_2",
  "image_3",
  "short_en",
  "short_ptBR",
  "short_es",
  "short_zhCN",
  "desc_en",
  "desc_ptBR",
  "desc_es",
  "desc_zhCN",
  "related_skus",
  "video_urls",
  "swatch_type",
  "default_swatch_label",
  ...LOGISTICS_COLUMNS,
] as const;

export type ImportSpreadsheetHeader = (typeof IMPORT_SPREADSHEET_HEADERS)[number];

const HEADER_ALIASES: Record<string, ImportSpreadsheetHeader> = {
  sku: "sku",
  name_en: "name_en",
  nameen: "name_en",
  "name en": "name_en",
  name_ptbr: "name_ptBR",
  name_pt: "name_ptBR",
  nameptbr: "name_ptBR",
  name_es: "name_es",
  namees: "name_es",
  name_zhcn: "name_zhCN",
  name_zh: "name_zhCN",
  categoryid: "categoryId",
  category: "categoryId",
  subcategoryid: "subcategoryId",
  subcategory: "subcategoryId",
  moq: "moq",
  price_usd: "price_usd",
  priceusd: "price_usd",
  usd: "price_usd",
  price_brl: "price_brl",
  pricebrl: "price_brl",
  brl: "price_brl",
  price_eur: "price_eur",
  priceeur: "price_eur",
  eur: "price_eur",
  stock_quantity: "stock_quantity",
  stock: "stock_quantity",
  unlimited_stock: "unlimited_stock",
  unlimited: "unlimited_stock",
  sale_mode: "sale_mode",
  salemode: "sale_mode",
  "sale mode": "sale_mode",
  boost: "boost",
  "listing boost": "boost",
  status: "status",
  shop: "status",
  main_image: "main_image",
  image: "main_image",
  image_2: "image_2",
  image_3: "image_3",
  short_en: "short_en",
  short_ptbr: "short_ptBR",
  short_pt: "short_ptBR",
  shortptbr: "short_ptBR",
  short_es: "short_es",
  shortes: "short_es",
  short_zhcn: "short_zhCN",
  short_zh: "short_zhCN",
  shortzhcn: "short_zhCN",
  desc_en: "desc_en",
  desc_ptbr: "desc_ptBR",
  desc_pt: "desc_ptBR",
  descptbr: "desc_ptBR",
  desc_es: "desc_es",
  desces: "desc_es",
  desc_zhcn: "desc_zhCN",
  desc_zh: "desc_zhCN",
  desczhcn: "desc_zhCN",
  related_skus: "related_skus",
  relatedskus: "related_skus",
  video_urls: "video_urls",
  videourls: "video_urls",
  swatch_type: "swatch_type",
  swatchtype: "swatch_type",
  default_swatch_label: "default_swatch_label",
  defaultswatchlabel: "default_swatch_label",
};

function normalizeHeader(raw: string): ImportSpreadsheetHeader | null {
  const trimmed = raw.trim();
  if ((IMPORT_SPREADSHEET_HEADERS as readonly string[]).includes(trimmed)) {
    return trimmed as ImportSpreadsheetHeader;
  }
  const key = trimmed.toLowerCase().replace(/[\s_/]+/g, "");
  return HEADER_ALIASES[trimmed.toLowerCase()] ?? HEADER_ALIASES[key] ?? null;
}

function resolveCategoryId(raw: string, catalog: ImportCatalog): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const byId = catalog.categories.find((c) => c.id === trimmed);
  if (byId) return byId.id;
  const lower = trimmed.toLowerCase();
  return catalog.categories.find((c) => c.name.toLowerCase() === lower)?.id ?? null;
}

function resolveSubcategoryId(
  raw: string,
  catalog: ImportCatalog,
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
  if (value === "archived" || value === "scheduled") return value;
  return null;
}

export async function parseImportSpreadsheetFile(file: File): Promise<{
  records: Array<Partial<Record<ImportSpreadsheetHeader, string>>>;
  errors: string[];
}> {
  const buffer = await file.arrayBuffer();
  return parseImportSpreadsheetBuffer(buffer, file.name);
}

export function parseImportSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string
): { records: Array<Partial<Record<ImportSpreadsheetHeader, string>>>; errors: string[] } {
  let workbook: XLSX.WorkBook;
  try {
    workbook = readCappedWorkbook(buffer, fileName);
  } catch (error) {
    const code = limitErrorOf(error);
    if (code) return { records: [], errors: [code] };
    throw error;
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { records: [], errors: ["Spreadsheet has no sheets."] };
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });
  if (!matrix.length) return { records: [], errors: ["Spreadsheet is empty."] };

  const headerRow = (matrix[0] ?? []).map((cell) => String(cell ?? ""));
  const mappedHeaders = headerRow.map(normalizeHeader);
  if (!mappedHeaders.some(Boolean)) {
    return {
      records: [],
      errors: [
        fileName.toLowerCase().endsWith(".csv")
          ? "Could not recognize CSV headers."
          : "Could not recognize spreadsheet headers.",
      ],
    };
  }

  const records: Array<Partial<Record<ImportSpreadsheetHeader, string>>> = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const row = matrix[i] ?? [];
    const record: Partial<Record<ImportSpreadsheetHeader, string>> = {};
    let hasValue = false;
    mappedHeaders.forEach((header, index) => {
      if (!header) return;
      const value = String(row[index] ?? "").trim();
      if (value) hasValue = true;
      record[header] = value;
    });
    if (hasValue) records.push(record);
  }

  return { records, errors: [] };
}

function parseImportPrice(
  raw: string | undefined,
  currency: PriceCurrencyHint,
  label: string,
  rowNumber: number,
  sku: string,
  errors: SpreadsheetImportError[]
): number {
  const value = raw?.trim();
  if (!value) return 0;
  const parsed = parsePriceInput(value, currency);
  if (typeof parsed === "number") return parsed;
  errors.push({
    row: rowNumber,
    sku,
    message: `Invalid ${label} "${value}". Price set to 0.`,
    suggestedAction: "Use a non-negative number without thousands separators (e.g. 12.50).",
  });
  return 0;
}

function rowToProduct(
  cells: Partial<Record<ImportSpreadsheetHeader, string>>,
  catalog: ImportCatalog,
  rowNumber: number,
  errors: SpreadsheetImportError[]
): CmsProduct | null {
  const sku = (cells.sku ?? "").trim();
  if (!sku) {
    errors.push({
      row: rowNumber,
      sku: "",
      message: "SKU is required.",
      suggestedAction: "Fill the SKU column.",
    });
    return null;
  }
  const id = sku;

  // Lists separated by ;, first = primary.
  const categoryIds: string[] = [];
  for (const part of splitList(cells.categoryId ?? "")) {
    const id = resolveCategoryId(part, catalog);
    if (!id) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Unknown category "${part}".`,
        suggestedAction: "Use valid category ids or names, separated by ; (first = primary).",
      });
    } else if (!categoryIds.includes(id)) {
      categoryIds.push(id);
    }
  }

  const subcategoryIds: string[] = [];
  for (const part of splitList(cells.subcategoryId ?? "")) {
    const id = resolveSubcategoryId(part, catalog, categoryIds);
    if (!id) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Unknown subcategory "${part}".`,
        suggestedAction: "Use subcategories that belong to the row's categories, separated by ;.",
      });
    } else if (!subcategoryIds.includes(id)) {
      subcategoryIds.push(id);
    }
  }

  const fallbackCategory = catalog.categories[0];
  const fallbackSub = fallbackCategory?.subcategories[0];

  const enabledCountries = Object.fromEntries(
    catalog.countries.map((country) => [country.code, false])
  );

  const status = parseShopStatus(cells.status ?? "") ?? "draft";
  const saleModeRaw = cells.sale_mode?.trim() ?? "";
  const parsedSaleMode = parseSaleMode(saleModeRaw);
  const saleMode = parsedSaleMode ?? "stock";
  if (saleModeRaw && !parsedSaleMode) {
    errors.push({
      row: rowNumber,
      sku,
      message: `Invalid sale_mode "${saleModeRaw}".`,
      suggestedAction: "Use stock or quote.",
    });
  }
  const boostRaw = cells.boost?.trim() ?? "";
  const parsedBoost = parseBoostInput(boostRaw);
  const boost = parsedBoost === null || Number.isNaN(parsedBoost) ? 0 : parsedBoost;
  if (boostRaw && Number.isNaN(parsedBoost)) {
    errors.push({
      row: rowNumber,
      sku,
      message: `Invalid boost "${boostRaw}".`,
      suggestedAction: `Use a whole number from ${PRODUCT_BOOST_MIN} to ${PRODUCT_BOOST_MAX}.`,
    });
  }
  const moqRaw = cells.moq?.trim();
  let moq = 1;
  if (moqRaw) {
    const parsed = Number(moqRaw);
    if (!Number.isFinite(parsed) || parsed < 1 || !Number.isInteger(parsed)) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Invalid MOQ "${moqRaw}".`,
        suggestedAction: "Use an integer ≥ 1.",
      });
    } else {
      moq = parsed;
    }
  }

  const base = createEmptyImportProduct({
    id,
    sku,
    categoryId: categoryIds[0] || fallbackCategory?.id || "",
    subcategoryId: subcategoryIds[0] || fallbackSub?.id || "",
  });

  const refs = catalog.productRefs ?? buildProductRefs([]);
  let relatedProductIds: string[] = [];
  const relatedRaw = cells.related_skus?.trim() ?? "";
  if (relatedRaw) {
    const related = resolveRelatedSkus(relatedRaw, refs, id);
    if (related.unknown.length > 0) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Unknown related SKU(s): ${related.unknown.join(", ")}.`,
        suggestedAction: "Use SKUs of products that already exist, separated by ;.",
      });
    } else {
      relatedProductIds = related.ids;
    }
  }

  const videos: ProductVideo[] = [];
  for (const part of splitList(cells.video_urls ?? "")) {
    const parsed = parseVideoUrl(part);
    if (!parsed.ok) {
      errors.push({
        row: rowNumber,
        sku,
        message: `Video URL "${part}" is not valid (${parsed.error}).`,
        suggestedAction: "Use YouTube/Vimeo links or https:// video files, separated by ;.",
      });
    } else {
      videos.push({ id: `video-${videos.length}`, kind: parsed.kind, url: parsed.url });
    }
  }

  const swatchTypeRaw = cells.swatch_type?.trim() ?? "";
  if (swatchTypeRaw) {
    errors.push({
      row: rowNumber,
      sku,
      message: parseSwatchType(swatchTypeRaw)
        ? "swatch_type was not applied: imported products have no colors yet."
        : `Invalid swatch_type "${swatchTypeRaw}".`,
      suggestedAction: "Add colors in Bulk Update, then set swatch_type (color or variation) on each color row.",
    });
  }

  const logisticsRaw = logisticsFromCells(cells);
  const logisticsError = validateLogistics(logisticsRaw);
  if (logisticsError) {
    errors.push({
      row: rowNumber,
      sku,
      message: logisticsError,
      suggestedAction: "Fix the logistics columns (cm / kg, whole units, ISO country, HS code).",
    });
  }

  return {
    ...base,
    id,
    sku,
    logistics: logisticsError ? {} : normalizeLogistics(logisticsRaw),
    categoryIds: categoryIds.length > 0 ? categoryIds : base.categoryIds,
    subcategoryIds: subcategoryIds.length > 0 ? subcategoryIds : base.subcategoryIds,
    relatedProductIds,
    videos,
    defaultSwatchLabel: cells.default_swatch_label?.trim() ?? "",
    moq,
    status,
    saleMode,
    boost,
    name: {
      en: cells.name_en ?? "",
      "pt-BR": cells.name_ptBR ?? "",
      es: cells.name_es ?? "",
      "zh-CN": cells.name_zhCN ?? "",
    },
    shortDescription: {
      en: cells.short_en ?? "",
      "pt-BR": cells.short_ptBR ?? "",
      es: cells.short_es ?? "",
      "zh-CN": cells.short_zhCN ?? "",
    },
    description: {
      en: cells.desc_en ?? "",
      "pt-BR": cells.desc_ptBR ?? "",
      es: cells.desc_es ?? "",
      "zh-CN": cells.desc_zhCN ?? "",
    },
    prices: {
      USD: parseImportPrice(cells.price_usd, "USD", "price_usd", rowNumber, sku, errors),
      BRL: parseImportPrice(cells.price_brl, "BRL", "price_brl", rowNumber, sku, errors),
      EUR: parseImportPrice(cells.price_eur, "EUR", "price_eur", rowNumber, sku, errors),
    },
    stockQuantity: cells.stock_quantity
      ? Number(cells.stock_quantity) || 0
      : null,
    unlimitedStock:
      cells.unlimited_stock === "1" ||
      cells.unlimited_stock?.toLowerCase() === "true" ||
      cells.unlimited_stock?.toLowerCase() === "yes" ||
      (!cells.stock_quantity && cells.unlimited_stock !== "0"),
    ...withAlignedImages(
      compactImages([cells.main_image || "", cells.image_2 || "", cells.image_3 || ""]),
      []
    ),
    enabledCountries,
    availability: { ...enabledCountries },
  };
}

export function buildImportWorkspaceFromRecords(params: {
  records: Array<Partial<Record<ImportSpreadsheetHeader, string>>>;
  catalog: ImportCatalog;
}): {
  rows: ImportWorkspaceRow[];
  errors: SpreadsheetImportError[];
  truncated: boolean;
  totalParsed: number;
} {
  const { records, catalog } = params;
  const errors: SpreadsheetImportError[] = [];
  const products: CmsProduct[] = [];

  records.forEach((record, index) => {
    const product = rowToProduct(record, catalog, index + 2, errors);
    if (product) products.push(product);
  });

  const totalParsed = products.length;
  const truncated = totalParsed > BULK_IMPORT_MAX_PRODUCTS;
  const capped = products.slice(0, BULK_IMPORT_MAX_PRODUCTS);
  return {
    rows: capped.map(createImportWorkspaceRow),
    errors,
    truncated,
    totalParsed,
  };
}

/** Sample values keyed by header, so adding or reordering columns can never misalign the template. */
const TEMPLATE_SAMPLE: Record<ImportSpreadsheetHeader, string> = {
  sku: "SKU-001",
  name_en: "Demo Product",
  name_ptBR: "Produto Demo",
  name_es: "Producto Demo",
  name_zhCN: "演示产品",
  categoryId: "",
  subcategoryId: "",
  moq: "1",
  price_usd: "100",
  price_brl: "0",
  price_eur: "0",
  stock_quantity: "10",
  unlimited_stock: "0",
  sale_mode: "stock",
  boost: "0",
  status: "draft",
  main_image: "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?q=80&w=800",
  image_2: "",
  image_3: "",
  short_en: "Short text EN",
  short_ptBR: "Texto curto PT",
  short_es: "Texto corto ES",
  short_zhCN: "简短说明",
  desc_en: "Description EN",
  desc_ptBR: "Descrição PT",
  desc_es: "Descripción ES",
  desc_zhCN: "详细说明",
  related_skus: "",
  video_urls: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  swatch_type: "",
  default_swatch_label: "",
  ...Object.fromEntries(LOGISTICS_COLUMNS.map((c) => [c, ""])),
} as Record<ImportSpreadsheetHeader, string>;

export function buildImportTemplateRows(): { headers: string[]; sample: string[] } {
  const headers = [...IMPORT_SPREADSHEET_HEADERS];
  return { headers, sample: headers.map((header) => TEMPLATE_SAMPLE[header]) };
}

export function buildImportTemplateWorkbook(): XLSX.WorkBook {
  const { headers, sample } = buildImportTemplateRows();
  const notes = [
    "One product per row. sku is required and at least one name_* column must be filled.",
    "categoryId and subcategoryId accept an id or exact name. Several values are separated by ; and the FIRST one is the primary (example: Irrigation;Greenhouse). Subcategories must belong to the row's categories.",
    "swatch_type (color or variation) only applies to colors; imported products have no colors yet, so set it later in Bulk Update. default_swatch_label is 1-2 letters for the base option in variation mode.",
    LOGISTICS_COLUMN_NOTE,
    ...LIST_COLUMN_NOTES,
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, sample]), "Import");
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([["Instructions"], ...notes.map((note) => [note])]),
    "Instructions"
  );
  return workbook;
}

export function downloadBulkImportTemplate() {
  XLSX.writeFile(buildImportTemplateWorkbook(), "oboya-bulk-import-template.xlsx");
}
